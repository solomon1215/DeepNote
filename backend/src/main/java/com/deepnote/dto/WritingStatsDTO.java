package com.deepnote.dto;

import java.util.List;

/**
 * 写作统计面板数据。口径说明：
 * - 字数以 content_text 的 CHAR_LENGTH 计（中文按字符数）
 * - 每日字数 = 当天有编辑活动的笔记当前字数之和（活跃字数，非净增字数）
 */
public record WritingStatsDTO(
        Overview overview,
        List<DailyPoint> dailyTrend,
        List<DailyPoint> heatmap,
        List<TagDist> tags,
        List<TopNote> topNotes
) {

    public record Overview(
            long noteCount,
            long totalChars,
            long monthNewNotes,
            int currentStreak,
            int longestStreak
    ) {}

    /** 某天的活跃字数与编辑笔记数 */
    public record DailyPoint(String date, long chars, long noteCount) {}

    public record TagDist(String name, String color, long noteCount) {}

    public record TopNote(Long id, String title, long chars, String updatedAt) {}
}
