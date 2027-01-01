package com.deepnote.controller;

import com.deepnote.ai.AiWritingService;
import com.deepnote.dto.AiWritingRequest;
import com.deepnote.dto.AiWritingResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import reactor.core.Disposable;

import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

@Slf4j
@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI写作", description = "编辑页内 AI 写作与诊断")
@RequiredArgsConstructor
public class AiWritingController {

    private final AiWritingService aiWritingService;
    private final ExecutorService executor = Executors.newCachedThreadPool();

    @PostMapping("/writing")
    @Operation(summary = "编辑页 AI 写作（同步，改写/扩写/续写/翻译/诊断，自动参考其他笔记）")
    public AiWritingResponse writing(
            @RequestBody AiWritingRequest request,
            @RequestAttribute Long userId) {
        return aiWritingService.write(userId, request);
    }

    @PostMapping(value = "/writing/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "编辑页 AI 写作（SSE 流式，支持逐字预览与取消）")
    public SseEmitter writingStream(
            @RequestBody AiWritingRequest request,
            @RequestAttribute Long userId) {
        log.info("[AI写作流式] 开始 | userId={} | action={}", userId, request.getAction());
        AiWritingService.Prepared prepared = aiWritingService.prepare(userId, request);
        SseEmitter emitter = new SseEmitter(120000L);
        StringBuilder accumulated = new StringBuilder();
        AtomicBoolean finished = new AtomicBoolean(false);
        AtomicReference<Disposable> subscription = new AtomicReference<>();

        emitter.onTimeout(() -> {
            cancel(finished, subscription, emitter);
            emitter.complete();
        });
        // fetch 中止时容器触发 onError/IOException，及时取消上游模型流
        emitter.onError(t -> cancel(finished, subscription, emitter));

        // SseEmitter 必须等 Controller 返回、Spring 完成异步响应初始化后才能发送事件
        executor.execute(() -> {
            try {
                emitter.send(SseEmitter.event().name("references").data(prepared.references()));
                subscription.set(aiWritingService.stream(prepared).subscribe(
                        token -> {
                            if (finished.get()) return;
                            accumulated.append(token);
                            // 诊断输出为 JSON，逐字推送会让前端显示半截结构，只在 done 事件返回完整结果
                            if ("diagnose".equals(prepared.action())) return;
                            try {
                                emitter.send(SseEmitter.event().name("delta").data(token));
                            } catch (IOException e) {
                                cancel(finished, subscription, emitter);
                            }
                        },
                        error -> {
                            if (!finished.compareAndSet(false, true)) return;
                            log.warn("[AI写作流式] 生成失败 | userId={} | action={} | msg={}",
                                    userId, prepared.action(), error.getMessage());
                            try {
                                emitter.send(SseEmitter.event().name("error").data(resolveErrorMessage(error)));
                            } catch (IOException ignored) {
                            }
                            emitter.complete();
                        },
                        () -> {
                            if (!finished.compareAndSet(false, true)) return;
                            try {
                                AiWritingResponse response = aiWritingService.finalize(
                                        prepared, accumulated.toString(), request.getLang());
                                emitter.send(SseEmitter.event().name("done").data(response));
                                emitter.complete();
                            } catch (Exception e) {
                                log.warn("[AI写作流式] 结束发送失败 | userId={} | msg={}", userId, e.getMessage());
                                emitter.complete();
                            }
                        }
                ));
            } catch (Exception e) {
                log.warn("[AI写作流式] 启动失败 | userId={} | msg={}", userId, e.getMessage());
                cancel(finished, subscription, emitter);
                emitter.complete();
            }
        });
        return emitter;
    }

    private void cancel(AtomicBoolean finished, AtomicReference<Disposable> subscription, SseEmitter emitter) {
        finished.set(true);
        Disposable sub = subscription.get();
        if (sub != null) sub.dispose();
    }

    private String resolveErrorMessage(Throwable error) {
        Throwable cause = error;
        while (cause.getCause() != null) cause = cause.getCause();
        String msg = cause.getMessage() == null ? "" : cause.getMessage().toLowerCase();
        if (msg.contains("timeout") || msg.contains("timed out")) return "AI 服务响应超时，请稍后重试";
        if (msg.contains("connect") || msg.contains("unreachable") || msg.contains("unknownhost")
                || msg.contains("network")) return "无法连接 AI 服务，请检查网络后重试";
        return "AI 写作失败，请稍后重试";
    }
}
