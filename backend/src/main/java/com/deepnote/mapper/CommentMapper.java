package com.deepnote.mapper;

import com.deepnote.model.NoteComment;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface CommentMapper {

    @Select("""
            SELECT c.id, c.note_id, c.user_id, c.content, c.reply_to_id, c.is_deleted, c.created_at, c.updated_at,
                   u.username, u.avatar,
                   ru.username AS reply_to_username
            FROM note_comments c
            INNER JOIN users u ON c.user_id = u.id
            LEFT JOIN note_comments rc ON c.reply_to_id = rc.id
            LEFT JOIN users ru ON rc.user_id = ru.id
            WHERE c.note_id = #{noteId} AND c.is_deleted = 0
            ORDER BY c.created_at DESC, c.id DESC
            LIMIT 200
            """)
    List<NoteComment> findByNoteId(Long noteId);

    @Select("""
            SELECT c.id, c.note_id, c.user_id, c.content, c.reply_to_id, c.is_deleted, c.created_at, c.updated_at,
                   u.username, u.avatar,
                   ru.username AS reply_to_username
            FROM note_comments c
            INNER JOIN users u ON c.user_id = u.id
            LEFT JOIN note_comments rc ON c.reply_to_id = rc.id
            LEFT JOIN users ru ON rc.user_id = ru.id
            WHERE c.id = #{id}
            """)
    NoteComment findById(Long id);

    @Insert("""
            INSERT INTO note_comments (note_id, user_id, content, reply_to_id, created_at, updated_at)
            VALUES (#{noteId}, #{userId}, #{content}, #{replyToId}, NOW(), NOW())
            """)
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(NoteComment comment);

    @Update("UPDATE note_comments SET is_deleted = 1 WHERE id = #{id}")
    int softDeleteById(Long id);

    @Select("SELECT COUNT(*) FROM note_comments WHERE note_id = #{noteId} AND is_deleted = 0")
    int countByNoteId(Long noteId);
}
