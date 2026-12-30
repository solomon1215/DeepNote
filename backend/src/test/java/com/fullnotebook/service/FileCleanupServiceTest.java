package com.fullnotebook.service;

import com.fullnotebook.mapper.FileCleanupMapper;
import com.fullnotebook.model.FileAsset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class FileCleanupServiceTest {

    @Mock
    private FileCleanupMapper cleanupMapper;

    @Mock
    private FileStorageService storageService;

    private static final String FN_A = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png";
    private static final String FN_B = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png";
    private static final String FN_C = "cccccccccccccccccccccccccccccccc.png";

    // 2026-12-29 12:00 (+08) 固定时钟；graceDays=7 -> cutoff = 2026-12-22 12:00 (+08)
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-29T04:00:00Z"), ZoneOffset.ofHours(8));
    private static final LocalDateTime CUTOFF_LDT = LocalDateTime.of(2026, 12, 22, 12, 0);
    private static final Instant CUTOFF_INSTANT = Instant.parse("2026-12-22T04:00:00Z");

    private FileCleanupService service(boolean dryRun) {
        return new FileCleanupService(cleanupMapper, storageService, dryRun, 7, 50, CLOCK);
    }

    private FileAsset asset(long id, String fileName, LocalDateTime unrefSince) {
        return FileAsset.builder()
                .id(id).fileName(fileName)
                .storagePath("images/2026/12/" + fileName)
                .fileSize(2048L)
                .unreferencedSince(unrefSince)
                .createdAt(LocalDateTime.of(2026, 12, 1, 10, 0))
                .build();
    }

    private void emptyScans() {
        when(cleanupMapper.scanNoteImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of());
        when(cleanupMapper.scanVersionImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of());
        when(cleanupMapper.findUnmarkedPage(anyLong(), anyInt())).thenReturn(List.of());
        when(cleanupMapper.findMarkedPage(anyLong(), anyInt())).thenReturn(List.of());
    }

    @Test
    void referencedInNote_notMarked_unreferenced_marked() throws Exception {
        emptyScans();
        when(cleanupMapper.scanNoteImageContents(eq(0L), anyString(), anyInt()))
                .thenReturn(List.of(Map.of("id", 1L, "content", "<p>x</p><img src=\"/api/files/images/" + FN_A + "\"/>")));
        FileAsset a = asset(10L, FN_A, null);
        FileAsset b = asset(11L, FN_B, null);
        when(cleanupMapper.findUnmarkedPage(eq(0L), anyInt())).thenReturn(List.of(a, b));

        CleanupServiceReportWrapper r = new CleanupServiceReportWrapper(service(false).runOnce());
        verify(cleanupMapper).markUnreferenced(List.of(11L));
        assertEquals(1, r.report.markedThisRound());
        assertEquals(1, r.report.referencedNames());
        assertEquals(0, r.report.expiredDeleted());
    }

    @Test
    void referencedOnlyInHistoryVersion_isProtected() throws Exception {
        emptyScans();
        when(cleanupMapper.scanVersionImageContents(eq(0L), anyString(), anyInt()))
                .thenReturn(List.of(Map.of("id", 5L, "content", "<img src=\"/api/files/images/" + FN_C + "\">")));
        when(cleanupMapper.findUnmarkedPage(eq(0L), anyInt()))
                .thenReturn(List.of(asset(12L, FN_C, null)));

        service(false).runOnce();
        verify(cleanupMapper, never()).markUnreferenced(anyList());
    }

    @Test
    void markedExpired_deletesPhysicalThenDbRow_markedFresh_kept() throws Exception {
        emptyScans();
        FileAsset expired = asset(20L, FN_A, CUTOFF_LDT.minusDays(1));
        FileAsset fresh = asset(21L, FN_B, CUTOFF_LDT.plusDays(1));
        when(cleanupMapper.findMarkedPage(eq(0L), anyInt())).thenReturn(List.of(expired, fresh));

        FileCleanupService.CleanupReport report = service(false).runOnce();

        assertEquals(1, report.expiredDeleted());
        assertEquals(2048L, report.freedBytes());
        assertEquals(0, report.failedDeletions());
        InOrder order = inOrder(storageService, cleanupMapper);
        order.verify(storageService).delete("images/2026/12/" + FN_A);
        order.verify(cleanupMapper).deleteByIds(List.of(20L));
        verify(storageService, never()).delete("images/2026/12/" + FN_B);
    }

    @Test
    void markedRevived_clearsMarkAndNeverDeletes() throws Exception {
        emptyScans();
        when(cleanupMapper.scanNoteImageContents(eq(0L), anyString(), anyInt()))
                .thenReturn(List.of(Map.of("id", 3L, "content", "src='/api/files/images/" + FN_A + "'")));
        FileAsset revived = asset(30L, FN_A, CUTOFF_LDT.minusDays(5));
        when(cleanupMapper.findMarkedPage(eq(0L), anyInt())).thenReturn(List.of(revived));

        FileCleanupService.CleanupReport report = service(false).runOnce();

        assertEquals(1, report.revived());
        verify(cleanupMapper).clearUnreferencedMarks(List.of(30L));
        verify(cleanupMapper, never()).deleteByIds(anyList());
        verify(storageService, never()).delete(anyString());
    }

    @Test
    void dryRun_performsZeroWrites() throws Exception {
        emptyScans();
        FileAsset unmarked = asset(40L, FN_A, null);
        FileAsset expired = asset(41L, FN_B, CUTOFF_LDT.minusDays(2));
        when(cleanupMapper.findUnmarkedPage(eq(0L), anyInt())).thenReturn(List.of(unmarked));
        when(cleanupMapper.findMarkedPage(eq(0L), anyInt())).thenReturn(List.of(expired));
        doAnswer(inv -> {
            @SuppressWarnings("unchecked")
            java.util.function.Consumer<FileStorageService.StoredObject> consumer = inv.getArgument(1);
            consumer.accept(new FileStorageService.StoredObject("images/2026/10/" + FN_C, 4096L, CUTOFF_INSTANT.minusSeconds(86400)));
            return null;
        }).when(storageService).visit(eq("images"), any());
        when(cleanupMapper.findExistingFileNames(anyList())).thenReturn(List.of());

        FileCleanupService.CleanupReport report = service(true).runOnce();

        assertTrue(report.dryRun());
        assertEquals(1, report.unreferencedUnmarked());
        assertEquals(0, report.markedThisRound());
        assertEquals(1, report.expiredDeleted());
        assertEquals(1, report.deletedHeadless());
        assertEquals(0, report.freedBytes());
        assertEquals(2048L + 4096L, report.reclaimableBytes());

        verify(cleanupMapper, never()).markUnreferenced(anyList());
        verify(cleanupMapper, never()).clearUnreferencedMarks(anyList());
        verify(cleanupMapper, never()).deleteByIds(anyList());
        verify(storageService, never()).delete(anyString());
    }

    @Test
    void headlessFiles_skipsKnownFreshAndNonImageFiles() throws Exception {
        emptyScans();
        String headlessName = "dddddddddddddddddddddddddddddddd.png";
        List<FileStorageService.StoredObject> allObjects = List.of(
                new FileStorageService.StoredObject("images/2026/10/" + headlessName, 100L, CUTOFF_INSTANT.minusSeconds(3600)),
                new FileStorageService.StoredObject("images/2026/10/" + FN_A, 100L, CUTOFF_INSTANT.minusSeconds(3600)),
                new FileStorageService.StoredObject("images/2026/10/" + FN_B, 100L, Instant.now(CLOCK)),
                new FileStorageService.StoredObject("images/readme.txt", 10L, CUTOFF_INSTANT.minusSeconds(3600))
        );
        doAnswer(inv -> {
            @SuppressWarnings("unchecked")
            java.util.function.Consumer<FileStorageService.StoredObject> consumer = inv.getArgument(1);
            allObjects.forEach(consumer);
            return null;
        }).when(storageService).visit(eq("images"), any());
        when(cleanupMapper.findExistingFileNames(anyList())).thenAnswer(inv -> {
            List<String> in = inv.getArgument(0);
            return in.contains(FN_A) ? List.of(FN_A) : List.of();
        });

        FileCleanupService.CleanupReport report = service(false).runOnce();

        assertEquals(1, report.deletedHeadless());
        verify(storageService, never()).list(anyString(), any(), anyInt());
        verify(storageService).delete("images/2026/10/" + headlessName);
        verify(storageService, never()).delete("images/2026/10/" + FN_A);
        verify(storageService, never()).delete("images/2026/10/" + FN_B);
        verify(storageService, never()).delete("images/readme.txt");
    }

    @Test
    void crossMonthDeletion_usesStoredPathOrCreatedAtMonthNotCurrentMonth() throws Exception {
        emptyScans();
        LocalDateTime oldDate = LocalDateTime.of(2026, 11, 15, 10, 0);
        FileAsset legacy = FileAsset.builder().id(60L).fileName(FN_A).storagePath(null)
                .fileSize(100L).unreferencedSince(CUTOFF_LDT.minusDays(3)).createdAt(oldDate).build();
        FileAsset stored = FileAsset.builder().id(61L).fileName(FN_B).storagePath("images/2026/11/custom/" + FN_B)
                .fileSize(100L).unreferencedSince(CUTOFF_LDT.minusDays(3)).createdAt(oldDate).build();
        when(cleanupMapper.findMarkedPage(eq(0L), anyInt())).thenReturn(List.of(legacy, stored));

        service(false).runOnce();

        verify(storageService).delete("images/2026/11/" + FN_A);
        verify(storageService).delete("images/2026/11/custom/" + FN_B);
        verify(storageService, never()).delete(contains("images/2026/12/"));
    }

    @Test
    void physicalDeleteFailure_keepsMetadataForNextRoundRetry() throws Exception {
        emptyScans();
        FileAsset expired = asset(70L, FN_A, CUTOFF_LDT.minusDays(3));
        when(cleanupMapper.findMarkedPage(eq(0L), anyInt())).thenReturn(List.of(expired));
        doThrow(new IOException("disk locked")).when(storageService).delete(anyString());

        FileCleanupService.CleanupReport report = service(false).runOnce();

        assertEquals(1, report.failedDeletions());
        assertEquals(0, report.expiredDeleted());
        assertEquals(0, report.freedBytes());
        verify(cleanupMapper, never()).deleteByIds(anyList());
    }

    @Test
    void contentScan_usesSmallBoundedBatchEvenWhenAssetBatchIsLarge() {
        when(cleanupMapper.scanNoteImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of());
        when(cleanupMapper.scanVersionImageContents(anyLong(), anyString(), anyInt())).thenReturn(List.of());
        when(cleanupMapper.findUnmarkedPage(anyLong(), anyInt())).thenReturn(List.of());
        when(cleanupMapper.findMarkedPage(anyLong(), anyInt())).thenReturn(List.of());

        // 资产分页 batchSize=500，但正文扫描必须远小于它，避免一次拉大量 MEDIUMTEXT
        new FileCleanupService(cleanupMapper, storageService, false, 7, 500, CLOCK).runOnce();

        org.mockito.ArgumentCaptor<Integer> noteLimit = org.mockito.ArgumentCaptor.forClass(Integer.class);
        org.mockito.ArgumentCaptor<Integer> versionLimit = org.mockito.ArgumentCaptor.forClass(Integer.class);
        verify(cleanupMapper).scanNoteImageContents(eq(0L), eq("/api/files/images/"), noteLimit.capture());
        verify(cleanupMapper).scanVersionImageContents(eq(0L), eq("/api/files/images/"), versionLimit.capture());
        assertEquals(50, noteLimit.getValue());
        assertEquals(50, versionLimit.getValue());
    }

    @Test
    void markedMultiPage_flushesEachPageBeforeFetchingNext() throws Exception {
        emptyScans();
        List<FileAsset> firstPage = new java.util.ArrayList<>();
        for (int i = 0; i < 50; i++) {
            firstPage.add(asset(100L + i, String.format("%032x.png", 100L + i), CUTOFF_LDT.minusDays(3)));
        }
        FileAsset last = asset(200L, "dddddddddddddddddddddddddddddddd.png", CUTOFF_LDT.minusDays(3));
        when(cleanupMapper.findMarkedPage(eq(0L), eq(50))).thenReturn(firstPage);
        when(cleanupMapper.findMarkedPage(eq(149L), eq(50))).thenReturn(List.of(last));

        FileCleanupService.CleanupReport report = service(false).runOnce();

        assertEquals(51, report.expiredDeleted());
        InOrder order = inOrder(cleanupMapper);
        order.verify(cleanupMapper).findMarkedPage(0L, 50);
        order.verify(cleanupMapper).deleteByIds(argThat(ids -> ids.size() == 50));
        order.verify(cleanupMapper).findMarkedPage(149L, 50);
        order.verify(cleanupMapper).deleteByIds(List.of(200L));
    }

    private record CleanupServiceReportWrapper(FileCleanupService.CleanupReport report) {}
}
