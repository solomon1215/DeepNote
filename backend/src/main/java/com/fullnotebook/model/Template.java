package com.fullnotebook.model;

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
    private String category;
    private String icon;
    private Boolean isSystem;
    private Long authorId;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
