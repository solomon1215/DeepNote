package com.fullnotebook.service;

import java.io.IOException;
import java.io.InputStream;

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
}
