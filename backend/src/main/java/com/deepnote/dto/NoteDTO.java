package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Schema(description = "笔记信息")
public class NoteDTO {

    @Schema(description = "笔记ID")
    private Long id;

    @Schema(description = "标题", example = "我的笔记")
    private String title;

    @Schema(description = "笔记类型", example = "richtext")
    private String noteType;

    @Schema(description = "内容（仅笔记详情返回，列表与搜索结果不包含）")
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    private String content;

    @Schema(description = "作者ID")
    private Long authorId;

    @Schema(description = "作者用户名")
    private String authorName;

    @Schema(description = "标签列表")
    private List<TagDTO> tags;

    @Schema(description = "是否收藏")
    private Boolean isFavorite;

    @Schema(description = "是否置顶")
    private Boolean isPinned;

    @Schema(description = "所属文件夹ID（null 表示未分组）")
    private Long folderId;

    @Schema(description = "是否归档")
    private Boolean isArchived;

    @Schema(description = "是否已开启公开分享链接（仅所有者/管理员可见该状态）")
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    private Boolean shareEnabled;

    @Schema(description = "公开分享令牌（仅所有者/管理员且已开启时返回）")
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    private String shareToken;

    @Schema(description = "当前用户对该笔记的权限", example = "OWNER", allowableValues = {"OWNER", "ADMIN", "EDIT", "VIEW"})
    private String myPermission;

    @Schema(description = "创建时间")
    private LocalDateTime createdAt;

    @Schema(description = "更新时间")
    private LocalDateTime updatedAt;

    @Schema(description = "进入回收站的时间（仅回收站视图返回）")
    private LocalDateTime deletedAt;

    @Schema(description = "搜索结果正文摘要（已剥离 HTML）")
    private String snippet;

    @Schema(description = "全文检索相关度得分")
    private Double relevanceScore;

    @Data
    @Schema(description = "标签信息")
    public static class TagDTO {
        @Schema(description = "标签ID")
        private Long id;

        @Schema(description = "标签名称", example = "重要")
        private String name;

        @Schema(description = "标签颜色", example = "#FF0000")
        private String color = "#1E3A5F";
    }
}
