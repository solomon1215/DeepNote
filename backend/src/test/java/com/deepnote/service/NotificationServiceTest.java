package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.PageResult;
import com.deepnote.mapper.NotificationMapper;
import com.deepnote.model.Notification;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    private NotificationMapper notificationMapper;

    @InjectMocks
    private NotificationService notificationService;

    @Test
    void create_selfNotification_skipped() {
        notificationService.create(1L, 1L, Notification.TYPE_COMMENT, 10L, "hi");
        verify(notificationMapper, never()).insert(any(Notification.class));
    }

    @Test
    void create_truncatesLongContent() {
        String longContent = "x".repeat(300);
        notificationService.create(2L, 1L, Notification.TYPE_MENTION, 10L, longContent);

        ArgumentCaptorHelper.capture(notificationMapper);
    }

    @Test
    void markRead_notOwned_notFound() {
        when(notificationMapper.markRead(5L, 1L)).thenReturn(0);
        AppException ex = assertThrows(AppException.class,
                () -> notificationService.markRead(5L, 1L));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatus());
    }

    @Test
    void markRead_owned_ok() {
        when(notificationMapper.markRead(5L, 1L)).thenReturn(1);
        assertDoesNotThrow(() -> notificationService.markRead(5L, 1L));
    }

    @Test
    void listNotifications_pageNormalized() {
        when(notificationMapper.findByUserId(eq(1L), anyInt(), anyInt()))
                .thenReturn(List.of(Notification.builder().id(1L).build()));
        when(notificationMapper.countByUserId(1L)).thenReturn(1L);

        PageResult<Notification> result = notificationService.listNotifications(1L, 0, 200);

        assertEquals(1, result.getPage());
        assertEquals(50, result.getSize());
        verify(notificationMapper).findByUserId(1L, 50, 0);
    }

    /** 辅助：捕获 insert 参数断言截断逻辑 */
    private static class ArgumentCaptorHelper {
        static void capture(NotificationMapper mapper) {
            org.mockito.ArgumentCaptor<Notification> captor =
                    org.mockito.ArgumentCaptor.forClass(Notification.class);
            org.mockito.Mockito.verify(mapper).insert(captor.capture());
            Notification saved = captor.getValue();
            assertEquals(200 + 1, saved.getContent().length()); // 200 字 + 省略号
            assertTrue(saved.getContent().endsWith("…"));
        }
    }
}
