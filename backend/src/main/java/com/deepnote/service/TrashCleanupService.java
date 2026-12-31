package com.deepnote.service;

import com.deepnote.mapper.NoteMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 回收站过期清理：软删除超过保留期（默认 30 天）的笔记被彻底删除。
 * 删除动作与手动"永久删除"完全一致：清理图片文件 → 删标签关联 → 删笔记行
 * （笔记行的外键级联会连带清掉版本、评论、协作者、文件资产记录等）。
 */
@Service
public class TrashCleanupService {

    private static final Logger log = LoggerFactory.getLogger(TrashCleanupService.class);

    private final NoteMapper noteMapper;
    private final FileAssetService fileAssetService;

    @Value("${app.trash-cleanup.retention-days:30}")
    private int retentionDays;

    public TrashCleanupService(NoteMapper noteMapper, FileAssetService fileAssetService) {
        this.noteMapper = noteMapper;
        this.fileAssetService = fileAssetService;
    }

    /**
     * 清理过期回收站笔记。
     * @param userId 仅清理该用户的过期笔记；null 表示清理全部用户（定时任务使用）
     * @return 本次彻底删除的笔记数
     */
    @Transactional
    public int cleanupExpired(Long userId) {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(retentionDays);
        List<Long> ids = noteMapper.findExpiredTrashedIds(cutoff, userId);
        for (Long id : ids) {
            try {
                fileAssetService.deleteImagesForNote(id);
                noteMapper.deleteNoteTags(id);
                noteMapper.permanentDeleteById(id);
            } catch (Exception e) {
                // 单条失败不影响其余清理，下一轮会重试
                log.error("回收站清理笔记 {} 失败: {}", id, e.getMessage(), e);
            }
        }
        if (!ids.isEmpty()) {
            log.info("回收站过期清理完成：scope={}, 保留期={}天, 清理笔记数={}",
                    userId == null ? "全部用户" : "用户" + userId, retentionDays, ids.size());
        }
        return ids.size();
    }
}
