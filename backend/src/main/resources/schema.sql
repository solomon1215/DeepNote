CREATE DATABASE IF NOT EXISTS deepnote CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE deepnote;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    avatar VARCHAR(500),
    email_verified TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tags (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    color VARCHAR(7) NOT NULL,
    user_id BIGINT NOT NULL,
    UNIQUE KEY uk_user_tag (user_id, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    note_type VARCHAR(20) DEFAULT 'richtext',
    content MEDIUMTEXT,
    content_text MEDIUMTEXT,
    author_id BIGINT NOT NULL,
    is_favorite TINYINT(1) NOT NULL DEFAULT 0,
    is_pinned TINYINT(1) NOT NULL DEFAULT 0,
    is_archived TINYINT(1) NOT NULL DEFAULT 0,
    is_deleted TINYINT(1) NOT NULL DEFAULT 0,
    deleted_at DATETIME DEFAULT NULL,
    share_token VARCHAR(64) DEFAULT NULL,
    share_enabled TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_author_list (author_id, is_deleted, is_archived, is_favorite),
    INDEX idx_trash_expired (is_deleted, deleted_at),
    UNIQUE INDEX uk_notes_share_token (share_token),
    FULLTEXT INDEX ft_notes_text (title, content_text) WITH PARSER ngram,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS note_tags (
    note_id BIGINT NOT NULL,
    tag_id BIGINT NOT NULL,
    PRIMARY KEY (note_id, tag_id),
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS note_collaborators (
    note_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    permission VARCHAR(20) NOT NULL DEFAULT 'EDIT',
    PRIMARY KEY (note_id, user_id),
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS templates (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    content TEXT,
    name_en VARCHAR(255),
    description_en TEXT,
    content_en TEXT,
    category_en VARCHAR(50),
    category VARCHAR(50) NOT NULL DEFAULT '默认',
    icon VARCHAR(20) DEFAULT '📄',
    is_system TINYINT(1) NOT NULL DEFAULT 0,
    author_id BIGINT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_category (category),
    INDEX idx_author_id (author_id),
    INDEX idx_system_created (is_system, created_at),
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO templates (id, name, description, content, category, icon, is_system) VALUES
(1, '会议记录', '标准会议记录模板，包含参会人、议题、待办事项', '<h2>参会人</h2><p>@提及</p><h2>会议议题</h2><ul><li>议题1...</li><li>议题2...</li></ul><h2>待办事项</h2><ul><li>待办1 - 负责人 - 截止日期</li></ul><h2>会议总结</h2><p>总结内容...</p>', '团队协作', '📋', 1),
(2, '周报', '每周工作总结与下周计划', '<h2>本周工作</h2><ul><li>完成...</li></ul><h2>遇到的问题</h2><ul><li>问题1...</li></ul><h2>下周计划</h2><ul><li>计划1...</li></ul>', '团队协作', '📅', 1),
(3, '项目计划', '项目规划与里程碑追踪', '<h2>项目概述</h2><p>项目描述...</p><h2>目标</h2><ul><li>目标1...</li></ul><h2>时间线</h2><p>阶段1...</p><h2>资源分配</h2><p>...</p>', '团队协作', '📊', 1),
(4, '工作日报', '每日工作记录', '<h2>今日完成</h2><ul><li>任务1...</li></ul><h2>遇到的问题</h2><ul><li>...</li></ul><h2>明日计划</h2><ul><li>...</li></ul>', '团队协作', '📝', 1),
(5, '待办清单', '任务清单与进度追踪', '<h2>待办事项</h2><ul><li>[ ] 任务1</li><li>[ ] 任务2</li><li>[x] 已完成任务</li></ul>', '个人管理', '✅', 1),
(6, '日记', '每日生活记录', '<h2>今日心情</h2><p>...</p><h2>今日发生的事</h2><p>...</p><h2>今日感悟</h2><p>...</p>', '个人管理', '📔', 1),
(7, '目标规划', '个人目标设定与追踪', '<h2>长期目标</h2><ul><li>目标1</li></ul><h2>短期目标</h2><ul><li>目标1</li></ul><h2>行动计划</h2><p>...</p>', '个人管理', '🎯', 1),
(8, '读书笔记', '阅读笔记与感想', '<h2>书籍信息</h2><p>书名：...</p><p>作者：...</p><h2>核心内容</h2><p>...</p><h2>精彩摘录</h2><p>...</p><h2>个人感想</h2><p>...</p>', '个人管理', '📚', 1),
(9, '笔记', '空白笔记模板', '<p>开始记录...</p>', '基础模板', '📄', 1),
(10, '待办事项', '简单待办列表', '<h2>待办</h2><ul><li>[ ] 任务1</li><li>[ ] 任务2</li></ul>', '基础模板', '📋', 1);

-- 系统模板英文内容（幂等回填，与 i18n 分类翻译保持一致）
UPDATE templates SET
    name_en = CASE id
        WHEN 1 THEN 'Meeting Notes' WHEN 2 THEN 'Weekly Report' WHEN 3 THEN 'Project Plan'
        WHEN 4 THEN 'Daily Work Log' WHEN 5 THEN 'To-do List' WHEN 6 THEN 'Journal'
        WHEN 7 THEN 'Goal Planning' WHEN 8 THEN 'Reading Notes' WHEN 9 THEN 'Blank Note'
        WHEN 10 THEN 'Simple To-do' END,
    description_en = CASE id
        WHEN 1 THEN 'Standard meeting notes template with attendees, agenda and action items'
        WHEN 2 THEN 'Weekly work summary and next week plan'
        WHEN 3 THEN 'Project overview and milestone tracking'
        WHEN 4 THEN 'Daily work record'
        WHEN 5 THEN 'Task checklist and progress tracking'
        WHEN 6 THEN 'Daily life log'
        WHEN 7 THEN 'Set and track personal goals'
        WHEN 8 THEN 'Book notes and reflections'
        WHEN 9 THEN 'Blank note template'
        WHEN 10 THEN 'Simple task list' END,
    content_en = CASE id
        WHEN 1 THEN '<h2>Attendees</h2><p>@mention</p><h2>Agenda</h2><ul><li>Topic 1...</li><li>Topic 2...</li></ul><h2>Action Items</h2><ul><li>Task 1 - Owner - Due date</li></ul><h2>Meeting Summary</h2><p>Summary...</p>'
        WHEN 2 THEN '<h2>This Week</h2><ul><li>Completed...</li></ul><h2>Blockers</h2><ul><li>Issue 1...</li></ul><h2>Next Week</h2><ul><li>Plan 1...</li></ul>'
        WHEN 3 THEN '<h2>Overview</h2><p>Project description...</p><h2>Goals</h2><ul><li>Goal 1...</li></ul><h2>Timeline</h2><p>Phase 1...</p><h2>Resource Allocation</h2><p>...</p>'
        WHEN 4 THEN '<h2>Completed Today</h2><ul><li>Task 1...</li></ul><h2>Blockers</h2><ul><li>...</li></ul><h2>Plan for Tomorrow</h2><ul><li>...</li></ul>'
        WHEN 5 THEN '<h2>To-do</h2><ul><li>[ ] Task 1</li><li>[ ] Task 2</li><li>[x] Completed task</li></ul>'
        WHEN 6 THEN '<h2>Mood Today</h2><p>...</p><h2>What Happened Today</h2><p>...</p><h2>Reflections</h2><p>...</p>'
        WHEN 7 THEN '<h2>Long-term Goals</h2><ul><li>Goal 1</li></ul><h2>Short-term Goals</h2><ul><li>Goal 1</li></ul><h2>Action Plan</h2><p>...</p>'
        WHEN 8 THEN '<h2>Book Info</h2><p>Title: ...</p><p>Author: ...</p><h2>Key Takeaways</h2><p>...</p><h2>Favorite Quotes</h2><p>...</p><h2>Personal Thoughts</h2><p>...</p>'
        WHEN 9 THEN '<p>Start writing...</p>'
        WHEN 10 THEN '<h2>To-do</h2><ul><li>[ ] Task 1</li><li>[ ] Task 2</li></ul>' END,
    category_en = CASE id
        WHEN 1 THEN 'Team Collaboration' WHEN 2 THEN 'Team Collaboration'
        WHEN 3 THEN 'Team Collaboration' WHEN 4 THEN 'Team Collaboration'
        WHEN 5 THEN 'Personal Management' WHEN 6 THEN 'Personal Management'
        WHEN 7 THEN 'Personal Management' WHEN 8 THEN 'Personal Management'
        WHEN 9 THEN 'Basic Templates' WHEN 10 THEN 'Basic Templates' END
WHERE is_system = 1 AND id BETWEEN 1 AND 10;

CREATE TABLE IF NOT EXISTS note_yjs_states (
    note_id BIGINT NOT NULL PRIMARY KEY,
    state LONGBLOB NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS note_versions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    note_id BIGINT NOT NULL,
    version_number INT NOT NULL,
    title VARCHAR(500) DEFAULT '',
    content LONGTEXT,
    source VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    summary VARCHAR(255) DEFAULT '',
    creator_name VARCHAR(100) DEFAULT '',
    char_count INT DEFAULT 0,
    content_hash CHAR(64) DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_note_version (note_id, version_number DESC),
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_evt_token (token_hash),
    INDEX idx_evt_user (user_id, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS note_links (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    source_note_id BIGINT NOT NULL,
    target_note_id BIGINT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_note_link (source_note_id, target_note_id),
    INDEX idx_note_link_target (target_note_id, created_at),
    FOREIGN KEY (source_note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (target_note_id) REFERENCES notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
