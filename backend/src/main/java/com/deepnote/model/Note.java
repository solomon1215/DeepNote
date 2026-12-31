package com.deepnote.model;

import lombok.*;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Note {
    private Long id;
    private String title;
    private String noteType;
    private String content;
    private String contentText;
    private Long authorId;
    private String authorName;
    private Boolean isFavorite;
    private Boolean isPinned;
    private Boolean isArchived;
    private Boolean isDeleted;
    private LocalDateTime deletedAt;
    private String shareToken;
    private Boolean shareEnabled;
    private Long folderId;
    private List<Tag> tags;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private Double relevanceScore;
}
