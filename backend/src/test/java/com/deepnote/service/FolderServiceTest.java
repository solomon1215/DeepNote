package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.FolderMapper;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.model.Folder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class FolderServiceTest {

    @Mock
    private FolderMapper folderMapper;

    @Mock
    private NoteMapper noteMapper;

    private FolderService folderService;

    @BeforeEach
    void setUp() {
        folderService = new FolderService(folderMapper, noteMapper);
    }

    private Folder folder(Long id, Long parentId) {
        return Folder.builder().id(id).userId(1L).name("folder-" + id).parentId(parentId).build();
    }

    @Test
    void createRootFolderShouldInsert() {
        ArgumentCaptor<Folder> captor = ArgumentCaptor.forClass(Folder.class);
        folderService.createFolder(1L, " 工作 ", null);
        verify(folderMapper).insert(captor.capture());
        assertEquals("工作", captor.getValue().getName());
        assertNull(captor.getValue().getParentId());
    }

    @Test
    void createSubFolderShouldValidateParentOwnership() {
        when(folderMapper.findById(5L)).thenReturn(Folder.builder().id(5L).userId(2L).parentId(null).build());
        AppException ex = assertThrows(AppException.class, () -> folderService.createFolder(1L, "子文件夹", 5L));
        assertTrue(ex.getMessage().contains("无权"));
        verify(folderMapper, never()).insert(any());
    }

    @Test
    void createFolderShouldRejectBlankName() {
        assertThrows(AppException.class, () -> folderService.createFolder(1L, "   ", null));
        assertThrows(AppException.class, () -> folderService.createFolder(1L, null, null));
    }

    @Test
    void createFolderShouldRejectBeyondMaxDepth() {
        // 10 层深的父链：depth(1)->2->3->...->10，第 10 层父级已满，不能再建子级
        when(folderMapper.findById(1L)).thenReturn(folder(1L, null));
        for (long i = 2; i <= 10; i++) {
            when(folderMapper.findById(i)).thenReturn(folder(i, i - 1));
        }
        AppException ex = assertThrows(AppException.class, () -> folderService.createFolder(1L, "太深了", 10L));
        assertTrue(ex.getMessage().contains("层级"));
    }

    @Test
    void moveFolderShouldRejectMovingIntoOwnDescendant() {
        // 结构：1 <- 2（2 的父级是 1）。把 1 移动到 2 下面会成环
        when(folderMapper.findById(1L)).thenReturn(folder(1L, null));
        when(folderMapper.findById(2L)).thenReturn(folder(2L, 1L));

        AppException ex = assertThrows(AppException.class, () -> folderService.moveFolder(1L, 1L, 2L));
        assertTrue(ex.getMessage().contains("子文件夹"));
        verify(folderMapper, never()).updateParent(anyLong(), any());
    }

    @Test
    void moveFolderShouldAllowNormalMove() {
        when(folderMapper.findById(1L)).thenReturn(folder(1L, null));
        when(folderMapper.findById(3L)).thenReturn(folder(3L, null));

        folderService.moveFolder(1L, 1L, 3L);
        verify(folderMapper).updateParent(1L, 3L);
    }

    @Test
    void deleteFolderShouldCheckOwnership() {
        when(folderMapper.findById(9L)).thenReturn(Folder.builder().id(9L).userId(2L).parentId(null).build());
        assertThrows(AppException.class, () -> folderService.deleteFolder(1L, 9L));
        verify(folderMapper, never()).deleteById(anyLong());
    }

    @Test
    void deleteOwnedFolderShouldDelegateToCascade() {
        when(folderMapper.findById(4L)).thenReturn(folder(4L, null));
        folderService.deleteFolder(1L, 4L);
        verify(folderMapper).deleteById(4L);
    }

    @Test
    void moveNoteShouldValidateFolderOwnership() {
        when(folderMapper.findById(7L)).thenReturn(Folder.builder().id(7L).userId(2L).parentId(null).build());
        assertThrows(AppException.class, () -> folderService.moveNoteToFolder(1L, 100L, 7L));
        verify(noteMapper, never()).updateFolder(anyLong(), any());
    }

    @Test
    void moveNoteToRootShouldNotValidateFolder() {
        when(noteMapper.updateFolder(100L, null)).thenReturn(1);
        assertDoesNotThrow(() -> folderService.moveNoteToFolder(1L, 100L, null));
        verify(noteMapper).updateFolder(100L, null);
    }
}
