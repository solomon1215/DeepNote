package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.PageResult;
import com.deepnote.mapper.NotificationMapper;
import com.deepnote.model.Notification;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

/** 站内通知：创建（跳过自通知）、分页查询、未读数、已读 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationMapper notificationMapper;

    /** 创建通知；接收者与触发者是同一人时不发 */
    public void create(Long recipientId, Long actorId, String type, Long noteId, String content) {
        if (recipientId == null || actorId == null || recipientId.equals(actorId)) {
            return;
        }
        Notification notification = Notification.builder()
                .userId(recipientId)
                .actorId(actorId)
                .type(type)
                .noteId(noteId)
                .content(truncate(content))
                .build();
        notificationMapper.insert(notification);
    }

    private String truncate(String content) {
        if (content == null) {
            return "";
        }
        return content.length() > 200 ? content.substring(0, 200) + "…" : content;
    }

    public PageResult<Notification> listNotifications(Long userId, int page, int size) {
        int normalizedPage = Math.max(page, 1);
        int normalizedSize = Math.min(Math.max(size, 1), 50);
        List<Notification> items = notificationMapper.findByUserId(userId, normalizedSize, (normalizedPage - 1) * normalizedSize);
        long total = notificationMapper.countByUserId(userId);
        return PageResult.of(items, total, normalizedPage, normalizedSize);
    }

    public long unreadCount(Long userId) {
        return notificationMapper.countUnread(userId);
    }

    public void markRead(Long notificationId, Long userId) {
        if (notificationMapper.markRead(notificationId, userId) == 0) {
            throw AppException.notFound("通知不存在");
        }
    }

    public void markAllRead(Long userId) {
        notificationMapper.markAllRead(userId);
    }
}
