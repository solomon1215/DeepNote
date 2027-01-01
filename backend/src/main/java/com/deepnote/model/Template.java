package com.deepnote.model;

import lombok.*;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Template {
    private Long id;
    private String name;
    private String description;
    private String content;
    private String nameEn;
    private String descriptionEn;
    private String contentEn;
    private String categoryEn;
    private String category;
    private String icon;
    private Boolean isSystem;
    private Long authorId;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
