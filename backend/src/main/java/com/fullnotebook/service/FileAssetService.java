package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.FileAssetDTO;
import com.fullnotebook.mapper.FileAssetMapper;
import com.fullnotebook.model.FileAsset;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Slf4j
@Service
@RequiredArgsConstructor
public class FileAssetService {

    public static final String URL_PREFIX = "/api/files/images/";
    private static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;
    private static final Pattern SAFE_FILE_NAME =
            Pattern.compile("^[0-9a-f]{32}\\.(png|jpg|jpeg|gif|webp)$");
    private static final Map<String, String> EXT_TO_MIME = Map.of(
            "png", "image/png",
            "jpg", "image/jpeg",
            "jpeg", "image/jpeg",
            "gif", "image/gif",
            "webp", "image/webp"
    );

    private final FileAssetMapper fileAssetMapper;
    private final FileStorageService fileStorageService;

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
     * 永久删除笔记前的图片清理：不再被任何其他笔记/历史版本引用的图片删除物理文件与元数据；
     * 若图片仍被其他笔记引用，仅解除当前笔记绑定（note_id 置 NULL），避免误删共享图。
     * 文件删除失败只记日志不阻塞笔记删除，剩余无主文件由定时清理兜底。
     */
    public void deleteImagesForNote(Long noteId) {
        if (noteId == null) return;
        List<FileAsset> assets = fileAssetMapper.findByNoteId(noteId);
        if (assets == null || assets.isEmpty()) return;
        for (FileAsset asset : assets) {
            try {
                String url = URL_PREFIX + asset.getFileName();
                if (isReferencedOutsideNote(url, noteId)) {
                    fileAssetMapper.unbindNote(asset.getId());
                    continue;
                }
                fileStorageService.delete(resolveStoragePath(asset));
                fileAssetMapper.deleteById(asset.getId());
            } catch (Exception e) {
                log.warn("永久删除笔记时清理图片失败 noteId={} fileName={}: {}", noteId, asset.getFileName(), e.getMessage());
            }
        }
    }

    private boolean isReferencedOutsideNote(String url, Long noteId) {
        return fileAssetMapper.existsOtherNoteWithUrl(noteId, url)
                || fileAssetMapper.existsVersionWithUrl(noteId, url);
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

    /** 正文保存后，把上传时未指定 noteId 的图片按文件名匹配回填归属笔记（仅回填上传者本人的未绑定图片）。 */
    public void claimUnboundImages(Long uploaderId, Long noteId, String content) {
        if (uploaderId == null || noteId == null || content == null || !content.contains(URL_PREFIX)) {
            return;
        }
        List<FileAsset> unbound = fileAssetMapper.findUnboundByUploader(uploaderId);
        if (unbound == null || unbound.isEmpty()) {
            return;
        }
        List<Long> matchedIds = new ArrayList<>();
        for (FileAsset asset : unbound) {
            if (content.contains(URL_PREFIX + asset.getFileName())) {
                matchedIds.add(asset.getId());
            }
        }
        if (!matchedIds.isEmpty()) {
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
