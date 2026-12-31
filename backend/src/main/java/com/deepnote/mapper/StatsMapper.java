package com.deepnote.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 写作统计聚合查询。所有查询均以 author_id + is_deleted 前置过滤，
 * 走 idx_author_list (author_id, is_deleted, ...) 索引，禁全表扫描。
 */
@Mapper
public interface StatsMapper {

    /** 概览：笔记总数 / 累计字数 / 本月新增 */
    @Select("""
        SELECT COUNT(*) AS noteCount,
               COALESCE(SUM(CHAR_LENGTH(content_text)), 0) AS totalChars,
               COALESCE(SUM(created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')), 0) AS monthNew
        FROM notes
        WHERE author_id = #{userId} AND is_deleted = 0
    """)
    Map<String, Object> selectOverview(@Param("userId") Long userId);

    /** 活跃日期列表（用于计算连续写作天数），近期 90 天，Java 侧聚合 */
    @Select("""
        SELECT DISTINCT DATE(updated_at) AS d
        FROM notes
        WHERE author_id = #{userId} AND is_deleted = 0
          AND updated_at >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)
        ORDER BY d
    """)
    List<LocalDate> selectActiveDates(@Param("userId") Long userId);

    /** 按天聚合活跃字数与编辑笔记数（近 days 天） */
    @Select("""
        SELECT DATE(updated_at) AS d,
               COALESCE(SUM(CHAR_LENGTH(content_text)), 0) AS chars,
               COUNT(*) AS noteCount
        FROM notes
        WHERE author_id = #{userId} AND is_deleted = 0
          AND updated_at >= #{since}
        GROUP BY DATE(updated_at)
    """)
    List<Map<String, Object>> selectDailyActivity(@Param("userId") Long userId, @Param("since") LocalDate since);

    /** 标签分布（按未删除笔记数量，取前 8） */
    @Select("""
        SELECT t.name AS name, t.color AS color, COUNT(nt.note_id) AS noteCount
        FROM tags t
        JOIN note_tags nt ON nt.tag_id = t.id
        JOIN notes n ON n.id = nt.note_id AND n.is_deleted = 0
        WHERE t.user_id = #{userId}
        GROUP BY t.id, t.name, t.color
        ORDER BY noteCount DESC
        LIMIT 8
    """)
    List<Map<String, Object>> selectTagDistribution(@Param("userId") Long userId);

    /** 近 30 天高产笔记 Top5（按当前字数） */
    @Select("""
        SELECT id, title, CHAR_LENGTH(content_text) AS chars,
               DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i') AS updatedAt
        FROM notes
        WHERE author_id = #{userId} AND is_deleted = 0
          AND updated_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
        ORDER BY chars DESC
        LIMIT 5
    """)
    List<Map<String, Object>> selectTopNotes(@Param("userId") Long userId);
}
