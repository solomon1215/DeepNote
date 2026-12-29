package com.fullnotebook.model;

import lombok.Data;

/** 协作者权限批量查询行 */
@Data
public class NotePermissionRow {
    private Long noteId;
    private String permission;
}
