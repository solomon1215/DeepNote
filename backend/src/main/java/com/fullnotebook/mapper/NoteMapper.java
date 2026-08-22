package com.fullnotebook.mapper;

import com.fullnotebook.model.Note;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface NoteMapper {

    @Select("""
        SELECT n.id, n.title, n.content, n.author_id, u.username AS author_name, n.is_favorite, n.is_archived, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE (n.author_id = #{userId} OR n.id IN (SELECT note_id FROM note_collaborators WHERE user_id = #{userId}))
          AND n.is_archived = 0
        ORDER BY n.updated_at DESC
    """)
    List<Note> findByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.content, n.author_id, u.username AS author_name, n.is_favorite, n.is_archived, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE (n.author_id = #{userId} OR n.id IN (SELECT note_id FROM note_collaborators WHERE user_id = #{userId}))
          AND n.is_favorite = 1 AND n.is_archived = 0
        ORDER BY n.updated_at DESC
    """)
    List<Note> findFavoritesByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.content, n.author_id, u.username AS author_name, n.is_favorite, n.is_archived, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE n.author_id != #{userId}
          AND n.id IN (SELECT note_id FROM note_collaborators WHERE user_id = #{userId})
          AND n.is_archived = 0
        ORDER BY n.updated_at DESC
    """)
    List<Note> findCollaboratedByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.content, n.author_id, u.username AS author_name, n.is_favorite, n.is_archived, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE (n.author_id = #{userId} OR n.id IN (SELECT note_id FROM note_collaborators WHERE user_id = #{userId}))
          AND n.is_archived = 1
        ORDER BY n.updated_at DESC
    """)
    List<Note> findArchivedByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.content, n.author_id, u.username AS author_name, n.is_favorite, n.is_archived, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE n.id = #{id}
    """)
    Note findById(Long id);

    @Insert("INSERT INTO notes (title, content, author_id, created_at, updated_at) VALUES (#{title}, #{content}, #{authorId}, NOW(), NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Note note);

    @Update("UPDATE notes SET title = #{title}, content = #{content}, updated_at = NOW() WHERE id = #{id}")
    int update(Note note);

    @Update("UPDATE notes SET is_favorite = NOT is_favorite, updated_at = NOW() WHERE id = #{id}")
    int toggleFavorite(Long id);

    @Update("UPDATE notes SET is_archived = NOT is_archived, updated_at = NOW() WHERE id = #{id}")
    int toggleArchive(Long id);

    @Delete("DELETE FROM notes WHERE id = #{id}")
    int deleteById(Long id);

    @Insert("INSERT INTO note_collaborators (note_id, user_id) VALUES (#{noteId}, #{userId})")
    int insertCollaborator(@Param("noteId") Long noteId, @Param("userId") Long userId);

    @Insert("INSERT INTO note_tags (note_id, tag_id) VALUES (#{noteId}, #{tagId})")
    int insertNoteTag(@Param("noteId") Long noteId, @Param("tagId") Long tagId);

    @Delete("DELETE FROM note_tags WHERE note_id = #{noteId}")
    int deleteNoteTags(Long noteId);

    @Select("""
        SELECT n.id, n.title, n.content, n.author_id, u.username AS author_name, n.is_favorite, n.is_archived, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE (n.author_id = #{userId} OR n.id IN (SELECT note_id FROM note_collaborators WHERE user_id = #{userId}))
          AND n.is_archived = 0
          AND (n.title LIKE CONCAT('%', #{keyword}, '%') OR n.content LIKE CONCAT('%', #{keyword}, '%'))
        ORDER BY n.updated_at DESC
    """)
    List<Note> searchByKeyword(@Param("userId") Long userId, @Param("keyword") String keyword);
}
