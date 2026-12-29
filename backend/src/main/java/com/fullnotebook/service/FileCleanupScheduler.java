package com.fullnotebook.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

/**
 * 图片定时清理调度入口：默认每天凌晨 04:00（Asia/Shanghai）触发。
 * 通过 MySQL 命名锁 GET_LOCK 保证多实例部署时同一轮只有一个实例执行；
 * GET_LOCK 与 RELEASE_LOCK 必须在同一个 JDBC Connection 上执行。
 */
@Component
public class FileCleanupScheduler {

    private static final Logger log = LoggerFactory.getLogger(FileCleanupScheduler.class);
    private static final String LOCK_NAME = "full_notebook_file_cleanup";

    private final FileCleanupService cleanupService;
    private final DataSource dataSource;
    private final boolean enabled;

    public FileCleanupScheduler(FileCleanupService cleanupService,
                                DataSource dataSource,
                                @Value("${app.file-cleanup.enabled:true}") boolean enabled) {
        this.cleanupService = cleanupService;
        this.dataSource = dataSource;
        this.enabled = enabled;
    }

    @Scheduled(cron = "${app.file-cleanup.cron:0 0 4 * * ?}", zone = "Asia/Shanghai")
    public void runScheduled() {
        if (!enabled) {
            log.debug("图片定时清理未启用（app.file-cleanup.enabled=false），跳过");
            return;
        }
        try (Connection conn = dataSource.getConnection()) {
            if (!acquireLock(conn)) {
                log.info("图片定时清理：其他实例正在执行，本轮跳过");
                return;
            }
            try {
                cleanupService.runOnce();
            } finally {
                releaseLock(conn);
            }
        } catch (Exception e) {
            log.error("图片定时清理执行异常: {}", e.getMessage(), e);
        }
    }

    boolean acquireLock(Connection conn) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("SELECT GET_LOCK(?, 0)")) {
            ps.setString(1, LOCK_NAME);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getInt(1) == 1;
            }
        }
    }

    private void releaseLock(Connection conn) {
        try (PreparedStatement ps = conn.prepareStatement("SELECT RELEASE_LOCK(?)")) {
            ps.setString(1, LOCK_NAME);
            ps.executeQuery().close();
        } catch (SQLException e) {
            log.warn("释放图片清理命名锁失败: {}", e.getMessage());
        }
    }
}
