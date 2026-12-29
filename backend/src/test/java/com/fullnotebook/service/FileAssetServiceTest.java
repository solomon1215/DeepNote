package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.FileAssetDTO;
import com.fullnotebook.mapper.FileAssetMapper;
import com.fullnotebook.model.FileAsset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class FileAssetServiceTest {

    @Mock
    private FileAssetMapper fileAssetMapper;

    @Mock
    private FileStorageService fileStorageService;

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
        FileAsset a = FileAsset.builder().id(1L).fileName("a.png").uploaderId(1L).build();
        FileAsset b = FileAsset.builder().id(2L).fileName("b.png").uploaderId(1L).build();
        when(fileAssetMapper.findUnboundByUploader(1L)).thenReturn(List.of(a, b));
        when(fileAssetMapper.bindNoteIds(eq(88L), eq(1L), anyList())).thenReturn(1);

        fileAssetService.claimUnboundImages(1L, 88L, "<p><img src=\"/api/files/images/a.png\"></p>");

        verify(fileAssetMapper).bindNoteIds(88L, 1L, List.of(1L));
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

    @Test
    void deleteImagesForNote_deletesOrphansAndUnbindsSharedImages() throws Exception {
        FileAsset ownOnly = FileAsset.builder().id(1L).fileName("a1.png")
                .storagePath("images/2026/12/a1.png").noteId(99L).build();
        FileAsset shared = FileAsset.builder().id(2L).fileName("b2.png")
                .storagePath("images/2026/12/b2.png").noteId(99L).build();
        when(fileAssetMapper.findByNoteId(99L)).thenReturn(List.of(ownOnly, shared));
        when(fileAssetMapper.existsOtherNoteWithUrl(eq(99L), anyString())).thenAnswer(inv ->
                "/api/files/images/b2.png".equals(inv.getArgument(1)));

        fileAssetService.deleteImagesForNote(99L);

        verify(fileStorageService).delete("images/2026/12/a1.png");
        verify(fileAssetMapper).deleteById(1L);
        verify(fileAssetMapper, never()).deleteById(2L);
        verify(fileAssetMapper).unbindNote(2L);
    }
}
