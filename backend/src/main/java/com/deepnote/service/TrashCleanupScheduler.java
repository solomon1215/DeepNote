package com.deepnote.service;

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
 * 回收站过期清理调度入口：默认每天凌晨 04:30（Asia/Shanghai）触发。
 * 与图片清理一致，通过 MySQL 命名锁 GET_LOCK 保证多实例部署时同一轮只有一个实例执行。
 */
@Component
public class TrashCleanupScheduler {

    private static final Logger log = LoggerFactory.getLogger(TrashCleanupScheduler.class);
    private static final String LOCK_NAME = "deepnote_trash_cleanup";

    private final TrashCleanupService cleanupService;
    private final DataSource dataSource;
    private final boolean enabled;

    public TrashCleanupScheduler(TrashCleanupService cleanupService,
                                 DataSource dataSource,
                                 @Value("${app.trash-cleanup.enabled:true}") boolean enabled) {
        this.cleanupService = cleanupService;
        this.dataSource = dataSource;
        this.enabled = enabled;
    }

    @Scheduled(cron = "${app.trash-cleanup.cron:0 30 4 * * ?}", zone = "Asia/Shanghai")
    public void runScheduled() {
        if (!enabled) {
            log.debug("回收站定时清理未启用（app.trash-cleanup.enabled=false），跳过");
            return;
        }
        try (Connection conn = dataSource.getConnection()) {
            if (!acquireLock(conn)) {
                log.info("回收站定时清理：其他实例正在执行，本轮跳过");
                return;
            }
            try {
                cleanupService.cleanupExpired(null);
            } finally {
                releaseLock(conn);
            }
        } catch (Exception e) {
            log.error("回收站定时清理执行异常: {}", e.getMessage(), e);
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
            log.warn("释放回收站清理命名锁失败: {}", e.getMessage());
        }
    }
}
