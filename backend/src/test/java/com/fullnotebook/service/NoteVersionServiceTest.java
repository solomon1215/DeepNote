package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.NoteVersionDTO;
import com.fullnotebook.mapper.NoteVersionMapper;
import com.fullnotebook.mapper.UserMapper;
import com.fullnotebook.model.NoteVersion;
import com.fullnotebook.model.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NoteVersionServiceTest {

    @Mock
    private NoteVersionMapper versionMapper;

    @Mock
    private NoteService noteService;

    @Mock
    private UserMapper userMapper;

    @InjectMocks
    private NoteVersionService versionService;

    @Test
    void listVersions_shouldRequireReadPermissionAndHideContent() {
        when(versionMapper.findListByNoteId(10L)).thenReturn(List.of(
            NoteVersion.builder().id(2L).noteId(10L).versionNumber(2).content("<p>secret</p>").source("MANUAL").build()
        ));

        List<NoteVersionDTO> result = versionService.listVersions(10L, 1L);

        assertEquals(1, result.size());
        assertNull(result.get(0).getContent(), "列表接口不应返回大字段 content");
        verify(noteService).assertCanRead(10L, 1L);
    }

    @Test
    void createVersion_viewRole_shouldThrowForbidden() {
        doThrow(AppException.forbidden("只读协作者无权修改笔记")).when(noteService).requireWritableNote(10L, 2L);

        AppException ex = assertThrows(AppException.class,
            () -> versionService.createVersion(10L, 2L, "t", "<p>x</p>", "MANUAL", null));
        assertEquals(403, ex.getStatus().value());
        verify(versionMapper, never()).insertVersion(any());
    }

    @Test
    void createVersion_editUserNewContent_shouldInsertWithIncrementedNumber() {
        when(versionMapper.findLatestByNoteId(10L)).thenReturn(null);
        when(userMapper.findById(2L)).thenReturn(User.builder().id(2L).username("小明").build());
        when(versionMapper.maxVersionNumber(10L)).thenReturn(4);

        NoteVersionDTO.CreateResult result = versionService.createVersion(
            10L, 2L, "标题", "<p>第一版内容</p>", "MANUAL", "里程碑");

        assertTrue(result.isCreated());
        assertEquals(Integer.valueOf(5), result.getVersion().getVersionNumber());
        assertEquals("小明", result.getVersion().getCreatorName());
        assertEquals(5, result.getVersion().getCharCount());
        verify(versionMapper).insertVersion(argThat(v -> v.getNoteId().equals(10L) && "MANUAL".equals(v.getSource())));
        verify(versionMapper).pruneAutoVersions(10L, 50);
        verify(versionMapper).pruneManualVersions(10L, 100);
    }

    @Test
    void createVersion_duplicateHash_shouldSkip() {
        NoteVersion existing = NoteVersion.builder().id(1L).noteId(10L).versionNumber(1)
            .contentHash(hashOf("标题", "<p>一样</p>")).createdAt(LocalDateTime.now().minusMinutes(30)).build();
        when(versionMapper.findLatestByNoteId(10L)).thenReturn(existing);

        NoteVersionDTO.CreateResult result = versionService.createVersion(
            10L, 2L, "标题", "<p>一样</p>", "MANUAL", null);

        assertFalse(result.isCreated());
        verify(versionMapper, never()).insertVersion(any());
    }

    @Test
    void createVersion_autoWithinCooldown_shouldSkip() {
        NoteVersion recent = NoteVersion.builder().id(1L).noteId(10L).versionNumber(1)
            .contentHash("other-hash").createdAt(LocalDateTime.now().minusMinutes(2)).build();
        when(versionMapper.findLatestByNoteId(10L)).thenReturn(recent);

        NoteVersionDTO.CreateResult result = versionService.createVersion(
            10L, 2L, "标题", "<p>刚改了一点</p>", "AUTO", null);

        assertFalse(result.isCreated());
        verify(versionMapper, never()).insertVersion(any());
    }

    @Test
    void restoreVersion_editUser_shouldCreatePreRestoreBackupAndReturnTarget() {
        NoteVersion target = NoteVersion.builder().id(3L).noteId(10L).versionNumber(1)
            .title("旧标题").content("<p>旧正文</p>").source("MANUAL").build();
        when(versionMapper.findById(3L)).thenReturn(target);
        when(versionMapper.maxVersionNumber(10L)).thenReturn(3);
        when(userMapper.findById(2L)).thenReturn(User.builder().id(2L).username("编辑者").build());

        NoteVersionDTO restored = versionService.restoreVersion(
            10L, 3L, 2L, "新标题", "<p>最新当前正文（刚补充）</p>");

        assertEquals("<p>旧正文</p>", restored.getContent());
        verify(versionMapper).insertVersion(argThat(v -> "PRE_RESTORE".equals(v.getSource())
            && "<p>最新当前正文（刚补充）</p>".equals(v.getContent()) && v.getVersionNumber() == 4));
    }

    @Test
    void restoreVersion_viewRole_shouldThrowForbidden() {
        doThrow(AppException.forbidden("只读协作者无权修改笔记")).when(noteService).requireWritableNote(10L, 2L);

        assertThrows(AppException.class,
            () -> versionService.restoreVersion(10L, 3L, 2L, "t", "c"));
        verify(versionMapper, never()).insertVersion(any());
    }

    @Test
    void deleteVersion_nonOwnerEditUser_shouldThrowForbidden() {
        doThrow(AppException.forbidden("只有作者本人可以执行此操作")).when(noteService).assertIsOwner(10L, 2L);

        assertThrows(AppException.class, () -> versionService.deleteVersion(10L, 3L, 2L));
        verify(versionMapper, never()).deleteById(any());
    }

    @Test
    void deleteVersion_versionBelongsToOtherNote_shouldThrowNotFound() {
        when(versionMapper.findById(3L)).thenReturn(NoteVersion.builder().id(3L).noteId(99L).build());

        assertThrows(AppException.class, () -> versionService.deleteVersion(10L, 3L, 1L));
        verify(versionMapper, never()).deleteById(any());
    }

    private String hashOf(String title, String content) {
        try {
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            return java.util.HexFormat.of().formatHex(digest.digest((title + "\n" + content).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
