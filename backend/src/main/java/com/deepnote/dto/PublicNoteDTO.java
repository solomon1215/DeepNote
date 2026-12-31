package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Schema(description = "公开分享笔记（免登录只读）")
public class PublicNoteDTO {

    @Schema(description = "笔记标题")
    private String title;

    @Schema(description = "笔记类型：richtext 富文本 / spreadsheet 表格")
    private String noteType;

    @Schema(description = "内容：富文本为 HTML；表格为快照 JSON")
    private String content;

    @Schema(description = "作者用户名")
    private String authorName;

    @Schema(description = "最近更新时间")
    private LocalDateTime updatedAt;
}
