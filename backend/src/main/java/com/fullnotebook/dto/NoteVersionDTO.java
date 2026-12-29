package com.fullnotebook.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "笔记历史版本")
public class NoteVersionDTO {

    @Schema(description = "版本记录ID")
    private Long id;

    @Schema(description = "笔记ID")
    private Long noteId;

    @Schema(description = "版本序号（每篇笔记递增）")
    private Integer versionNumber;

    @Schema(description = "版本标题")
    private String title;

    @Schema(description = "HTML 内容快照（仅详情接口返回，列表接口为 null）")
    private String content;

    @Schema(description = "来源：MANUAL 手动 / AUTO 自动 / PRE_RESTORE 回滚前自动备份")
    private String source;

    @Schema(description = "版本备注")
    private String summary;

    @Schema(description = "创建人名称")
    private String creatorName;

    @Schema(description = "正文字符数")
    private Integer charCount;

    @Schema(description = "创建时间")
    private LocalDateTime createdAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    @Schema(description = "存档结果（去重或冷却跳过时 created=false）")
    public static class CreateResult {
        private boolean created;
        private String message;
        private NoteVersionDTO version;
    }
}
