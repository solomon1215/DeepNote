package com.deepnote.service;

import com.deepnote.dto.WritingStatsDTO;
import com.deepnote.mapper.StatsMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 写作统计服务：概览 / 每日趋势 / 热力图 / 标签分布 / 高产笔记。
 * 聚合与补零在 Java 侧完成，SQL 只做带索引过滤的分组聚合。
 */
@Service
@RequiredArgsConstructor
public class StatsService {

    private static final int TREND_DAYS = 30;
    private static final int HEATMAP_DAYS = 84; // 12 周

    private final StatsMapper statsMapper;

    public WritingStatsDTO getWritingStats(Long userId) {
        // 1. 概览
        Map<String, Object> ov = statsMapper.selectOverview(userId);
        List<LocalDate> activeDates = statsMapper.selectActiveDates(userId);
        int[] streaks = calcStreaks(activeDates);
        WritingStatsDTO.Overview overview = new WritingStatsDTO.Overview(
                toLong(ov.get("noteCount")),
                toLong(ov.get("totalChars")),
                toLong(ov.get("monthNew")),
                streaks[0],
                streaks[1]
        );

        // 2. 每日活动：一次查 90 天，趋势取近 30 天，热力图取 84 天，缺日补零
        LocalDate today = LocalDate.now();
        Map<LocalDate, long[]> byDay = new HashMap<>();
        for (Map<String, Object> row : statsMapper.selectDailyActivity(userId, today.minusDays(HEATMAP_DAYS - 1L))) {
            LocalDate d = ((java.sql.Date) row.get("d")).toLocalDate();
            byDay.put(d, new long[]{toLong(row.get("chars")), toLong(row.get("noteCount"))});
        }

        List<WritingStatsDTO.DailyPoint> trend = fillDaily(byDay, today.minusDays(TREND_DAYS - 1L), today);
        List<WritingStatsDTO.DailyPoint> heatmap = fillDaily(byDay, today.minusDays(HEATMAP_DAYS - 1L), today);

        // 3. 标签分布
        List<WritingStatsDTO.TagDist> tags = new ArrayList<>();
        for (Map<String, Object> row : statsMapper.selectTagDistribution(userId)) {
            tags.add(new WritingStatsDTO.TagDist(
                    (String) row.get("name"),
                    (String) row.get("color"),
                    toLong(row.get("noteCount"))
            ));
        }

        // 4. 高产笔记
        List<WritingStatsDTO.TopNote> tops = new ArrayList<>();
        for (Map<String, Object> row : statsMapper.selectTopNotes(userId)) {
            tops.add(new WritingStatsDTO.TopNote(
                    toLong(row.get("id")),
                    (String) row.get("title"),
                    toLong(row.get("chars")),
                    (String) row.get("updatedAt")
            ));
        }

        return new WritingStatsDTO(overview, trend, heatmap, tags, tops);
    }

    /** [当前连续天数, 历史最长连续天数]：连续 = 相邻活跃日期间隔 1 天 */
    private int[] calcStreaks(List<LocalDate> dates) {
        if (dates.isEmpty()) return new int[]{0, 0};
        Set<LocalDate> set = new HashSet<>(dates);
        int current = 0;
        LocalDate cursor = LocalDate.now();
        // 今天还没写不打断连续，从昨天起算
        if (!set.contains(cursor)) cursor = cursor.minusDays(1);
        while (set.contains(cursor)) {
            current++;
            cursor = cursor.minusDays(1);
        }
        int longest = 1;
        List<LocalDate> sorted = dates.stream().sorted().toList();
        int run = 1;
        for (int i = 1; i < sorted.size(); i++) {
            long gap = ChronoUnit.DAYS.between(sorted.get(i - 1), sorted.get(i));
            run = gap == 1 ? run + 1 : 1;
            longest = Math.max(longest, run);
        }
        longest = Math.max(longest, current);
        return new int[]{current, longest};
    }

    private List<WritingStatsDTO.DailyPoint> fillDaily(Map<LocalDate, long[]> byDay, LocalDate from, LocalDate to) {
        List<WritingStatsDTO.DailyPoint> list = new ArrayList<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            long[] v = byDay.getOrDefault(d, new long[]{0, 0});
            list.add(new WritingStatsDTO.DailyPoint(d.toString(), v[0], v[1]));
        }
        return list;
    }

    private long toLong(Object v) {
        if (v == null) return 0;
        return v instanceof Number n ? n.longValue() : Long.parseLong(v.toString());
    }
}
