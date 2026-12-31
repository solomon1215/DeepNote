package com.deepnote.controller;

import com.deepnote.common.Result;
import com.deepnote.dto.WritingStatsDTO;
import com.deepnote.service.StatsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/stats")
@RequiredArgsConstructor
@Tag(name = "Stats", description = "写作统计")
public class StatsController {

    private final StatsService statsService;

    @GetMapping("/writing")
    @Operation(summary = "写作统计面板：概览/每日趋势/热力图/标签分布/高产笔记")
    public Result<WritingStatsDTO> writingStats(@RequestAttribute Long userId) {
        return Result.ok(statsService.getWritingStats(userId));
    }
}
