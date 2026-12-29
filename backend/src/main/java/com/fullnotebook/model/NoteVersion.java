package com.fullnotebook.model;

import lombok.*;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NoteVersion {
    private Long id;
    private Long noteId;
    private Integer versionNumber;
    private String title;
    private String content;
    private String source;
    private String summary;
    private String creatorName;
    private Integer charCount;
    private String contentHash;
    private LocalDateTime createdAt;
}
