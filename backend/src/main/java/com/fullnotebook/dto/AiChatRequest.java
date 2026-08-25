package com.fullnotebook.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;

@Data
@Schema(description = "AI聊天请求")
public class AiChatRequest {

    @Schema(description = "用户消息", example = "帮我创建一篇日记")
    private String message;

    @Schema(description = "对话历史消息")
    private List<ChatMessageDTO> history;

    @Schema(description = "当前正在编辑的笔记上下文（编辑器内对话时携带）")
    private CurrentNoteDTO currentNote;

    @Data
    @Schema(description = "历史消息")
    public static class ChatMessageDTO {
        @Schema(description = "角色：user 或 assistant")
        private String role;

        @Schema(description = "消息内容")
        private String content;
    }

    @Data
    @Schema(description = "当前笔记上下文")
    public static class CurrentNoteDTO {
        @Schema(description = "笔记ID")
        private Long id;

        @Schema(description = "笔记标题")
        private String title;

        @Schema(description = "笔记内容（HTML）")
        private String content;
    }
}
