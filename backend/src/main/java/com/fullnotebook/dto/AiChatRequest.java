package com.fullnotebook.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(description = "AI聊天请求")
public class AiChatRequest {

    @Schema(description = "用户消息", example = "帮我创建一篇日记")
    private String message;
}
