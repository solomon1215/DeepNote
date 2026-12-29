package com.fullnotebook.model;

import lombok.Data;

/** 笔记与标签联表行，用于批量查询避免逐笔记查标签的 N+1 */
@Data
public class NoteTagRow {
    private Long noteId;
    private Long id;
    private String name;
    private String color;
}
