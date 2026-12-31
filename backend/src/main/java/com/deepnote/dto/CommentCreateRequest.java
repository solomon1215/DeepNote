package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
public class CommentCreateRequest {

    @Schema(description = "评论内容，@用户名 触发提及")
    private String content;

    @Schema(description = "被回复的评论 ID，为空则是独立评论")
    private Long replyToId;
}
