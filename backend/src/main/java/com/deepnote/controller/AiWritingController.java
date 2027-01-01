package com.deepnote.controller;

import com.deepnote.ai.AiWritingService;
import com.deepnote.dto.AiWritingRequest;
import com.deepnote.dto.AiWritingResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI写作", description = "编辑页内 AI 写作与诊断")
@RequiredArgsConstructor
public class AiWritingController {

    private final AiWritingService aiWritingService;

    @PostMapping("/writing")
    @Operation(summary = "编辑页 AI 写作（改写/扩写/续写/翻译/诊断，自动参考其他笔记）")
    public AiWritingResponse writing(
            @RequestBody AiWritingRequest request,
            @RequestAttribute Long userId) {
        return aiWritingService.write(userId, request);
    }
}
