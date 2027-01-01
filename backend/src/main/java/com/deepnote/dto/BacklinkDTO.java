package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 反向链接条目：链接到当前笔记的笔记摘要。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "反向链接条目")
public class BacklinkDTO {
    @Schema(description = "来源笔记 ID")
    private Long id;

    @Schema(description = "来源笔记标题")
    private String title;

    @Schema(description = "来源笔记类型")
    private String noteType;

    @Schema(description = "正文摘要")
    private String snippet;

    @Schema(description = "最后更新时间")
    private LocalDateTime updatedAt;
}
