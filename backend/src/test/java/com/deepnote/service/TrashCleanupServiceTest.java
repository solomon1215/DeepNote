package com.deepnote.service;

import com.deepnote.mapper.NoteMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TrashCleanupServiceTest {

    @Mock private NoteMapper noteMapper;
    @Mock private FileAssetService fileAssetService;

    private TrashCleanupService service;

    @BeforeEach
    void setUp() {
        service = new TrashCleanupService(noteMapper, fileAssetService);
        ReflectionTestUtils.setField(service, "retentionDays", 30);
    }

    @Test
    void cleanupDeletesImagesTagsAndNoteForExpiredIds() {
        List<Long> ids = List.of(11L, 22L);
        when(noteMapper.findExpiredTrashedIds(any(LocalDateTime.class), isNull())).thenReturn(ids);

        int cleaned = service.cleanupExpired(null);

        assertThat(cleaned).isEqualTo(2);
        verify(fileAssetService).deleteImagesForNote(11L);
        verify(fileAssetService).deleteImagesForNote(22L);
        verify(noteMapper).deleteNoteTags(11L);
        verify(noteMapper).deleteNoteTags(22L);
        verify(noteMapper).permanentDeleteById(11L);
        verify(noteMapper).permanentDeleteById(22L);
    }

    @Test
    void userScopePassesUserIdToMapper() {
        when(noteMapper.findExpiredTrashedIds(any(LocalDateTime.class), eq(7L))).thenReturn(List.of());

        assertThat(service.cleanupExpired(7L)).isZero();
        verify(noteMapper).findExpiredTrashedIds(any(LocalDateTime.class), eq(7L));
    }

    @Test
    void emptyListDoesNothing() {
        when(noteMapper.findExpiredTrashedIds(any(LocalDateTime.class), isNull())).thenReturn(List.of());

        assertThat(service.cleanupExpired(null)).isZero();
        verify(fileAssetService, never()).deleteImagesForNote(any());
        verify(noteMapper, never()).permanentDeleteById(any());
    }

    @Test
    void singleFailureDoesNotAbortRemaining() {
        when(noteMapper.findExpiredTrashedIds(any(LocalDateTime.class), isNull())).thenReturn(List.of(1L, 2L));
        org.mockito.Mockito.doThrow(new RuntimeException("disk error"))
                .when(fileAssetService).deleteImagesForNote(1L);

        int cleaned = service.cleanupExpired(null);

        // 第一条失败（图片清理抛异常），第二条仍被处理；失败笔记不会删除，下轮重试
        assertThat(cleaned).isEqualTo(2);
        verify(noteMapper, never()).permanentDeleteById(1L);
        verify(noteMapper).permanentDeleteById(2L);
    }
}
