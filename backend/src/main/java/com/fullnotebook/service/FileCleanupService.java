package com.fullnotebook.service;

import com.fullnotebook.mapper.FileCleanupMapper;
import com.fullnotebook.model.FileAsset;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 孤儿图片定时清理：采用打标-延迟清除（Mark-and-Sweep）两阶段策略。
 * - 引用来源同时覆盖 notes.content（含回收站）与 note_versions.content（时光机快照），防止误删。
 * - 首次发现无人引用只打 unreferenced_since 标记，放满 graceDays 冷静期后才真正删除；期间被重新引用则撤销标记。
 * - 另做磁盘兜底扫描：清理 file_assets 表已无记录（如历史永久删笔记 CASCADE 遗留）的磁盘无头文件。
 * - dryRun=true 时只扫描统计和记日志，不做任何 UPDATE / DELETE。
 */
@Service
public class FileCleanupService {

    private static final Logger log = LoggerFactory.getLogger(FileCleanupService.class);
    private static final String STORAGE_PREFIX = "images";
    /** 正文扫描单批行数上限：正文为 MEDIUMTEXT，远小于 file_assets 的 batchSize，避免一次把大量 HTML 拉进堆 */
    private static final int CONTENT_SCAN_BATCH = 50;
    private static final Pattern IMAGE_NAME_IN_URL =
            Pattern.compile("/api/files/images/([0-9a-f]{32}\\.(?:png|jpg|jpeg|gif|webp))");
    private static final Pattern SAFE_FILE_NAME =
            Pattern.compile("^[0-9a-f]{32}\\.(png|jpg|jpeg|gif|webp)$");

    private final FileCleanupMapper cleanupMapper;
    private final FileStorageService storageService;
    private final boolean dryRun;
    private final int graceDays;
    private final int batchSize;
    private final Clock clock;

    @Autowired
    public FileCleanupService(FileCleanupMapper cleanupMapper,
                              FileStorageService storageService,
                              @Value("${app.file-cleanup.dry-run:true}") boolean dryRun,
                              @Value("${app.file-cleanup.grace-days:7}") int graceDays,
                              @Value("${app.file-cleanup.batch-size:500}") int batchSize) {
        this(cleanupMapper, storageService, dryRun, graceDays, batchSize, Clock.systemDefaultZone());
    }

    public FileCleanupService(FileCleanupMapper cleanupMapper,
                              FileStorageService storageService,
                              boolean dryRun,
                              int graceDays,
                              int batchSize,
                              Clock clock) {
        this.cleanupMapper = cleanupMapper;
        this.storageService = storageService;
        this.dryRun = dryRun;
        // 防御性下限：冷静期最小 1 天，防止误配为 0/负数导致新上传图片被立即回收
        this.graceDays = Math.max(1, graceDays);
        this.batchSize = Math.min(1000, Math.max(50, batchSize));
        this.clock = clock;
    }

    /** 注意：dryRun=true 时 expiredDeleted / deletedHeadless 为“预计可删除数量”预览，freedBytes 恒为 0，预计释放字节看 reclaimableBytes。 */
    public record CleanupReport(
            boolean dryRun,
            long referencedNames,
            long unreferencedUnmarked,
            long markedThisRound,
            long revived,
            long expiredDeleted,
            long deletedHeadless,
            long failedDeletions,
            long freedBytes,
            long reclaimableBytes
    ) {}

    public CleanupReport runOnce() {
        long startMs = System.currentTimeMillis();
        LocalDateTime cutoffTime = LocalDateTime.now(clock).minusDays(graceDays);
        Instant cutoffInstant = Instant.now(clock).minus(graceDays, ChronoUnit.DAYS);

        Set<String> referencedNames = collectReferencedFileNames();

        long[] counts = new long[7]; // 0 unreferencedUnmarked, 1 marked, 2 revived, 3 expiredDeleted, 4 failed, 5 freedBytes, 6 reclaimableBytes
        List<String> sampleUnreferenced = new ArrayList<>();

        processUnmarked(referencedNames, counts, sampleUnreferenced);
        processMarked(referencedNames, cutoffTime, counts);

        HeadlessResult headless = cleanHeadlessFiles(cutoffInstant);

        CleanupReport report = new CleanupReport(
                dryRun,
                referencedNames.size(),
                counts[0],
                dryRun ? 0 : counts[1],
                counts[2],
                counts[3],
                headless.count,
                counts[4] + headless.failed,
                counts[5] + headless.freedBytes,
                counts[6] + headless.reclaimableBytes
        );

        log.info("图片清理完成(dryRun={}): 被引用文件={}, 无引用未打标={}, 本轮新打标={}, 恢复引用撤标={}, " +
                        "到期可删={}, 磁盘无头可删={}, 预计可释放={}MB, 实际释放={}MB, 失败={}, 耗时={}ms",
                dryRun, report.referencedNames(), report.unreferencedUnmarked(), report.markedThisRound(),
                report.revived(), report.expiredDeleted(), report.deletedHeadless(),
                report.reclaimableBytes() / 1048576, report.freedBytes() / 1048576,
                report.failedDeletions(), System.currentTimeMillis() - startMs);
        if (dryRun && !sampleUnreferenced.isEmpty()) {
            log.info("dry-run 抽样无引用未打标文件(前{}个): {}", sampleUnreferenced.size(), sampleUnreferenced);
        }
        return report;
    }

    /** 汇总所有正文和历史版本引用的图片文件名集合（游标分批拉含图行，只保留文件名，不堆积 HTML） */
    private Set<String> collectReferencedFileNames() {
        Set<String> names = new HashSet<>();
        scanIntoSet("notes", names);
        scanIntoSet("note_versions", names);
        return names;
    }

    private void scanIntoSet(String source, Set<String> names) {
        long lastId = 0;
        while (true) {
            List<Map<String, Object>> rows = "notes".equals(source)
                    ? cleanupMapper.scanNoteImageContents(lastId, FileAssetService.URL_PREFIX, CONTENT_SCAN_BATCH)
                    : cleanupMapper.scanVersionImageContents(lastId, FileAssetService.URL_PREFIX, CONTENT_SCAN_BATCH);
            if (rows == null || rows.isEmpty()) {
                break;
            }
            for (Map<String, Object> row : rows) {
                Object idObj = row.get("id");
                if (idObj instanceof Number n) {
                    lastId = Math.max(lastId, n.longValue());
                }
                String content = (String) row.get("content");
                if (content != null && !content.isEmpty()) {
                    Matcher m = IMAGE_NAME_IN_URL.matcher(content);
                    while (m.find()) {
                        names.add(m.group(1));
                    }
                }
            }
            if (rows.size() < CONTENT_SCAN_BATCH) {
                break;
            }
        }
    }

    private void processUnmarked(Set<String> referencedNames, long[] counts, List<String> sampleUnreferenced) {
        long lastId = 0;
        while (true) {
            List<FileAsset> page = cleanupMapper.findUnmarkedPage(lastId, batchSize);
            if (page == null || page.isEmpty()) {
                break;
            }
            List<Long> toMark = new ArrayList<>();
            for (FileAsset asset : page) {
                lastId = Math.max(lastId, asset.getId());
                if (!referencedNames.contains(asset.getFileName())) {
                    toMark.add(asset.getId());
                    counts[0]++;
                    if (dryRun && sampleUnreferenced.size() < 20) {
                        sampleUnreferenced.add(asset.getFileName());
                    }
                }
            }
            if (!dryRun && !toMark.isEmpty()) {
                cleanupMapper.markUnreferenced(toMark);
                counts[1] += toMark.size();
            }
            if (page.size() < batchSize) {
                break;
            }
        }
    }

    /**
     * 逐页处理已打标资产：每页内立即撤标/删除，不把全量到期列表攒在内存里。
     * 内存峰值与 batchSize 成正比，与到期图片总量无关。
     */
    private void processMarked(Set<String> referencedNames, LocalDateTime cutoffTime, long[] counts) {
        long lastId = 0;
        while (true) {
            List<FileAsset> page = cleanupMapper.findMarkedPage(lastId, batchSize);
            if (page == null || page.isEmpty()) {
                break;
            }
            List<Long> toRevive = new ArrayList<>();
            List<FileAsset> expired = new ArrayList<>();
            for (FileAsset asset : page) {
                lastId = Math.max(lastId, asset.getId());
                if (referencedNames.contains(asset.getFileName())) {
                    toRevive.add(asset.getId());
                    counts[2]++;
                } else if (asset.getUnreferencedSince() != null
                        && !asset.getUnreferencedSince().isAfter(cutoffTime)) {
                    expired.add(asset);
                    counts[6] += asset.getFileSize() == null ? 0 : asset.getFileSize();
                }
            }
            if (!dryRun && !toRevive.isEmpty()) {
                cleanupMapper.clearUnreferencedMarks(toRevive);
            }
            if (!expired.isEmpty()) {
                if (dryRun) {
                    counts[3] += expired.size();
                } else {
                    deleteExpiredBatch(expired, counts);
                }
            }
            if (page.size() < batchSize) {
                break;
            }
        }
    }

    private void deleteExpiredBatch(List<FileAsset> expired, long[] counts) {
        for (int i = 0; i < expired.size(); i += 100) {
            List<FileAsset> chunk = expired.subList(i, Math.min(i + 100, expired.size()));
            List<Long> deletedIds = new ArrayList<>();
            for (FileAsset asset : chunk) {
                try {
                    storageService.delete(FileAssetService.resolveStoragePath(asset));
                    deletedIds.add(asset.getId());
                    counts[3]++;
                    counts[5] += asset.getFileSize() == null ? 0 : asset.getFileSize();
                } catch (IOException | RuntimeException e) {
                    counts[4]++;
                    log.warn("孤儿图片物理删除失败 fileName={}: {}", asset.getFileName(), e.getMessage());
                }
            }
            if (!deletedIds.isEmpty()) {
                // 先删文件后删库行：若此处失败，库行下轮重删不存在的文件幂等成功后再删行
                cleanupMapper.deleteByIds(deletedIds);
            }
        }
    }

    private static final class HeadlessResult {
        long count, failed, reclaimableBytes, freedBytes;
    }

    /**
     * 清理 file_assets 中已无元数据记录、且最后修改时间已过冷静期的磁盘无头文件。
     * 使用单次流式 visit 遍历存储（目录只扫一遍），按批次攒满后 flush 查库处理，内存有界且不做 O(N²) 翻页重扫。
     */
    private HeadlessResult cleanHeadlessFiles(Instant cutoffInstant) {
        HeadlessResult result = new HeadlessResult();
        List<FileStorageService.StoredObject> buffer = new ArrayList<>();
        int batchLimit = Math.min(batchSize, 500);
        try {
            storageService.visit(STORAGE_PREFIX, obj -> {
                String fileName = obj.key().substring(obj.key().lastIndexOf('/') + 1);
                if (!SAFE_FILE_NAME.matcher(fileName).matches()) {
                    return;
                }
                Instant modified = obj.lastModified();
                if (modified != null && modified.isBefore(cutoffInstant)) {
                    buffer.add(obj);
                    if (buffer.size() >= batchLimit) {
                        flushHeadlessBatch(buffer, result);
                        buffer.clear();
                    }
                }
            });
        } catch (IOException e) {
            log.warn("扫描磁盘孤儿图片目录失败，提前结束本轮磁盘兜底（已处理部分不回滚）: {}", e.getMessage());
        }
        if (!buffer.isEmpty()) {
            flushHeadlessBatch(buffer, result);
        }
        return result;
    }

    private void flushHeadlessBatch(List<FileStorageService.StoredObject> batch, HeadlessResult acc) {
        Set<String> candidates = new HashSet<>();
        Map<String, FileStorageService.StoredObject> eligibleByName = new HashMap<>();
        for (FileStorageService.StoredObject obj : batch) {
            String fileName = obj.key().substring(obj.key().lastIndexOf('/') + 1);
            candidates.add(fileName);
            eligibleByName.put(fileName, obj);
        }

        Set<String> existing = new HashSet<>();
        List<String> candidateList = new ArrayList<>(candidates);
        for (int i = 0; i < candidateList.size(); i += 500) {
            List<String> sub = candidateList.subList(i, Math.min(i + 500, candidateList.size()));
            List<String> found = cleanupMapper.findExistingFileNames(sub);
            if (found != null) existing.addAll(found);
        }

        long deleted = 0, failed = 0, freedBytes = 0, reclaimableBytes = 0;
        for (Map.Entry<String, FileStorageService.StoredObject> entry : eligibleByName.entrySet()) {
            if (existing.contains(entry.getKey())) continue;
            FileStorageService.StoredObject obj = entry.getValue();
            reclaimableBytes += obj.size();
            if (dryRun) {
                deleted++;
            } else {
                try {
                    storageService.delete(obj.key());
                    deleted++;
                    freedBytes += obj.size();
                } catch (IOException | RuntimeException e) {
                    failed++;
                    log.warn("磁盘无头文件删除失败 key={}: {}", obj.key(), e.getMessage());
                }
            }
        }
        acc.count += deleted;
        acc.failed += failed;
        acc.freedBytes += freedBytes;
        acc.reclaimableBytes += reclaimableBytes;
    }
}
