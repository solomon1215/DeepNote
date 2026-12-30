package com.fullnotebook.service;

import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.List;
import java.util.function.Consumer;

/**
 * 文件存储抽象：业务层只按相对存储键（如 images/2026/12/uuid.png）存取文件。
 * 当前默认实现为本地磁盘 LocalFileStorageService；以后切换 MinIO / OSS / S3 时，
 * 新增一个实现类并通过配置 app.storage.type 切换即可，业务代码无需改动。
 */
public interface FileStorageService {

    /** 将输入流写入指定相对存储键。relativePath 必须使用正斜杠分隔，且不含 .. */
    void store(String relativePath, InputStream input, String contentType) throws IOException;

    /** 打开指定相对存储键的内容流（由调用方负责关闭） */
    InputStream open(String relativePath) throws IOException;

    /** 删除指定相对存储键对应的文件，不存在时不报错 */
    void delete(String relativePath) throws IOException;

    /** 列出的对象信息：key 为相对存储键（正斜杠分隔） */
    record StoredObject(String key, long size, Instant lastModified) {}

    /**
     * 按字典序分页列出 prefix 下的文件（用于兜底清理无元数据的孤儿文件）。
     * cursor 为上一页最后一个 key（不含），首页传 null；返回条数最多为 limit。
     * 批量扫描请优先使用 {@link #visit(String, Consumer)} 单次遍历，避免反复重扫目录。
     */
    default List<StoredObject> list(String prefix, String cursor, int limit) throws IOException {
        return List.of();
    }

    /**
     * 单次遍历消费 prefix 下所有对象（同步消费完毕后再返回，不保证跨对象存储的字典序）。
     * 本地实现只遍历一次目录；对象存储实现对应分页拉取并逐个回调，无需反复从头列举。
     */
    default void visit(String prefix, Consumer<StoredObject> consumer) throws IOException {
        String cursor = null;
        int pageSize = 500;
        while (true) {
            List<StoredObject> page = list(prefix, cursor, pageSize);
            if (page == null || page.isEmpty()) {
                break;
            }
            for (StoredObject obj : page) {
                consumer.accept(obj);
            }
            if (page.size() < pageSize) {
                break;
            }
            cursor = page.get(page.size() - 1).key();
        }
    }
}
