package com.fullnotebook.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Schema(description = "模板信息")
public class TemplateDTO {

    @Schema(description = "模板ID")
    private Long id;

    @Schema(description = "模板名称", example = "会议记录")
    private String name;

    @Schema(description = "模板描述")
    private String description;

    @Schema(description = "模板内容")
    private String content;

    @Schema(description = "模板分类", example = "团队协作")
    private String category;

    @Schema(description = "模板图标", example = "📋")
    private String icon;

    @Schema(description = "是否系统预置")
    private Boolean isSystem;

    @Schema(description = "作者ID")
    private Long authorId;

    @Schema(description = "创建时间")
    private LocalDateTime createdAt;

    @Schema(description = "更新时间")
    private LocalDateTime updatedAt;
}
