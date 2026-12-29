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
    }
}
