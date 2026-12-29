package com.fullnotebook.mapper;

import com.fullnotebook.model.NoteVersion;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface NoteVersionMapper {

    @Select("""
        SELECT id, note_id, version_number, title, NULL AS content, source, summary, creator_name, char_count, content_hash, created_at
        FROM note_versions
        WHERE note_id = #{noteId}
        ORDER BY version_number DESC
    """)
    List<NoteVersion> findListByNoteId(Long noteId);

    @Select("SELECT * FROM note_versions WHERE id = #{id}")
    NoteVersion findById(Long id);

    @Select("SELECT * FROM note_versions WHERE note_id = #{noteId} ORDER BY version_number DESC LIMIT 1")
    NoteVersion findLatestByNoteId(Long noteId);

    @Select("SELECT COALESCE(MAX(version_number), 0) FROM note_versions WHERE note_id = #{noteId}")
    int maxVersionNumber(Long noteId);

    @Insert("""
        INSERT INTO note_versions (note_id, version_number, title, content, source, summary, creator_name, char_count, content_hash)
        VALUES (#{noteId}, #{versionNumber}, #{title}, #{content}, #{source}, #{summary}, #{creatorName}, #{charCount}, #{contentHash})
    """)
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insertVersion(NoteVersion version);

    @Delete("DELETE FROM note_versions WHERE id = #{id}")
    int deleteById(Long id);

    @Delete("""
        DELETE FROM note_versions
        WHERE note_id = #{noteId} AND source = 'AUTO'
          AND id NOT IN (
              SELECT id FROM (
                  SELECT id FROM note_versions
                  WHERE note_id = #{noteId} AND source = 'AUTO'
                  ORDER BY version_number DESC
                  LIMIT #{keep}
              ) t
          )
    """)
    int pruneAutoVersions(@Param("noteId") Long noteId, @Param("keep") int keep);
}
