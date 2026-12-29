package com.fullnotebook.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FileAsset {

    private Long id;
    private String fileName;
    private String storagePath;
    private Long noteId;
    private Long uploaderId;
    private String mimeType;
    private Long fileSize;
    private LocalDateTime unreferencedSince;
    private LocalDateTime createdAt;
}
