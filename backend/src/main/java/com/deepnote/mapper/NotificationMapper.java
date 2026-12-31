package com.deepnote.mapper;

import com.deepnote.model.Notification;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface NotificationMapper {

    @Select("""
            SELECT n.id, n.user_id, n.actor_id, n.type, n.note_id, n.content, n.is_read, n.created_at,
                   u.username AS actor_name,
                   nt.title AS note_title
            FROM notifications n
            INNER JOIN users u ON n.actor_id = u.id
            LEFT JOIN notes nt ON n.note_id = nt.id
            WHERE n.user_id = #{userId}
            ORDER BY n.created_at DESC, n.id DESC
            LIMIT #{size} OFFSET #{offset}
            """)
    List<Notification> findByUserId(Long userId, int size, int offset);

    @Select("SELECT COUNT(*) FROM notifications WHERE user_id = #{userId} AND is_read = 0")
    long countUnread(Long userId);

    @Select("SELECT COUNT(*) FROM notifications WHERE user_id = #{userId}")
    long countByUserId(Long userId);

    @Insert("""
            INSERT INTO notifications (user_id, actor_id, type, note_id, content, created_at)
            VALUES (#{userId}, #{actorId}, #{type}, #{noteId}, #{content}, NOW())
            """)
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Notification notification);

    @Update("UPDATE notifications SET is_read = 1 WHERE id = #{id} AND user_id = #{userId}")
    int markRead(Long id, Long userId);

    @Update("UPDATE notifications SET is_read = 1 WHERE user_id = #{userId} AND is_read = 0")
    int markAllRead(Long userId);
}
