package com.deepnote.config;

import com.deepnote.util.PlainTextExtractor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

/**
 * 轻量增量结构迁移：MySQL 8 不支持 ADD COLUMN IF NOT EXISTS，
 * 因此通过 information_schema 检查后按需补齐新增列、纯文本回填与全文索引，避免依赖手工执行 SQL。
 */
@Component
public class SchemaMigrationRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SchemaMigrationRunner.class);
    private static final int BACKFILL_BATCH_SIZE = 200;

    private final JdbcTemplate jdbcTemplate;

    public SchemaMigrationRunner(DataSource dataSource) {
        this.jdbcTemplate = new JdbcTemplate(dataSource);
    }

    @Override
    public void run(org.springframework.boot.ApplicationArguments args) {
        List<String> cols = jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns " +
                        "WHERE table_schema = DATABASE() AND table_name = 'note_collaborators' AND column_name = 'permission'",
                String.class
        );
        if (cols.isEmpty()) {
            jdbcTemplate.execute(
                    "ALTER TABLE note_collaborators ADD COLUMN permission VARCHAR(20) NOT NULL DEFAULT 'EDIT' AFTER user_id"
            );
            log.info("已为 note_collaborators 增加 permission 列（存量协作者默认 EDIT）");
        }

        ensureNotesContentMediumtext();
        ensureContentTextColumnAndBackfill();
        ensureFulltextIndex();
        ensureNotesListIndex();
        ensureNotesPinnedAndShareColumns();
        ensureFileAssetsTable();
        ensureFileAssetsCleanupColumns();
        ensureTagsUniqueIndex();
        ensureTemplatesSystemIndex();
        ensureCommentsAndNotificationsTables();
        ensurePasswordResetTokensTable();
        ensureFoldersTableAndNotesFolderColumn();
        ensureTrashCleanupIndex();
    }

    /**
     * 文件夹层级：folders 表 + notes.folder_id 列（存量库自动补建）。
     * notes.folder_id 外键 ON DELETE SET NULL，删除文件夹时其中笔记自动回到根目录。
     */
    private void ensureFoldersTableAndNotesFolderColumn() {
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS folders (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    user_id BIGINT NOT NULL,
                    name VARCHAR(100) NOT NULL,
                    parent_id BIGINT DEFAULT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_folders_user (user_id, parent_id),
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                    FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
        if (!hasColumn("notes", "folder_id")) {
            jdbcTemplate.execute("ALTER TABLE notes ADD COLUMN folder_id BIGINT DEFAULT NULL AFTER is_archived");
            log.info("已为 notes 增加 folder_id 列");
        }
        List<String> fk = jdbcTemplate.queryForList(
                "SELECT constraint_name FROM information_schema.table_constraints " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND constraint_type = 'FOREIGN KEY' " +
                        "AND constraint_name = 'fk_notes_folder'",
                String.class
        );
        if (fk.isEmpty()) {
            jdbcTemplate.execute(
                    "ALTER TABLE notes ADD CONSTRAINT fk_notes_folder FOREIGN KEY (folder_id) " +
                            "REFERENCES folders(id) ON DELETE SET NULL"
            );
            log.info("已为 notes.folder_id 建立外键 fk_notes_folder(ON DELETE SET NULL)");
        }
        List<String> idx = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND index_name = 'idx_author_folder'",
                String.class
        );
        if (idx.isEmpty()) {
            jdbcTemplate.execute(
                    "CREATE INDEX idx_author_folder ON notes (author_id, folder_id, is_deleted, is_archived)"
            );
            log.info("已为 notes 建立文件夹过滤索引 idx_author_folder(author_id, folder_id, is_deleted, is_archived)");
        }
    }

    /** 密码重置令牌表：存量库自动补建（CREATE TABLE IF NOT EXISTS 幂等） */
    private void ensurePasswordResetTokensTable() {
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS password_reset_tokens (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    user_id BIGINT NOT NULL,
                    token_hash CHAR(64) NOT NULL,
                    expires_at DATETIME NOT NULL,
                    used_at DATETIME DEFAULT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE KEY uk_prt_token (token_hash),
                    INDEX idx_prt_user (user_id, created_at),
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
    }

    /** 评论与通知表：存量库自动补建（CREATE TABLE IF NOT EXISTS 幂等） */
    private void ensureCommentsAndNotificationsTables() {
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS note_comments (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    note_id BIGINT NOT NULL,
                    user_id BIGINT NOT NULL,
                    content TEXT NOT NULL,
                    reply_to_id BIGINT DEFAULT NULL,
                    is_deleted TINYINT(1) NOT NULL DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_comments_note (note_id, is_deleted, id),
                    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS notifications (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    user_id BIGINT NOT NULL,
                    actor_id BIGINT NOT NULL,
                    type VARCHAR(32) NOT NULL,
                    note_id BIGINT DEFAULT NULL,
                    content VARCHAR(500) DEFAULT '',
                    is_read TINYINT(1) NOT NULL DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_notifications_user (user_id, is_read, id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
    }

    /** notes 置顶与公开分享列：is_pinned / share_token / share_enabled 及 share_token 唯一索引 */
    private void ensureNotesPinnedAndShareColumns() {
        ensureNotesColumn("is_pinned", "TINYINT(1) NOT NULL DEFAULT 0", "is_favorite");
        ensureNotesColumn("share_token", "VARCHAR(64) DEFAULT NULL", "deleted_at");
        ensureNotesColumn("share_enabled", "TINYINT(1) NOT NULL DEFAULT 0", "share_token");

        List<String> indexes = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND index_name = 'uk_notes_share_token'",
                String.class
        );
        if (indexes.isEmpty()) {
            jdbcTemplate.execute("ALTER TABLE notes ADD UNIQUE INDEX uk_notes_share_token (share_token)");
            log.info("已为 notes 建立分享令牌唯一索引 uk_notes_share_token(share_token)");
        }
    }

    private void ensureNotesColumn(String columnName, String definition, String afterColumn) {
        List<String> cols = jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND column_name = ?",
                String.class,
                columnName
        );
        if (cols.isEmpty()) {
            jdbcTemplate.execute("ALTER TABLE notes ADD COLUMN " + columnName + " " + definition + " AFTER " + afterColumn);
            log.info("已为 notes 增加 {} 列", columnName);
        }
    }

    private void ensureTemplatesSystemIndex() {
        List<String> indexes = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'templates' AND index_name = 'idx_system_created'",
                String.class
        );
        if (indexes.isEmpty()) {
            jdbcTemplate.execute("CREATE INDEX idx_system_created ON templates (is_system, created_at)");
            log.info("已为 templates 建立系统模板索引 idx_system_created(is_system, created_at)");
        }
    }

    /**
     * tags 唯一约束：先合并存量重名标签（保留 id 最小的并把 note_tags 关联迁过去），
     * 再建 uk_user_tag(user_id, name)，避免并发先查后插产生重名与 TooManyResultsException。
     */
    private void ensureTagsUniqueIndex() {
        List<String> indexes = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'tags' AND index_name = 'uk_user_tag'",
                String.class
        );
        if (!indexes.isEmpty()) {
            return;
        }

        List<Map<String, Object>> dupGroups = jdbcTemplate.queryForList(
                "SELECT user_id, name FROM tags GROUP BY user_id, name HAVING COUNT(*) > 1"
        );
        int merged = 0;
        for (Map<String, Object> group : dupGroups) {
            List<Long> ids = jdbcTemplate.queryForList(
                    "SELECT id FROM tags WHERE user_id = ? AND name = ? ORDER BY id ASC",
                    Long.class, group.get("user_id"), group.get("name")
            );
            if (ids.size() < 2) {
                continue;
            }
            Long keepId = ids.get(0);
            for (int i = 1; i < ids.size(); i++) {
                Long dupId = ids.get(i);
                jdbcTemplate.update(
                        "INSERT IGNORE INTO note_tags (note_id, tag_id) SELECT note_id, ? FROM note_tags WHERE tag_id = ?",
                        keepId, dupId
                );
                jdbcTemplate.update("DELETE FROM note_tags WHERE tag_id = ?", dupId);
                jdbcTemplate.update("DELETE FROM tags WHERE id = ?", dupId);
                merged++;
            }
        }
        if (merged > 0) {
            log.info("已合并 {} 条重名标签并迁移 note_tags 关联", merged);
        }

        List<String> legacyIdx = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'tags' AND index_name = 'idx_user_id'",
                String.class
        );
        if (!legacyIdx.isEmpty()) {
            // uk_user_tag(user_id, name) 的最左前缀已覆盖 idx_user_id(user_id)
            jdbcTemplate.execute("DROP INDEX idx_user_id ON tags");
        }
        jdbcTemplate.execute("CREATE UNIQUE INDEX uk_user_tag ON tags (user_id, name)");
        log.info("已为 tags 建立唯一索引 uk_user_tag(user_id, name)");
    }

    private void ensureFileAssetsTable() {
        jdbcTemplate.execute("""
                CREATE TABLE IF NOT EXISTS file_assets (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    file_name VARCHAR(80) NOT NULL,
                    storage_path VARCHAR(200) DEFAULT NULL,
                    note_id BIGINT DEFAULT NULL,
                    uploader_id BIGINT NOT NULL,
                    mime_type VARCHAR(50) NOT NULL,
                    file_size BIGINT NOT NULL,
                    unreferenced_since DATETIME DEFAULT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE KEY uk_file_name (file_name),
                    INDEX idx_note_id (note_id),
                    INDEX idx_uploader_id (uploader_id),
                    INDEX idx_unref_since_id (unreferenced_since, id),
                    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
                    FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
                """);
        log.info("已确保图片元数据表 file_assets 存在");
    }

    private void ensureFileAssetsCleanupColumns() {
        if (!hasColumn("file_assets", "storage_path")) {
            jdbcTemplate.execute("ALTER TABLE file_assets ADD COLUMN storage_path VARCHAR(200) DEFAULT NULL AFTER file_name");
            jdbcTemplate.execute("UPDATE file_assets SET storage_path = " +
                    "CONCAT('images/', DATE_FORMAT(created_at, '%Y/%m'), '/', file_name) WHERE storage_path IS NULL");
            log.info("已为 file_assets 增加 storage_path 列并按上传时间回填存量路径");
        }
        if (!hasColumn("file_assets", "unreferenced_since")) {
            jdbcTemplate.execute("ALTER TABLE file_assets ADD COLUMN unreferenced_since DATETIME DEFAULT NULL");
            log.info("已为 file_assets 增加 unreferenced_since 列");
        }
        List<String> indexes = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'file_assets' AND index_name = 'idx_unref_since_id'",
                String.class
        );
        if (indexes.isEmpty()) {
            jdbcTemplate.execute("CREATE INDEX idx_unref_since_id ON file_assets (unreferenced_since, id)");
            log.info("已为 file_assets 建立清理扫描索引 idx_unref_since_id(unreferenced_since, id)");
        }
    }

    private boolean hasColumn(String table, String column) {
        List<String> cols = jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns " +
                        "WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
                String.class, table, column
        );
        return !cols.isEmpty();
    }

    private void ensureNotesListIndex() {
        List<String> indexes = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND index_name = 'idx_author_list'",
                String.class
        );
        if (indexes.isEmpty()) {
            jdbcTemplate.execute(
                    "CREATE INDEX idx_author_list ON notes (author_id, is_deleted, is_archived, is_favorite)"
            );
            log.info("已为 notes 增加列表分页联合索引 idx_author_list(author_id, is_deleted, is_archived, is_favorite)");
        }

        // idx_author_list 最左前缀已覆盖 author_id（含外键所需索引），下线冗余单列索引
        List<String> legacy = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND index_name = 'idx_author_id'",
                String.class
        );
        if (!legacy.isEmpty()) {
            jdbcTemplate.execute("DROP INDEX idx_author_id ON notes");
            log.info("已下线 notes 冗余索引 idx_author_id（由 idx_author_list 最左前缀覆盖）");
        }
    }

    private void ensureNotesContentMediumtext() {
        List<String> types = jdbcTemplate.queryForList(
                "SELECT data_type FROM information_schema.columns " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND column_name = 'content'",
                String.class
        );
        if (!types.isEmpty() && "text".equalsIgnoreCase(types.get(0))) {
            jdbcTemplate.execute("ALTER TABLE notes MODIFY COLUMN content MEDIUMTEXT");
            log.info("已将 notes.content 从 TEXT 扩容为 MEDIUMTEXT（容纳表格 JSON 与大文档）");
        }
    }

    private void ensureContentTextColumnAndBackfill() {
        List<String> cols = jdbcTemplate.queryForList(
                "SELECT column_name FROM information_schema.columns " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND column_name = 'content_text'",
                String.class
        );
        if (cols.isEmpty()) {
            jdbcTemplate.execute("ALTER TABLE notes ADD COLUMN content_text MEDIUMTEXT AFTER content");
            log.info("已为 notes 增加 content_text 纯文本列");
        }

        // 分批回填存量笔记纯文本；不更新 updated_at，避免改变列表按修改时间排序
        int totalBackfilled = 0;
        while (true) {
            List<Map<String, Object>> batch = jdbcTemplate.queryForList(
                    "SELECT id, note_type, content FROM notes WHERE content_text IS NULL LIMIT " + BACKFILL_BATCH_SIZE
            );
            if (batch.isEmpty()) {
                break;
            }
            jdbcTemplate.batchUpdate(
                    "UPDATE notes SET content_text = ? WHERE id = ?",
                    new org.springframework.jdbc.core.BatchPreparedStatementSetter() {
                        @Override
                        public void setValues(PreparedStatement ps, int i) throws SQLException {
                            Map<String, Object> row = batch.get(i);
                            String plain = PlainTextExtractor.extract(
                                    (String) row.get("note_type"), (String) row.get("content"));
                            ps.setString(1, plain);
                            ps.setLong(2, ((Number) row.get("id")).longValue());
                        }

                        @Override
                        public int getBatchSize() {
                            return batch.size();
                        }
                    }
            );
            totalBackfilled += batch.size();
            if (batch.size() < BACKFILL_BATCH_SIZE) {
                break;
            }
        }
        if (totalBackfilled > 0) {
            log.info("已回填 {} 篇存量笔记的 content_text 纯文本", totalBackfilled);
        }
    }

    private void ensureFulltextIndex() {
        boolean newIndexExists = hasFulltextIndex("ft_notes_text");
        if (!newIndexExists) {
            List<String> plugins = jdbcTemplate.queryForList(
                    "SELECT plugin_name FROM information_schema.plugins " +
                            "WHERE plugin_name = 'ngram' AND plugin_status = 'ACTIVE'",
                    String.class
            );
            if (plugins.isEmpty()) {
                log.warn("未检测到 ACTIVE 状态的 ngram 插件，跳过 ft_notes_text 全文索引（搜索将使用 LOCATE 兜底）");
                return;
            }
            try {
                jdbcTemplate.execute(
                        "ALTER TABLE notes ADD FULLTEXT INDEX ft_notes_text (title, content_text) WITH PARSER ngram"
                );
                log.info("已为 notes(title, content_text) 建立 ngram 全文索引 ft_notes_text");
                newIndexExists = true;
            } catch (Exception e) {
                log.warn("创建 ft_notes_text 全文索引失败，搜索将降级使用 LOCATE：{}", e.getMessage());
            }
        }

        // 新纯文本索引就绪后再下线旧的原始 HTML/JSON 全文索引，避免迁移中间态无索引可用
        if (newIndexExists && hasFulltextIndex("ft_notes_search")) {
            try {
                jdbcTemplate.execute("ALTER TABLE notes DROP INDEX ft_notes_search");
                log.info("已下线旧的 ft_notes_search 全文索引（改由纯文本索引 ft_notes_text 提供搜索）");
            } catch (Exception e) {
                log.warn("下线旧全文索引 ft_notes_search 失败（不影响搜索使用）：{}", e.getMessage());
            }
        }
    }

    private boolean hasFulltextIndex(String indexName) {
        List<String> indexes = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' " +
                        "AND index_name = ? AND index_type = 'FULLTEXT'",
                String.class,
                indexName
        );
        return !indexes.isEmpty();
    }

    /** 回收站过期清理索引：(is_deleted, deleted_at)，支撑定时任务的范围扫描 */
    private void ensureTrashCleanupIndex() {
        List<String> idx = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' AND index_name = 'idx_trash_expired'",
                String.class
        );
        if (idx.isEmpty()) {
            jdbcTemplate.execute(
                    "CREATE INDEX idx_trash_expired ON notes (is_deleted, deleted_at)"
            );
            log.info("已为 notes 建立回收站清理索引 idx_trash_expired(is_deleted, deleted_at)");
        }
    }
}
