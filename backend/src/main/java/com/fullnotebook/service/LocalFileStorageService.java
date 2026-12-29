package com.fullnotebook.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/**
 * 本地磁盘文件存储实现。所有路径都会解析到 uploadDir 内并做归一化防路径穿越。
 */
@Service
@ConditionalOnProperty(name = "app.storage.type", havingValue = "local", matchIfMissing = true)
public class LocalFileStorageService implements FileStorageService {

    private final Path baseDir;

    public LocalFileStorageService(@Value("${app.upload-dir:./uploads}") String uploadDir) {
        this.baseDir = Paths.get(uploadDir).toAbsolutePath().normalize();
    }

    private Path resolveSafe(String relativePath) {
        Path resolved = baseDir.resolve(relativePath).normalize();
        if (!resolved.startsWith(baseDir)) {
            throw new IllegalArgumentException("非法的文件存储路径");
        }
        return resolved;
    }

    @Override
    public void store(String relativePath, InputStream input, String contentType) throws IOException {
        Path target = resolveSafe(relativePath);
        Files.createDirectories(target.getParent());
        Files.copy(input, target, StandardCopyOption.REPLACE_EXISTING);
    }

    @Override
    public InputStream open(String relativePath) throws IOException {
        Path target = resolveSafe(relativePath);
        if (!Files.isRegularFile(target)) {
            throw new java.io.FileNotFoundException("文件不存在: " + relativePath);
        }
        return Files.newInputStream(target);
    }

    @Override
    public void delete(String relativePath) throws IOException {
        Files.deleteIfExists(resolveSafe(relativePath));
    }

    @Override
    public List<StoredObject> list(String prefix, String cursor, int limit) throws IOException {
        Path base = resolveSafe(prefix);
        if (!Files.isDirectory(base) || limit <= 0) {
            return List.of();
        }
        try (Stream<Path> stream = Files.walk(base)) {
            return stream.filter(Files::isRegularFile)
                    .map(p -> {
                        String key = baseDir.relativize(p).toString().replace('\\', '/');
                        try {
                            return new StoredObject(key, Files.size(p), Files.getLastModifiedTime(p).toInstant());
                        } catch (IOException e) {
                            return null;
                        }
                    })
                    .filter(o -> o != null && (cursor == null || o.key().compareTo(cursor) > 0))
                    .sorted(Comparator.comparing(StoredObject::key))
                    .limit(limit)
                    .toList();
        }
    }
}
