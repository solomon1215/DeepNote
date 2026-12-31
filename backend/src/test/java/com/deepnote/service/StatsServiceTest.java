package com.deepnote.service;

import com.deepnote.dto.WritingStatsDTO;
import com.deepnote.mapper.StatsMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StatsServiceTest {

    @Mock
    private StatsMapper statsMapper;

    @InjectMocks
    private StatsService statsService;

    private Map<String, Object> overview(long notes, long chars, long monthNew) {
        Map<String, Object> m = new HashMap<>();
        m.put("noteCount", notes);
        m.put("totalChars", chars);
        m.put("monthNew", monthNew);
        return m;
    }

    @Test
    void dailyTrendFillsMissingDaysWithZero() {
        when(statsMapper.selectOverview(1L)).thenReturn(overview(3, 100, 1));
        when(statsMapper.selectActiveDates(1L)).thenReturn(List.of());
        when(statsMapper.selectDailyActivity(eq(1L), any())).thenReturn(List.of(
                Map.of("d", java.sql.Date.valueOf(LocalDate.now()), "chars", 500L, "noteCount", 2L)
        ));
        when(statsMapper.selectTagDistribution(1L)).thenReturn(List.of());
        when(statsMapper.selectTopNotes(1L)).thenReturn(List.of());

        WritingStatsDTO dto = statsService.getWritingStats(1L);

        // 趋势固定 30 天且包含今天，缺日补零
        assertThat(dto.dailyTrend()).hasSize(30);
        assertThat(dto.dailyTrend().get(29).date()).isEqualTo(LocalDate.now().toString());
        assertThat(dto.dailyTrend().get(29).chars()).isEqualTo(500L);
        assertThat(dto.dailyTrend().get(28).chars()).isZero();
        // 热力图固定 84 天
        assertThat(dto.heatmap()).hasSize(84);
    }

    @Test
    void streakCountsTodayAsActive() {
        LocalDate today = LocalDate.now();
        List<LocalDate> dates = List.of(today, today.minusDays(1), today.minusDays(2), today.minusDays(5));
        int[] streaks = invokeStreaks(dates);
        // 今天昨天前天连续 3 天；历史最长 3
        assertThat(streaks[0]).isEqualTo(3);
        assertThat(streaks[1]).isEqualTo(3);
    }

    @Test
    void streakToleratesTodayWithoutActivity() {
        LocalDate today = LocalDate.now();
        List<LocalDate> dates = List.of(today.minusDays(1), today.minusDays(2), today.minusDays(3));
        int[] streaks = invokeStreaks(dates);
        // 今天没写不打断，连续 3 天
        assertThat(streaks[0]).isEqualTo(3);
    }

    @Test
    void streakBreaksAfterGap() {
        LocalDate today = LocalDate.now();
        List<LocalDate> dates = List.of(today, today.minusDays(1), today.minusDays(4), today.minusDays(5));
        int[] streaks = invokeStreaks(dates);
        assertThat(streaks[0]).isEqualTo(2);
        assertThat(streaks[1]).isEqualTo(2);
    }

    @Test
    void emptyDataReturnsZeroedOverview() {
        when(statsMapper.selectOverview(1L)).thenReturn(new HashMap<>());
        when(statsMapper.selectActiveDates(1L)).thenReturn(List.of());
        when(statsMapper.selectDailyActivity(eq(1L), any())).thenReturn(List.of());
        when(statsMapper.selectTagDistribution(1L)).thenReturn(List.of());
        when(statsMapper.selectTopNotes(1L)).thenReturn(List.of());

        WritingStatsDTO dto = statsService.getWritingStats(1L);
        assertThat(dto.overview().noteCount()).isZero();
        assertThat(dto.overview().totalChars()).isZero();
        assertThat(dto.overview().currentStreak()).isZero();
        assertThat(dto.dailyTrend()).hasSize(30);
    }

    private int[] invokeStreaks(List<LocalDate> dates) {
        when(statsMapper.selectOverview(1L)).thenReturn(overview(1, 10, 1));
        when(statsMapper.selectActiveDates(1L)).thenReturn(dates);
        when(statsMapper.selectDailyActivity(eq(1L), any())).thenReturn(List.of());
        when(statsMapper.selectTagDistribution(1L)).thenReturn(List.of());
        when(statsMapper.selectTopNotes(1L)).thenReturn(List.of());
        return new int[]{
                statsService.getWritingStats(1L).overview().currentStreak(),
                statsService.getWritingStats(1L).overview().longestStreak()
        };
    }
}
