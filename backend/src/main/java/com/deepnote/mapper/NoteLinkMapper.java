package com.deepnote.mapper;

import com.deepnote.model.NoteLink;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface NoteLinkMapper {

    @Select("SELECT id, source_note_id, target_note_id, created_at FROM note_links WHERE source_note_id = #{sourceId}")
    List<NoteLink> findBySource(@Param("sourceId") Long sourceId);

    @Insert("""
            INSERT INTO note_links (source_note_id, target_note_id) VALUES (#{sourceId}, #{targetId})
            """)
    int insert(@Param("sourceId") Long sourceId, @Param("targetId") Long targetId);

    @Delete("DELETE FROM note_links WHERE source_note_id = #{sourceId} AND target_note_id = #{targetId}")
    int deleteOne(@Param("sourceId") Long sourceId, @Param("targetId") Long targetId);

    @Delete("DELETE FROM note_links WHERE source_note_id = #{sourceId}")
    int deleteBySource(@Param("sourceId") Long sourceId);

    /** 反向链接列表：链接到 targetNoteId 的、未删除的、与目标笔记同作者的笔记 */
    @Select("""
            SELECT n.id, n.title, n.note_type, SUBSTRING(n.content_text, 1, 100) AS snippet, n.updated_at
            FROM note_links l
            JOIN notes n ON n.id = l.source_note_id
            WHERE l.target_note_id = #{targetId}
              AND n.is_deleted = 0
              AND n.author_id = #{authorId}
            ORDER BY n.updated_at DESC
            """)
    List<java.util.Map<String, Object>> findBacklinkRows(@Param("targetId") Long targetId, @Param("authorId") Long authorId);
}
