package com.fullnotebook.controller;

import com.fullnotebook.ai.NoteAiTools;
import com.fullnotebook.dto.AiChatRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import reactor.core.publisher.Flux;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Slf4j
@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI", description = "AI写作助手")
public class AiController {

    private final ChatClient chatClient;
    private final NoteAiTools noteAiTools;
    private final ExecutorService executor = Executors.newCachedThreadPool();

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
            
            你之前的对话中如果已经创建过笔记，可以参考之前的笔记内容来回答用户的问题。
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
        log.info("[AI对话] 非流式请求 | userId={} | historySize={} | message={}",
                userId, request.getHistory() != null ? request.getHistory().size() : 0, request.getMessage());

        List<Message> messages = buildMessages(request, userId);
        String response = chatClient.prompt()
                .messages(messages)
                .tools(noteAiTools)
                .toolContext(Map.of("userId", userId))
                .call()
                .content();

        log.info("[AI对话] 非流式响应 | userId={} | responseLength={}", userId, response.length());
        return Map.of("response", response);
    }

    @PostMapping(value = "/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "AI对话（流式）")
    public SseEmitter chatStream(
            @RequestBody AiChatRequest request,
            @RequestAttribute Long userId) {
        log.info("[AI对话] 流式请求 | userId={} | historySize={} | message={}",
                userId, request.getHistory() != null ? request.getHistory().size() : 0, request.getMessage());

        SseEmitter emitter = new SseEmitter(120000L);
        emitter.onTimeout(emitter::complete);
        emitter.onError(t -> emitter.complete());

        List<Message> messages = buildMessages(request, userId);

        executor.execute(() -> {
            try {
                Flux<String> flux = chatClient.prompt()
                        .messages(messages)
                        .tools(noteAiTools)
                        .toolContext(Map.of("userId", userId))
                        .stream()
                        .content();

                flux.doOnNext(token -> {
                    try {
                        emitter.send(SseEmitter.event()
                                .name("token")
                                .data(token, MediaType.TEXT_PLAIN));
                    } catch (IOException e) {
                        log.warn("Failed to send SSE token", e);
                        emitter.complete();
                    }
                })
                .doOnComplete(() -> {
                    log.info("[AI对话] 流式完成 | userId={}", userId);
                    try {
                        emitter.send(SseEmitter.event()
                                .name("done")
                                .data("[DONE]", MediaType.TEXT_PLAIN));
                    } catch (IOException e) {
                        log.warn("Failed to send done event", e);
                    }
                    emitter.complete();
                })
                .doOnError(error -> {
                    log.error("[AI对话] 流式错误 | userId={}", userId, error);
                    try {
                        emitter.send(SseEmitter.event()
                                .name("error")
                                .data(resolveErrorMessage(error), MediaType.TEXT_PLAIN));
                    } catch (IOException e) {
                        log.warn("Failed to send error event", e);
                    }
                    try {
                        emitter.send(SseEmitter.event()
                                .name("done")
                                .data("[DONE]", MediaType.TEXT_PLAIN));
                    } catch (IOException e) {
                        log.warn("Failed to send done event on error", e);
                    }
                    emitter.complete();
                })
                .subscribe();
            } catch (Exception e) {
                log.error("Failed to start AI stream", e);
                try {
                    emitter.send(SseEmitter.event()
                            .name("error")
                            .data(resolveErrorMessage(e), MediaType.TEXT_PLAIN));
                } catch (IOException ex) {
                    log.warn("Failed to send error event", ex);
                }
                try {
                    emitter.send(SseEmitter.event()
                            .name("done")
                            .data("[DONE]", MediaType.TEXT_PLAIN));
                } catch (IOException ex) {
                    log.warn("Failed to send done event", ex);
                }
                emitter.complete();
            }
        });

        return emitter;
    }

    private String resolveErrorMessage(Throwable error) {
        Throwable cause = error;
        while (cause.getCause() != null) {
            cause = cause.getCause();
        }
        String msg = cause.getMessage() == null ? "" : cause.getMessage().toLowerCase();
        if (msg.contains("timeout") || msg.contains("timed out")) {
            return "AI 服务响应超时，请稍后重试";
        }
        if (msg.contains("connect") || msg.contains("unreachable") || msg.contains("unknownhost")
                || msg.contains("network")) {
            return "无法连接 AI 服务，请检查网络后重试";
        }
        return "AI 服务暂时不可用，请稍后重试";
    }

    private List<Message> buildMessages(AiChatRequest request, Long userId) {
        List<Message> messages = new ArrayList<>();

        // 1. System message
        messages.add(new SystemMessage(SYSTEM_PROMPT));

        // 2. 历史消息（最多取最近10轮 = 20条）
        if (request.getHistory() != null && !request.getHistory().isEmpty()) {
            List<AiChatRequest.ChatMessageDTO> recentHistory = request.getHistory();
            if (recentHistory.size() > 20) {
                recentHistory = recentHistory.subList(recentHistory.size() - 20, recentHistory.size());
            }
            for (AiChatRequest.ChatMessageDTO h : recentHistory) {
                if ("user".equals(h.getRole())) {
                    messages.add(new UserMessage(h.getContent()));
                } else if ("assistant".equals(h.getRole())) {
                    messages.add(new AssistantMessage(h.getContent()));
                }
            }
            log.debug("[AI对话] 拼接历史消息 {} 条", recentHistory.size());
        }

        // 3. 当前用户消息
        messages.add(new UserMessage(request.getMessage()));

        return messages;
    }
}
