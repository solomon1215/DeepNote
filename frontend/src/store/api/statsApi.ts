import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithResult } from './baseQuery';

export interface WritingStatsOverview {
  noteCount: number;
  totalChars: number;
  monthNewNotes: number;
  currentStreak: number;
  longestStreak: number;
}

export interface WritingStatsDailyPoint {
  date: string; // yyyy-MM-dd
  chars: number;
  noteCount: number;
}

export interface WritingStatsTagDist {
  name: string;
  color: string;
  noteCount: number;
}

export interface WritingStatsTopNote {
  id: number;
  title: string;
  chars: number;
  updatedAt: string;
}

export interface WritingStats {
  overview: WritingStatsOverview;
  dailyTrend: WritingStatsDailyPoint[];
  heatmap: WritingStatsDailyPoint[];
  tags: WritingStatsTagDist[];
  topNotes: WritingStatsTopNote[];
}

export const statsApi = createApi({
  reducerPath: 'statsApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['WritingStats'],
  endpoints: (builder) => ({
    getWritingStats: builder.query<WritingStats, void>({
      query: () => '/stats/writing',
      providesTags: ['WritingStats'],
      // 统计数据每日更新，页面停留期间 5 分钟轮询刷新一次
      keepUnusedDataFor: 300,
    }),
  }),
});

export const { useGetWritingStatsQuery } = statsApi;
