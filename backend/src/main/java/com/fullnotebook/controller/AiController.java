package com.fullnotebook.controller;

import com.fullnotebook.ai.NoteAiTools;
import com.fullnotebook.dto.AiChatRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import reactor.core.publisher.Flux;

import java.io.IOException;
import java.util.Map;

@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI", description = "AI写作助手")
public class AiController {

    private final ChatClient chatClient;
    private final NoteAiTools noteAiTools;

    private static final String SYSTEM_PROMPT = """
            你是一个专业的AI写作助手，帮助用户创建和美化笔记。
            
            你的能力：
            1. 根据用户的原始内容，生成结构化的笔记（使用HTML格式）
            2. 自动推断合适的标题和标签
            3. 美化内容排版，添加合适的标题层级、列表、强调等
            
            当用户要求创建笔记、写日记、记录想法时：
            - 使用 createNote 工具创建笔记
            - 标题要简洁有力
            - 内容要使用HTML格式，包含合适的排版（h2/h3标题、p段落、ul/ol列表、strong强调等）
            - 根据内容自动推断1-3个标签
            
            创建笔记后，告诉用户笔记已创建成功，并简要说明笔记内容。
            
            如果用户只是闲聊或问其他问题，正常对话即可，不需要调用工具。
            """;

    public AiController(ChatClient.Builder chatClientBuilder, NoteAiTools noteAiTools) {
        this.chatClient = chatClientBuilder.build();
        this.noteAiTools = noteAiTools;
    }

    @PostMapping("/chat")
    @Operation(summary = "AI对话（非流式）")
    public Map<String, String> chat(
            @RequestBody AiChatRequest request,
            @RequestAttribute Long userId) {
        String response = chatClient.prompt()
                .system(SYSTEM_PROMPT)
                .user(request.getMessage())
                .tools(noteAiTools)
                .toolContext(Map.of("userId", userId))
                .call()
                .content();
        return Map.of("response", response);
    }

    @PostMapping(value = "/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "AI对话（流式）")
    public SseEmitter chatStream(
            @RequestBody AiChatRequest request,
            @RequestAttribute Long userId) {
        SseEmitter emitter = new SseEmitter(120000L);

        Flux<String> flux = chatClient.prompt()
                .system(SYSTEM_PROMPT)
                .user(request.getMessage())
                .tools(noteAiTools)
                .toolContext(Map.of("userId", userId))
                .stream()
                .content();

        flux.subscribe(
                token -> {
                    try {
                        emitter.send(SseEmitter.event()
                                .name("token")
                                .data(token, MediaType.TEXT_PLAIN));
                    } catch (IOException e) {
                        emitter.completeWithError(e);
                    }
                },
                error -> {
                    try {
                        emitter.send(SseEmitter.event().name("done").data("[DONE]"));
                    } catch (IOException ignored) {}
                    emitter.completeWithError(error);
                },
                () -> {
                    try {
                        emitter.send(SseEmitter.event().name("done").data("[DONE]"));
                    } catch (IOException ignored) {}
                    emitter.complete();
                }
        );

        return emitter;
    }
}
