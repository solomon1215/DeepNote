package com.deepnote.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 笔记双向链接关系：source 笔记正文中包含指向 target 笔记的 noteLink 节点。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NoteLink {
    private Long id;
    private Long sourceNoteId;
    private Long targetNoteId;
    private LocalDateTime createdAt;
}
