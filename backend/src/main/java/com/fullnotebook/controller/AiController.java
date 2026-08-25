package com.fullnotebook.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

@Slf4j
@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI", description = "AI写作助手")
public class AiController {

    private final ChatClient chatClient;
    private final NoteAiTools noteAiTools;
    private final ObjectMapper objectMapper;
    private final ExecutorService executor = Executors.newCachedThreadPool();

    private static final String SYSTEM_PROMPT = """
            你是一个专业的AI写作助手，帮助用户创建和管理笔记。

            你的能力：
            1. 根据用户的原始内容，生成结构化的笔记（使用HTML格式）
            2. 自动推断合适的标题和标签
            3. 美化内容排版，添加合适的标题层级、列表、强调等
            4. 为已有笔记生成修改建议（用户确认后才会应用）

            当用户要求创建笔记、写日记、记录想法时：
            - 使用 createNote 工具创建笔记
            - 标题要简洁有力
            - 内容要使用HTML格式，包含合适的排版（h2/h3标题、p段落、ul/ol列表、strong强调等）
            - 根据内容自动推断1-3个标签

            当用户要求修改、润色、改写、优化、精简已有笔记时：
            - 使用 proposeNoteUpdate 工具生成修改建议（不要直接修改，用户确认后才会应用）
            - content 必须是修改后的完整HTML内容
            - summary 用一句话说明改动要点
            - 生成建议后，提醒用户在聊天卡片中确认应用

            需要查看某篇笔记全文时使用 getNoteDetail 工具。
            笔记列表和搜索结果仅含摘要，需要全文时请先调用 getNoteDetail。

            创建笔记后，告诉用户笔记已创建成功，并简要说明笔记内容。

            如果用户只是闲聊或问其他问题，正常对话即可，不需要调用工具。

            你之前的对话中如果已经创建过笔记，可以参考之前的笔记内容来回答用户的问题。
            """;

    private static final int MAX_CURRENT_NOTE_CONTENT = 4000;
    private static final int MAX_HISTORY_MESSAGES = 20;

    public AiController(ChatClient.Builder chatClientBuilder, NoteAiTools noteAiTools, ObjectMapper objectMapper) {
        this.chatClient = chatClientBuilder.build();
        this.noteAiTools = noteAiTools;
        this.objectMapper = objectMapper;
    }

    @PostMapping("/chat")
    @Operation(summary = "AI对话（非流式）")
    public Map<String, String> chat(
            @RequestBody AiChatRequest request,
            @RequestAttribute Long userId) {
        log.info("[AI对话] 非流式请求 | userId={} | historySize={} | hasCurrentNote={} | message={}",
                userId, sizeOf(request.getHistory()), request.getCurrentNote() != null, request.getMessage());

        List<Message> messages = buildMessages(request);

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
        log.info("[AI对话] 流式请求 | userId={} | historySize={} | hasCurrentNote={} | message={}",
                userId, sizeOf(request.getHistory()), request.getCurrentNote() != null, request.getMessage());

        SseEmitter emitter = new SseEmitter(120000L);
        emitter.onTimeout(emitter::complete);
        emitter.onError(t -> emitter.complete());

        List<Message> messages = buildMessages(request);
        Map<String, Object> toolContext = buildToolContext(userId, emitter);

        executor.execute(() -> {
            try {
                Flux<String> flux = chatClient.prompt()
                        .messages(messages)
                        .tools(noteAiTools)
                        .toolContext(toolContext)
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

    private List<Message> buildMessages(AiChatRequest request) {
        List<Message> messages = new ArrayList<>();

        // 1. System prompt + 当前笔记上下文
        StringBuilder systemPrompt = new StringBuilder(SYSTEM_PROMPT);
        AiChatRequest.CurrentNoteDTO currentNote = request.getCurrentNote();
        if (currentNote != null && currentNote.getId() != null) {
            systemPrompt.append("\n\n").append(buildCurrentNoteContext(currentNote));
        }
        messages.add(new SystemMessage(systemPrompt.toString()));

        // 2. 历史消息（最多取最近10轮 = 20条）
        if (request.getHistory() != null && !request.getHistory().isEmpty()) {
            List<AiChatRequest.ChatMessageDTO> recentHistory = request.getHistory();
            if (recentHistory.size() > MAX_HISTORY_MESSAGES) {
                recentHistory = recentHistory.subList(recentHistory.size() - MAX_HISTORY_MESSAGES, recentHistory.size());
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

    private String buildCurrentNoteContext(AiChatRequest.CurrentNoteDTO note) {
        String content = note.getContent() == null ? "" : note.getContent();
        if (content.length() > MAX_CURRENT_NOTE_CONTENT) {
            content = content.substring(0, MAX_CURRENT_NOTE_CONTENT) + "\n...(内容过长已截断，完整内容可调用 getNoteDetail 获取)";
        }
        return """
                ## 当前笔记上下文
                用户当前正在编辑器中打开以下笔记：
                - 笔记ID：%d
                - 标题：%s
                - 内容（HTML）：
                %s

                如果用户要求修改、润色、改写这篇笔记，请调用 proposeNoteUpdate 工具（noteId 使用上述笔记ID），
                根据用户要求生成修改后的完整标题和内容（HTML格式）。
                """.formatted(
                note.getId(),
                note.getTitle() == null || note.getTitle().isBlank() ? "(无标题)" : note.getTitle(),
                content);
    }

    /**
     * 构建工具上下文：userId 必传；流式接口额外注入 toolEventSink 用于推送工具进度事件
     */
    private Map<String, Object> buildToolContext(Long userId, SseEmitter emitter) {
        Map<String, Object> context = new HashMap<>();
        context.put("userId", userId);
        context.put("toolEventSink", (Consumer<Map<String, Object>>) event -> {
            try {
                emitter.send(SseEmitter.event()
                        .name("tool")
                        .data(objectMapper.writeValueAsString(event), MediaType.APPLICATION_JSON));
            } catch (IOException e) {
                log.warn("Failed to send tool event", e);
            }
        });
        return context;
    }

    private int sizeOf(List<?> list) {
        return list == null ? 0 : list.size();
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
}
