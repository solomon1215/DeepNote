package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * 用户头像上传/移除：扁平存储在 uploads/avatars/ 下（不在 file_assets 体系内，
 * 不参与笔记图片清理），文件名 32 位随机 hex，URL 公开可读（不可枚举）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AvatarService {

    public static final String URL_PREFIX = "/api/files/avatars/";
    private static final long MAX_AVATAR_BYTES = 2L * 1024 * 1024;
    private static final java.util.regex.Pattern SAFE_FILE_NAME =
            java.util.regex.Pattern.compile("^[0-9a-f]{32}\\.(png|jpg|jpeg|gif|webp)$");
    private static final Map<String, String> EXT_TO_MIME = Map.of(
            "png", "image/png",
            "jpg", "image/jpeg",
            "jpeg", "image/jpeg",
            "gif", "image/gif",
            "webp", "image/webp"
    );

    private final UserMapper userMapper;
    private final FileStorageService fileStorageService;

    public record AvatarResource(String fileName, String mimeType, InputStream input) {}

    /** 上传头像：校验格式与大小，落盘后更新用户 avatar 字段，并清理旧头像文件 */
    public String uploadAvatar(Long userId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw AppException.badRequest("请选择要上传的图片");
        }
        if (file.getSize() > MAX_AVATAR_BYTES) {
            throw AppException.badRequest("头像大小不能超过 2MB");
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
        // 头像每用户仅保留一个且 ≤2MB，扁平存储在 avatars/ 根目录，读取/删除无需按月遍历
        String relativePath = "avatars/" + fileName;
        String mimeType = EXT_TO_MIME.get(ext);
        try (InputStream in = file.getInputStream()) {
            fileStorageService.store(relativePath, in, mimeType);
        } catch (IOException e) {
            log.error("头像写入存储失败 userId={} fileName={}", userId, fileName, e);
            throw new AppException(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR, "头像保存失败，请稍后重试");
        }

        // 记录旧头像用于失败回滚与替换后清理
        com.deepnote.model.User user = userMapper.findById(userId);
        if (user == null) {
            deleteStoredQuietly(relativePath);
            throw AppException.notFound("用户不存在");
        }
        String oldUrl = user.getAvatar();
        try {
            userMapper.updateAvatar(userId, URL_PREFIX + fileName);
        } catch (RuntimeException e) {
            deleteStoredQuietly(relativePath);
            throw e;
        }
        if (oldUrl != null && oldUrl.startsWith(URL_PREFIX)) {
            deleteByUrl(oldUrl);
        }
        return URL_PREFIX + fileName;
    }

    /** 移除头像：清空字段并删除物理文件 */
    public void removeAvatar(Long userId) {
        com.deepnote.model.User user = userMapper.findById(userId);
        if (user == null) {
            throw AppException.notFound("用户不存在");
        }
        String oldUrl = user.getAvatar();
        userMapper.updateAvatar(userId, null);
        if (oldUrl != null && oldUrl.startsWith(URL_PREFIX)) {
            deleteByUrl(oldUrl);
        }
    }

    /** 公开读取头像（文件名不可枚举，且头像本身属低敏感资源） */
    public AvatarResource openAvatar(String fileName) {
        if (fileName == null || !SAFE_FILE_NAME.matcher(fileName).matches()) {
            throw AppException.notFound("头像不存在");
        }
        String mimeType = EXT_TO_MIME.get(extractExtension(fileName));
        try {
            InputStream input = fileStorageService.open("avatars/" + fileName);
            return new AvatarResource(fileName, mimeType, input);
        } catch (IOException e) {
            throw AppException.notFound("头像不存在");
        }
    }

    private void deleteByUrl(String url) {
        String fileName = url.substring(URL_PREFIX.length());
        if (!SAFE_FILE_NAME.matcher(fileName).matches()) {
            return;
        }
        deleteStoredQuietly("avatars/" + fileName);
    }

    private void deleteStoredQuietly(String relativePath) {
        try {
            fileStorageService.delete(relativePath);
        } catch (IOException e) {
            log.warn("旧头像物理文件清理失败 path={}: {}", relativePath, e.getMessage());
        }
    }

    private String extractExtension(String name) {
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return "";
        return name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private boolean matchesMagic(byte[] header, String ext) {
        return switch (ext) {
            case "png" -> header.length >= 8 && (header[0] & 0xFF) == 0x89 && header[1] == 'P' && header[2] == 'N' && header[3] == 'G';
            case "jpg", "jpeg" -> header.length >= 3 && (header[0] & 0xFF) == 0xFF && (header[1] & 0xFF) == 0xD8;
            case "gif" -> header.length >= 6 && header[0] == 'G' && header[1] == 'I' && header[2] == 'F';
            case "webp" -> header.length >= 12 && header[0] == 'R' && header[1] == 'I' && header[2] == 'F' && header[3] == 'F'
                    && header[8] == 'W' && header[9] == 'E' && header[10] == 'B' && header[11] == 'P';
            default -> false;
        };
    }
}
