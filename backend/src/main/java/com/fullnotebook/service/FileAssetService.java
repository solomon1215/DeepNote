package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.FileAssetDTO;
import com.fullnotebook.mapper.FileAssetMapper;
import com.fullnotebook.mapper.FileCleanupMapper;
import com.fullnotebook.model.FileAsset;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
@RequiredArgsConstructor
public class FileAssetService {

    public static final String URL_PREFIX = "/api/files/images/";
    private static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;
    private static final Pattern SAFE_FILE_NAME =
            Pattern.compile("^[0-9a-f]{32}\\.(png|jpg|jpeg|gif|webp)$");
    private static final Pattern IMAGE_URL_PATTERN =
            Pattern.compile("/api/files/images/([0-9a-f]{32}\\.(?:png|jpg|jpeg|gif|webp))");
    private static final int MAX_CLAIM_FILE_NAMES = 500;
    private static final int REF_SCAN_BATCH_SIZE = 200;
    private static final int SQL_BATCH_SIZE = 200;
    private static final Map<String, String> EXT_TO_MIME = Map.of(
            "png", "image/png",
            "jpg", "image/jpeg",
            "jpeg", "image/jpeg",
            "gif", "image/gif",
            "webp", "image/webp"
    );

    private final FileAssetMapper fileAssetMapper;
    private final FileStorageService fileStorageService;
    private final FileCleanupMapper cleanupMapper;

    public record ImageResource(FileAsset asset, InputStream input) {}

    public FileAssetDTO uploadImage(Long userId, Long noteId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw AppException.badRequest("请选择要上传的图片");
        }
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw AppException.badRequest("图片大小不能超过 10MB");
        }

        String originalName = file.getOriginalFilename() == null ? "" : file.getOriginalFilename();
        String ext = extractExtension(originalName);
        if (ext.isEmpty() || !EXT_TO_MIME.containsKey(ext)) {
            throw AppException.badRequest("仅支持 JPG、PNG、GIF、WebP 格式图片");
        }

        byte[] header;
        try (InputStream in = file.getInputStream()) {
            header = in.readNBytes(16);
        } catch (IOException e) {
            throw AppException.badRequest("读取上传文件失败");
        }
        if (!matchesMagic(header, ext)) {
            throw AppException.badRequest("文件内容与图片格式不符");
        }

        String fileName = UUID.randomUUID().toString().replace("-", "") + "." + ext;
        String relativePath = buildRelativePath(fileName, LocalDate.now());
        String mimeType = EXT_TO_MIME.get(ext);
        try (InputStream in = file.getInputStream()) {
            fileStorageService.store(relativePath, in, mimeType);
        } catch (IOException e) {
            log.error("图片写入存储失败 fileName={}", fileName, e);
            throw new AppException(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR, "图片保存失败，请稍后重试");
        }

        FileAsset asset = FileAsset.builder()
                .fileName(fileName)
                .storagePath(relativePath)
                .noteId(noteId)
                .uploaderId(userId)
                .mimeType(mimeType)
                .fileSize(file.getSize())
                .build();
        try {
            fileAssetMapper.insert(asset);
        } catch (RuntimeException e) {
            try {
                fileStorageService.delete(relativePath);
            } catch (IOException cleanupError) {
                log.warn("图片元数据入库失败后清理物理文件失败: {}", relativePath, cleanupError);
            }
            throw e;
        }

        return new FileAssetDTO(asset.getId(), fileName, URL_PREFIX + fileName, mimeType, file.getSize());
    }

    /** 校验文件名合法后按唯一索引查元数据；调用方需先完成访问权限校验再调用本方法返回流。 */
    public FileAsset findByFileName(String fileName) {
        if (fileName == null || !SAFE_FILE_NAME.matcher(fileName).matches()) {
            throw AppException.notFound("图片不存在");
        }
        FileAsset asset = fileAssetMapper.findByFileName(fileName);
        if (asset == null) {
            throw AppException.notFound("图片不存在");
        }
        return asset;
    }

    public ImageResource openImage(FileAsset asset) {
        String relativePath = resolveStoragePath(asset);
        try {
            return new ImageResource(asset, fileStorageService.open(relativePath));
        } catch (IOException e) {
            log.warn("图片物理文件读取失败 fileName={} path={}: {}", asset.getFileName(), relativePath, e.getMessage());
            throw AppException.notFound("图片文件不存在或已被清理");
        }
    }

    /**
     * 永久删除笔记时清理其名下图片（必须在调用方的 @Transactional 内调用）：
     * 1. 外部引用只做一轮正向游标扫描（其他笔记正文 + 其他笔记历史版本），替代逐图 LOCATE 全表扫；
     * 2. 库行解绑/删除与笔记删除同事务提交，任何 SQL 异常直接抛出回滚，不吞异常；
     * 3. 磁盘物理文件注册到事务提交成功后（afterCommit）再删，避免事务回滚导致笔记还在但图片没了。
     *    若提交后物理删除失败，库行已删，剩余文件由定时清理的“磁盘无头文件兜底”在冷静期后自动回收。
     */
    public void deleteImagesForNote(Long noteId) {
        if (noteId == null) return;
        List<FileAsset> assets = fileAssetMapper.findByNoteId(noteId);
        if (assets == null || assets.isEmpty()) return;

        Map<String, FileAsset> byUrl = new HashMap<>();
        for (FileAsset asset : assets) {
            byUrl.put(URL_PREFIX + asset.getFileName(), asset);
        }

        Set<String> sharedUrls = findUrlsReferencedOutsideNote(noteId, byUrl.keySet());

        List<Long> unbindIds = new ArrayList<>();
        List<Long> deleteIds = new ArrayList<>();
        List<String> pathsToDelete = new ArrayList<>();
        for (Map.Entry<String, FileAsset> entry : byUrl.entrySet()) {
            FileAsset asset = entry.getValue();
            if (sharedUrls.contains(entry.getKey())) {
                unbindIds.add(asset.getId());
            } else {
                deleteIds.add(asset.getId());
                pathsToDelete.add(resolveStoragePath(asset));
            }
        }

        for (int i = 0; i < unbindIds.size(); i += SQL_BATCH_SIZE) {
            fileAssetMapper.unbindNotes(unbindIds.subList(i, Math.min(i + SQL_BATCH_SIZE, unbindIds.size())));
        }
        for (int i = 0; i < deleteIds.size(); i += SQL_BATCH_SIZE) {
            fileAssetMapper.deleteByIds(deleteIds.subList(i, Math.min(i + SQL_BATCH_SIZE, deleteIds.size())));
        }

        if (!pathsToDelete.isEmpty()) {
            runAfterCommit(() -> deletePhysicalFilesQuietly(pathsToDelete, noteId));
        }
    }

    /** 正向游标扫描其他笔记正文与其他笔记历史版本，提取候选 URL 中被外部引用的部分（纯 SELECT，无逐图 LOCATE） */
    private Set<String> findUrlsReferencedOutsideNote(Long noteId, Set<String> candidateUrls) {
        Set<String> shared = new HashSet<>();
        String urlPrefix = URL_PREFIX;
        long lastId = 0;
        while (shared.size() < candidateUrls.size()) {
            List<Map<String, Object>> rows = cleanupMapper.scanNoteImageContents(lastId, urlPrefix, REF_SCAN_BATCH_SIZE);
            if (rows == null || rows.isEmpty()) break;
            for (Map<String, Object> row : rows) {
                Object idObj = row.get("id");
                if (idObj instanceof Number n && n.longValue() == noteId) {
                    lastId = Math.max(lastId, n.longValue());
                    continue;
                }
                if (row.get("content") != null) {
                    collectCandidateUrls(String.valueOf(row.get("content")), candidateUrls, shared);
                }
                lastId = Math.max(lastId, ((Number) idObj).longValue());
            }
            if (rows.size() < REF_SCAN_BATCH_SIZE) break;
        }
        // 扫描其他笔记历史版本（本笔记自身的版本会随 notes 行 CASCADE 一起删除，不算外部引用）
        lastId = 0;
        while (shared.size() < candidateUrls.size()) {
            List<Map<String, Object>> rows = cleanupMapper.scanVersionImageContents(lastId, urlPrefix, REF_SCAN_BATCH_SIZE);
            if (rows == null || rows.isEmpty()) break;
            for (Map<String, Object> row : rows) {
                Object idObj = row.get("id");
                Object noteIdObj = row.get("note_id");
                long rowNoteId = noteIdObj instanceof Number n ? n.longValue() : -1L;
                if (rowNoteId != noteId && row.get("content") != null) {
                    collectCandidateUrls(String.valueOf(row.get("content")), candidateUrls, shared);
                }
                lastId = Math.max(lastId, ((Number) idObj).longValue());
            }
            if (rows.size() < REF_SCAN_BATCH_SIZE) break;
        }
        return shared;
    }

    private void collectCandidateUrls(String content, Set<String> candidateUrls, Set<String> out) {
        Matcher m = IMAGE_URL_PATTERN.matcher(content);
        while (m.find()) {
            String url = URL_PREFIX + m.group(1);
            if (candidateUrls.contains(url)) out.add(url);
        }
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private void deletePhysicalFilesQuietly(List<String> paths, Long noteId) {
        for (String path : paths) {
            try {
                fileStorageService.delete(path);
            } catch (Exception e) {
                // 提交后失败仅记日志：元数据已删，残留文件由定时清理的无头文件扫描回收
                log.warn("永久删除笔记后清理物理图片失败(将由无头文件清理兜底) noteId={} path={}: {}", noteId, path, e.getMessage());
            }
        }
    }

    /** 优先使用库中保存的准确存储路径；老数据兜底按 created_at 的年月推导（不能用当前时间，跨月会读不到）。 */
    public static String resolveStoragePath(FileAsset asset) {
        if (asset.getStoragePath() != null && !asset.getStoragePath().isBlank()) {
            return asset.getStoragePath();
        }
        LocalDate date = asset.getCreatedAt() != null
                ? asset.getCreatedAt().toLocalDate()
                : LocalDate.now();
        return buildRelativePath(asset.getFileName(), date);
    }

    /** 正文保存后，从正文正则提取文件名，按 uk_file_name 精确点查当前用户的未绑定图并回填归属笔记。 */
    public void claimUnboundImages(Long uploaderId, Long noteId, String content) {
        if (uploaderId == null || noteId == null || content == null || !content.contains(URL_PREFIX)) {
            return;
        }
        Set<String> fileNames = new LinkedHashSet<>();
        Matcher m = IMAGE_URL_PATTERN.matcher(content);
        while (m.find() && fileNames.size() < MAX_CLAIM_FILE_NAMES) {
            fileNames.add(m.group(1));
        }
        if (fileNames.isEmpty()) {
            return;
        }
        List<Long> matchedIds = fileAssetMapper.findUnboundIdsByFileNames(uploaderId, new ArrayList<>(fileNames));
        if (matchedIds != null && !matchedIds.isEmpty()) {
            fileAssetMapper.bindNoteIds(noteId, uploaderId, matchedIds);
        }
    }

    static String buildRelativePath(String fileName, LocalDate date) {
        return "images/" + date.format(DateTimeFormatter.ofPattern("yyyy/MM")) + "/" + fileName;
    }

    private static String extractExtension(String filename) {
        int idx = filename.lastIndexOf('.');
        if (idx < 0 || idx == filename.length() - 1) {
            return "";
        }
        return filename.substring(idx + 1).toLowerCase(Locale.ROOT);
    }

    /** 文件头魔数嗅探，防止把脚本/可执行文件改名成图片后缀上传 */
    static boolean matchesMagic(byte[] h, String ext) {
        if (h == null) return false;
        switch (ext) {
            case "jpg", "jpeg" -> {
                return h.length >= 3 && (h[0] & 0xFF) == 0xFF && (h[1] & 0xFF) == 0xD8 && (h[2] & 0xFF) == 0xFF;
            }
            case "png" -> {
                int[] sig = {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
                if (h.length < sig.length) return false;
                for (int i = 0; i < sig.length; i++) {
                    if ((h[i] & 0xFF) != sig[i]) return false;
                }
                return true;
            }
            case "gif" -> {
                return h.length >= 4 && h[0] == 'G' && h[1] == 'I' && h[2] == 'F' && h[3] == '8';
            }
            case "webp" -> {
                if (h.length < 12) return false;
                return h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F'
                        && h[8] == 'W' && h[9] == 'E' && h[10] == 'B' && h[11] == 'P';
            }
            default -> {
                return false;
            }
        }
    }
}
