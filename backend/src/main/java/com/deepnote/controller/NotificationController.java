package com.deepnote.controller;

import com.deepnote.dto.PageResult;
import com.deepnote.common.Result;
import com.deepnote.model.Notification;
import com.deepnote.service.NotificationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
@Tag(name = "Notifications", description = "站内通知")
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    @Operation(summary = "分页获取通知列表")
    public Result<PageResult<Notification>> listNotifications(@RequestAttribute Long userId,
                                                              @RequestParam(defaultValue = "1") int page,
                                                              @RequestParam(defaultValue = "10") int size) {
        return Result.ok(notificationService.listNotifications(userId, page, size));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "未读通知数")
    public Result<Map<String, Long>> unreadCount(@RequestAttribute Long userId) {
        return Result.ok(Map.of("count", notificationService.unreadCount(userId)));
    }

    @PutMapping("/{id}/read")
    @Operation(summary = "标记单条通知已读")
    public Result<Void> markRead(@PathVariable Long id, @RequestAttribute Long userId) {
        notificationService.markRead(id, userId);
        return Result.ok();
    }

    @PutMapping("/read-all")
    @Operation(summary = "全部标记已读")
    public Result<Void> markAllRead(@RequestAttribute Long userId) {
        notificationService.markAllRead(userId);
        return Result.ok();
    }
}
