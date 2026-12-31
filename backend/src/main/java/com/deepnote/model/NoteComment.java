package com.deepnote.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/** 笔记评论 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NoteComment {
    private Long id;
    private Long noteId;
    private Long userId;
    private String content;
    private Long replyToId;
    private Boolean isDeleted;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    /** 关联展示字段（查询时联表填充） */
    private String username;
    private String avatar;
    /** 被回复评论的用户名 */
    private String replyToUsername;
}
