package com.fullnotebook.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.util.List;

/**
 * 轻量增量结构迁移：MySQL 8 不支持 ADD COLUMN IF NOT EXISTS，
 * 因此通过 information_schema 检查后按需补齐新增列，避免依赖手工执行 SQL。
 */
@Component
public class SchemaMigrationRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SchemaMigrationRunner.class);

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

        ensureFulltextIndex();
        ensureNotesContentMediumtext();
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

    private void ensureFulltextIndex() {
        List<String> indexes = jdbcTemplate.queryForList(
                "SELECT index_name FROM information_schema.statistics " +
                        "WHERE table_schema = DATABASE() AND table_name = 'notes' " +
                        "AND index_name = 'ft_notes_search' AND index_type = 'FULLTEXT'",
                String.class
        );
        if (!indexes.isEmpty()) {
            return;
        }
        List<String> plugins = jdbcTemplate.queryForList(
                "SELECT plugin_name FROM information_schema.plugins " +
                        "WHERE plugin_name = 'ngram' AND plugin_status = 'ACTIVE'",
                String.class
        );
        if (plugins.isEmpty()) {
            log.warn("未检测到 ACTIVE 状态的 ngram 插件，跳过 ft_notes_search 全文索引（搜索将使用 LIKE 兜底）");
            return;
        }
        try {
            jdbcTemplate.execute(
                    "ALTER TABLE notes ADD FULLTEXT INDEX ft_notes_search (title, content) WITH PARSER ngram"
            );
            log.info("已为 notes(title, content) 建立 ngram 全文索引 ft_notes_search");
        } catch (Exception e) {
            log.warn("创建 ngram 全文索引失败，搜索将降级使用 LIKE：{}", e.getMessage());
        }
    }
}
