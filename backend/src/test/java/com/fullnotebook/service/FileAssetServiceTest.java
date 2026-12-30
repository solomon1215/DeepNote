package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.FileAssetDTO;
import com.fullnotebook.mapper.FileAssetMapper;
import com.fullnotebook.mapper.FileCleanupMapper;
import com.fullnotebook.model.FileAsset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class FileAssetServiceTest {

    @Mock
    private FileAssetMapper fileAssetMapper;

    @Mock
    private FileStorageService fileStorageService;

    @Mock
    private FileCleanupMapper cleanupMapper;

    @InjectMocks
    private FileAssetService fileAssetService;

    private static byte[] pngBytes() {
        byte[] b = new byte[64];
        int[] sig = {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
        for (int i = 0; i < sig.length; i++) b[i] = (byte) sig[i];
        b[16] = 1;
        return b;
    }

    @Test
    void uploadImage_validPng_shouldStoreAndInsertMetadata() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "photo.png", "image/png", pngBytes());
        when(fileAssetMapper.insert(any(FileAsset.class))).thenAnswer(inv -> {
            FileAsset a = inv.getArgument(0);
            a.setId(10L);
            return 1;
        });

        FileAssetDTO result = fileAssetService.uploadImage(1L, 99L, file);

        assertEquals(10L, result.getId());
        assertEquals("image/png", result.getMimeType());
        assertEquals(64L, result.getSize());
        assertEquals("/api/files/images/" + result.getFileName(), result.getUrl());
        assertTrue(result.getFileName().matches("^[0-9a-f]{32}\\.png$"));

        ArgumentCaptor<FileAsset> captor = ArgumentCaptor.forClass(FileAsset.class);
        verify(fileAssetMapper).insert(captor.capture());
        assertEquals(99L, captor.getValue().getNoteId());
        assertEquals(1L, captor.getValue().getUploaderId());
        verify(fileStorageService).store(startsWith("images/"), any(InputStream.class), eq("image/png"));
    }

    @Test
    void uploadImage_svgExtension_shouldReject() {
        MockMultipartFile svg = new MockMultipartFile(
                "file", "x.svg", "image/svg+xml", "<svg onload='alert(1)'/>".getBytes(StandardCharsets.UTF_8));
        AppException ex = assertThrows(AppException.class, () -> fileAssetService.uploadImage(1L, null, svg));
        assertEquals(400, ex.getStatus().value());
        verifyNoInteractions(fileStorageService, fileAssetMapper);
    }

    @Test
    void uploadImage_fakePngWithScriptBytes_shouldRejectByMagic() {
        MockMultipartFile fake = new MockMultipartFile(
                "file", "evil.png", "image/png", "<% out.println(1); %>".getBytes(StandardCharsets.UTF_8));
        AppException ex = assertThrows(AppException.class, () -> fileAssetService.uploadImage(1L, null, fake));
        assertEquals(400, ex.getStatus().value());
        assertTrue(ex.getMessage().contains("格式不符"));
        verifyNoInteractions(fileStorageService);
        verify(fileAssetMapper, never()).insert(any());
    }

    @Test
    void uploadImage_over10Mb_shouldReject() {
        MockMultipartFile big = new MockMultipartFile("file", "big.png", "image/png", new byte[1024]) {
            @Override
            public long getSize() {
                return 11L * 1024 * 1024;
            }
        };
        AppException ex = assertThrows(AppException.class, () -> fileAssetService.uploadImage(1L, null, big));
        assertEquals(400, ex.getStatus().value());
        verifyNoInteractions(fileStorageService, fileAssetMapper);
    }

    @Test
    void uploadImage_dbInsertFails_shouldCleanUpStoredFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "p.png", "image/png", pngBytes());
        doThrow(new RuntimeException("db down")).when(fileAssetMapper).insert(any(FileAsset.class));

        assertThrows(RuntimeException.class, () -> fileAssetService.uploadImage(1L, null, file));
        verify(fileStorageService).delete(startsWith("images/"));
    }

    @Test
    void claimUnboundImages_withoutImageUrl_shouldNotQueryDb() {
        fileAssetService.claimUnboundImages(1L, 10L, "<p>纯文字笔记</p>");
        verifyNoInteractions(fileAssetMapper);
    }

    @Test
    void claimUnboundImages_matchesOnlyOwnUnboundImagesInContent() {
        String fnA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png";
        String fnB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png";
        String nonImageUrlText = "https://other.site/" + fnB;
        when(fileAssetMapper.findUnboundIdsByFileNames(eq(1L), anyList())).thenReturn(List.of(1L));
        when(fileAssetMapper.bindNoteIds(eq(88L), eq(1L), anyList())).thenReturn(1);

        // fnA 在正文中出现两次只查一次；fnB 只出现在外部链接文本中不会被识别为图片 URL
        String html = "<p><img src=\"/api/files/images/" + fnA + "\"></p>"
                + "<img src='/api/files/images/" + fnA + "'/><span>" + nonImageUrlText + "</span>";
        fileAssetService.claimUnboundImages(1L, 88L, html);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<String>> namesCaptor = ArgumentCaptor.forClass(List.class);
        verify(fileAssetMapper).findUnboundIdsByFileNames(eq(1L), namesCaptor.capture());
        assertEquals(List.of(fnA), namesCaptor.getValue());
        verify(fileAssetMapper).bindNoteIds(88L, 1L, List.of(1L));
    }

    @Test
    void claimUnboundImages_noMatchedUnboundIds_shouldNotBind() {
        String fn = "cccccccccccccccccccccccccccccccc.png";
        when(fileAssetMapper.findUnboundIdsByFileNames(eq(1L), anyList())).thenReturn(List.of());

        fileAssetService.claimUnboundImages(1L, 88L, "<img src=\"/api/files/images/" + fn + "\"/>");

        verify(fileAssetMapper).findUnboundIdsByFileNames(eq(1L), eq(List.of(fn)));
        verify(fileAssetMapper, never()).bindNoteIds(anyLong(), anyLong(), anyList());
    }

    @Test
    void findByFileName_illegalName_shouldReturn404WithoutQuery() {
        AppException ex = assertThrows(AppException.class,
                () -> fileAssetService.findByFileName("../../../etc/passwd"));
        assertEquals(404, ex.getStatus().value());
        verifyNoInteractions(fileAssetMapper);
    }

    @Test
    void localStorage_roundTripAndPathTraversalGuard(@TempDir Path tempDir) throws IOException {
        LocalFileStorageService storage = new LocalFileStorageService(tempDir.toString());
        byte[] data = "hello-image".getBytes(StandardCharsets.UTF_8);
        storage.store("images/2026/12/test.png", new ByteArrayInputStream(data), "image/png");

        assertTrue(Files.exists(tempDir.resolve("images/2026/12/test.png")));
        try (InputStream in = storage.open("images/2026/12/test.png")) {
            assertArrayEquals(data, in.readAllBytes());
        }

        assertThrows(IllegalArgumentException.class,
                () -> storage.store("../outside.txt", new ByteArrayInputStream(data), "text/plain"));
        assertFalse(Files.exists(tempDir.getParent().resolve("outside.txt")));

        storage.delete("images/2026/12/test.png");
        assertFalse(Files.exists(tempDir.resolve("images/2026/12/test.png")));
    }

    @Test
    void localStorage_listReturnsSortedKeysAfterCursor(@TempDir Path tempDir) throws IOException {
        LocalFileStorageService storage = new LocalFileStorageService(tempDir.toString());
        byte[] data = "img".getBytes(StandardCharsets.UTF_8);
        storage.store("images/2026/12/b.png", new ByteArrayInputStream(data), "image/png");
        storage.store("images/2026/12/a.png", new ByteArrayInputStream(data), "image/png");
        storage.store("images/2026/11/c.png", new ByteArrayInputStream(data), "image/png");

        List<FileStorageService.StoredObject> page1 = storage.list("images", null, 2);
        assertEquals(2, page1.size());
        assertEquals("images/2026/11/c.png", page1.get(0).key());
        assertEquals("images/2026/12/a.png", page1.get(1).key());

        List<FileStorageService.StoredObject> page2 = storage.list("images", page1.get(1).key(), 2);
        assertEquals(1, page2.size());
        assertEquals("images/2026/12/b.png", page2.get(0).key());
    }

    @Test
    void openImage_usesStoredStoragePathAcrossMonths() throws Exception {
        String fileName = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png";
        FileAsset oldAsset = FileAsset.builder().fileName(fileName)
                .storagePath("images/2025/03/" + fileName).build();
        when(fileStorageService.open("images/2025/03/" + fileName))
                .thenReturn(new ByteArrayInputStream(pngBytes()));

        try (InputStream in = fileAssetService.openImage(oldAsset).input()) {
            assertEquals(64, in.readAllBytes().length);
        }
        verify(fileStorageService).open("images/2025/03/" + fileName);
    }

    private static String hexName(char c) {
        return String.valueOf(c).repeat(32) + ".png";
    }

    @Test
    void deleteImagesForNote_deletesOrphansAndUnbindsSharedImages() throws Exception {
        String ownFn = hexName('a');
        String sharedFn = hexName('b');
        String verSharedFn = hexName('c');
        FileAsset ownOnly = FileAsset.builder().id(1L).fileName(ownFn)
                .storagePath("images/2026/12/" + ownFn).noteId(99L).build();
        FileAsset shared = FileAsset.builder().id(2L).fileName(sharedFn)
                .storagePath("images/2026/12/" + sharedFn).noteId(99L).build();
        FileAsset verShared = FileAsset.builder().id(3L).fileName(verSharedFn)
                .storagePath("images/2026/12/" + verSharedFn).noteId(99L).build();
        when(fileAssetMapper.findByNoteId(99L)).thenReturn(List.of(ownOnly, shared, verShared));
        // 外部笔记（id=100）引用了 shared；本笔记自身（id=99）引用 ownOnly 不算外部引用
        when(cleanupMapper.scanNoteImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of(
                Map.of("id", 99L, "content", "<img src=\"" + FileAssetService.URL_PREFIX + ownFn + "\">"),
                Map.of("id", 100L, "content", "<img src=\"" + FileAssetService.URL_PREFIX + sharedFn + "\">")
        ));
        // verShared 只出现在别的笔记（note_id=77）的历史版本里，应被保护
        when(cleanupMapper.scanVersionImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of(
                Map.of("id", 5L, "note_id", 99L, "content", "<img src=\"" + FileAssetService.URL_PREFIX + ownFn + "\">"),
                Map.of("id", 6L, "note_id", 77L, "content", "<img src=\"" + FileAssetService.URL_PREFIX + verSharedFn + "\">")
        ));

        fileAssetService.deleteImagesForNote(99L);

        // 无事务环境下立即执行物理删除
        verify(fileStorageService).delete("images/2026/12/" + ownFn);
        verify(fileStorageService, never()).delete("images/2026/12/" + sharedFn);
        verify(fileStorageService, never()).delete("images/2026/12/" + verSharedFn);
        verify(fileAssetMapper).deleteByIds(List.of(1L));
        verify(fileAssetMapper).unbindNotes(argThat(ids -> ids.size() == 2 && ids.contains(2L) && ids.contains(3L)));
        verify(cleanupMapper, times(1)).scanNoteImageContents(anyLong(), anyString(), anyInt());
    }

    @Test
    void deleteImagesForNote_inTransaction_deletesPhysicalFilesOnlyAfterCommit() throws Exception {
        String ownFn = hexName('d');
        FileAsset ownOnly = FileAsset.builder().id(1L).fileName(ownFn)
                .storagePath("images/2026/12/" + ownFn).noteId(99L).build();
        when(fileAssetMapper.findByNoteId(99L)).thenReturn(List.of(ownOnly));
        when(cleanupMapper.scanNoteImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of());

        TransactionSynchronizationManager.initSynchronization();
        try {
            fileAssetService.deleteImagesForNote(99L);

            // 事务未提交前：元数据删除已执行，但物理文件绝不能动
            verify(fileAssetMapper).deleteByIds(List.of(1L));
            verifyNoInteractions(fileStorageService);

            // 模拟事务提交回调
            for (TransactionSynchronization sync : TransactionSynchronizationManager.getSynchronizations()) {
                sync.afterCommit();
            }
            verify(fileStorageService).delete("images/2026/12/" + ownFn);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void deleteImagesForNote_sqlFailurePropagatesAndNeverTouchesDisk() {
        String ownFn = hexName('e');
        FileAsset ownOnly = FileAsset.builder().id(1L).fileName(ownFn)
                .storagePath("images/2026/12/" + ownFn).noteId(99L).build();
        when(fileAssetMapper.findByNoteId(99L)).thenReturn(List.of(ownOnly));
        when(cleanupMapper.scanNoteImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of());
        doThrow(new DataIntegrityViolationException("fk error"))
                .when(fileAssetMapper).deleteByIds(anyList());

        assertThrows(DataIntegrityViolationException.class, () -> fileAssetService.deleteImagesForNote(99L));
        verifyNoInteractions(fileStorageService);
    }

    @Test
    void localStorage_visitScansOnceAndYieldsAllFiles(@TempDir Path tempDir) throws Exception {
        LocalFileStorageService storage = new LocalFileStorageService(tempDir.toString());
        byte[] data = "img".getBytes(StandardCharsets.UTF_8);
        storage.store("images/2026/12/b.png", new ByteArrayInputStream(data), "image/png");
        storage.store("images/2026/11/a.png", new ByteArrayInputStream(data), "image/png");

        List<String> keys = new java.util.ArrayList<>();
        storage.visit("images", o -> keys.add(o.key()));

        assertEquals(2, keys.size());
        assertTrue(keys.contains("images/2026/11/a.png") && keys.contains("images/2026/12/b.png"));
    }
}
