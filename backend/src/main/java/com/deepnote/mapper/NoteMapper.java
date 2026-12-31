package com.deepnote.mapper;

import com.deepnote.model.Note;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface NoteMapper {

    // 可见性条件拆为互斥两段：第1段只查本人 author_id 命中索引；第2段用 n.author_id != userId 排除重叠，
    // 因此两段不会重复，可用 UNION ALL 免去临时表去重；外层只对当页少量 ID 回表查详情。
    @Select("""
        SELECT (
            SELECT COUNT(*)
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 0 AND n1.is_deleted = 0
        ) + (
            SELECT COUNT(*)
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 0 AND n2.is_deleted = 0
        )
    """)
    long countByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.created_at, n.updated_at
        FROM (
            SELECT n1.id, n1.updated_at
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 0 AND n1.is_deleted = 0
            UNION ALL
            SELECT n2.id, n2.updated_at
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 0 AND n2.is_deleted = 0
        ) t
        INNER JOIN notes n ON n.id = t.id
        LEFT JOIN users u ON n.author_id = u.id
        ORDER BY n.is_pinned DESC, t.updated_at DESC, t.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> findByUserIdPage(@Param("userId") Long userId, @Param("offset") int offset, @Param("limit") int limit);

    /** 全部笔记 tab：按创建时间倒序，与最近编辑（updated_at）区分 */
    @Select("""
        SELECT n.id, n.title, n.note_type, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.created_at, n.updated_at
        FROM (
            SELECT n1.id, n1.created_at
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 0 AND n1.is_deleted = 0
            UNION ALL
            SELECT n2.id, n2.created_at
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 0 AND n2.is_deleted = 0
        ) t
        INNER JOIN notes n ON n.id = t.id
        LEFT JOIN users u ON n.author_id = u.id
        ORDER BY n.is_pinned DESC, t.created_at DESC, t.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> findByUserIdPageByCreated(@Param("userId") Long userId, @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
        SELECT (
            SELECT COUNT(*)
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_favorite = 1 AND n1.is_archived = 0 AND n1.is_deleted = 0
        ) + (
            SELECT COUNT(*)
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_favorite = 1 AND n2.is_archived = 0 AND n2.is_deleted = 0
        )
    """)
    long countFavoritesByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.created_at, n.updated_at
        FROM (
            SELECT n1.id, n1.updated_at
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_favorite = 1 AND n1.is_archived = 0 AND n1.is_deleted = 0
            UNION ALL
            SELECT n2.id, n2.updated_at
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_favorite = 1 AND n2.is_archived = 0 AND n2.is_deleted = 0
        ) t
        INNER JOIN notes n ON n.id = t.id
        LEFT JOIN users u ON n.author_id = u.id
        ORDER BY n.is_pinned DESC, t.updated_at DESC, t.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> findFavoritesByUserIdPage(@Param("userId") Long userId, @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
        SELECT COUNT(*)
        FROM note_collaborators nc
        INNER JOIN notes n ON n.id = nc.note_id
        WHERE nc.user_id = #{userId}
          AND n.author_id != #{userId}
          AND n.is_archived = 0 AND n.is_deleted = 0
    """)
    long countCollaboratedByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.created_at, n.updated_at
        FROM note_collaborators nc
        INNER JOIN notes n ON n.id = nc.note_id
        LEFT JOIN users u ON n.author_id = u.id
        WHERE nc.user_id = #{userId}
          AND n.author_id != #{userId}
          AND n.is_archived = 0 AND n.is_deleted = 0
        ORDER BY n.is_pinned DESC, n.updated_at DESC, n.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> findCollaboratedByUserIdPage(@Param("userId") Long userId, @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
        SELECT (
            SELECT COUNT(*)
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 1 AND n1.is_deleted = 0
        ) + (
            SELECT COUNT(*)
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 1 AND n2.is_deleted = 0
        )
    """)
    long countArchivedByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.created_at, n.updated_at
        FROM (
            SELECT n1.id, n1.updated_at
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 1 AND n1.is_deleted = 0
            UNION ALL
            SELECT n2.id, n2.updated_at
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 1 AND n2.is_deleted = 0
        ) t
        INNER JOIN notes n ON n.id = t.id
        LEFT JOIN users u ON n.author_id = u.id
        ORDER BY t.updated_at DESC, t.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> findArchivedByUserIdPage(@Param("userId") Long userId, @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
        SELECT (
            SELECT COUNT(*)
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_deleted = 1
        ) + (
            SELECT COUNT(*)
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_deleted = 1
        )
    """)
    long countDeletedByUserId(Long userId);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.deleted_at, n.created_at, n.updated_at
        FROM (
            SELECT n1.id, n1.deleted_at
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_deleted = 1
            UNION ALL
            SELECT n2.id, n2.deleted_at
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_deleted = 1
        ) t
        INNER JOIN notes n ON n.id = t.id
        LEFT JOIN users u ON n.author_id = u.id
        ORDER BY t.deleted_at DESC, t.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> findDeletedByUserIdPage(@Param("userId") Long userId, @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.content, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.share_token, n.share_enabled, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE n.id = #{id}
    """)
    Note findById(Long id);

    @Insert("INSERT INTO notes (title, note_type, content, content_text, author_id, folder_id, created_at, updated_at) VALUES (#{title}, #{noteType}, #{content}, #{contentText}, #{authorId}, #{folderId}, NOW(), NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Note note);

    @Update("UPDATE notes SET title = #{title}, note_type = #{noteType}, content = #{content}, content_text = #{contentText}, updated_at = NOW() WHERE id = #{id}")
    int update(Note note);

    @Update("UPDATE notes SET is_favorite = NOT is_favorite, updated_at = NOW() WHERE id = #{id}")
    int toggleFavorite(Long id);

    /** 置顶切换不改 updated_at（显式赋旧值抑制 ON UPDATE 自动刷新），避免打乱最近编辑排序 */
    @Update("UPDATE notes SET is_pinned = NOT is_pinned, updated_at = updated_at WHERE id = #{id}")
    int togglePinned(Long id);

    /** 开启分享时写入新令牌；关闭时清空令牌（重新开启会生成新链接，旧链接立即失效） */
    @Update("UPDATE notes SET share_token = #{token}, share_enabled = #{enabled} WHERE id = #{id}")
    int updateShareState(@Param("id") Long id, @Param("token") String token, @Param("enabled") boolean enabled);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.content, u.username AS author_name, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE n.share_token = #{token}
          AND n.share_enabled = 1
          AND n.is_deleted = 0 AND n.is_archived = 0
    """)
    Note findShareableByToken(String token);

    @Update("UPDATE notes SET is_archived = NOT is_archived, updated_at = NOW() WHERE id = #{id}")
    int toggleArchive(Long id);

    @Update("UPDATE notes SET is_deleted = 1, deleted_at = NOW(), updated_at = NOW() WHERE id = #{id}")
    int softDeleteById(Long id);

    @Update("UPDATE notes SET is_deleted = 0, deleted_at = NULL, updated_at = NOW() WHERE id = #{id}")
    int restoreNote(Long id);

    @Delete("DELETE FROM notes WHERE id = #{id}")
    int permanentDeleteById(Long id);

    /** 回收站过期查询：软删除且超过保留期的笔记 id（userId 为空时清理全部用户），按删除时间升序分批处理 */
    @Select("<script>" +
            "SELECT id FROM notes WHERE is_deleted = 1 AND deleted_at &lt; #{cutoff}" +
            " <if test='userId != null'> AND author_id = #{userId}</if>" +
            " ORDER BY deleted_at ASC LIMIT 500" +
            "</script>")
    List<Long> findExpiredTrashedIds(@Param("cutoff") java.time.LocalDateTime cutoff, @Param("userId") Long userId);

    @Insert("INSERT INTO note_collaborators (note_id, user_id, permission) VALUES (#{noteId}, #{userId}, #{permission})")
    int insertCollaborator(@Param("noteId") Long noteId, @Param("userId") Long userId, @Param("permission") String permission);

    @Update("UPDATE note_collaborators SET permission = #{permission} WHERE note_id = #{noteId} AND user_id = #{userId}")
    int updateCollaboratorPermission(@Param("noteId") Long noteId, @Param("userId") Long userId, @Param("permission") String permission);

    @Select("SELECT permission FROM note_collaborators WHERE note_id = #{noteId} AND user_id = #{userId}")
    String findCollaboratorPermission(@Param("noteId") Long noteId, @Param("userId") Long userId);

    @Delete("DELETE FROM note_collaborators WHERE note_id = #{noteId} AND user_id = #{userId}")
    int removeCollaborator(@Param("noteId") Long noteId, @Param("userId") Long userId);

    @Select("SELECT COUNT(*) FROM note_collaborators WHERE note_id = #{noteId} AND user_id = #{userId}")
    int isCollaborator(@Param("noteId") Long noteId, @Param("userId") Long userId);

    @Select("""
        SELECT u.id, u.username, u.email, u.avatar, nc.permission
        FROM users u
        JOIN note_collaborators nc ON u.id = nc.user_id
        WHERE nc.note_id = #{noteId}
    """)
    List<com.deepnote.model.User> findCollaboratorsByNoteId(Long noteId);

    @Insert("INSERT INTO note_tags (note_id, tag_id) VALUES (#{noteId}, #{tagId})")
    int insertNoteTag(@Param("noteId") Long noteId, @Param("tagId") Long tagId);

    /** 批量关联标签；主键冲突时忽略，保证重复提交幂等 */
    @Insert("<script>" +
            "INSERT INTO note_tags (note_id, tag_id) VALUES " +
            "<foreach collection='tagIds' item='tagId' separator=','>(#{noteId}, #{tagId})</foreach>" +
            " ON DUPLICATE KEY UPDATE note_id = VALUES(note_id)" +
            "</script>")
    int insertNoteTags(@Param("noteId") Long noteId, @Param("tagIds") List<Long> tagIds);

    @Select("SELECT tag_id FROM note_tags WHERE note_id = #{noteId}")
    List<Long> findTagIdsByNoteId(Long noteId);

    @Delete("DELETE FROM note_tags WHERE note_id = #{noteId}")
    int deleteNoteTags(Long noteId);

    /** 差量移除标签关联，避免每次保存全删全插 */
    @Delete("<script>" +
            "DELETE FROM note_tags WHERE note_id = #{noteId} AND tag_id IN " +
            "<foreach collection='tagIds' item='tagId' open='(' separator=',' close=')'>" +
            "#{tagId}</foreach>" +
            "</script>")
    int deleteNoteTagsByIds(@Param("noteId") Long noteId, @Param("tagIds") List<Long> tagIds);

    // 可见性拆为互斥两段：本人笔记走 idx_author_list，协作笔记走 note_collaborators.user_id，
    // 用 UNION ALL 免去 OR + IN 子查询的 DEPENDENT SUBQUERY，且单字兜底不再扫全库正文。
    @Select("""
        SELECT (
            SELECT COUNT(*)
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 0 AND n1.is_deleted = 0
              AND MATCH(n1.title, n1.content_text) AGAINST (#{matchQuery} IN BOOLEAN MODE)
        ) + (
            SELECT COUNT(*)
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 0 AND n2.is_deleted = 0
              AND MATCH(n2.title, n2.content_text) AGAINST (#{matchQuery} IN BOOLEAN MODE)
        )
    """)
    long countFulltextByUserId(@Param("userId") Long userId, @Param("matchQuery") String matchQuery);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.content_text, n.author_id, u.username AS author_name,
               n.is_favorite, n.is_archived, n.created_at, n.updated_at, t.relevance_score
        FROM (
            SELECT n1.id,
                   MATCH(n1.title, n1.content_text) AGAINST (#{matchQuery} IN BOOLEAN MODE) AS relevance_score
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 0 AND n1.is_deleted = 0
              AND MATCH(n1.title, n1.content_text) AGAINST (#{matchQuery} IN BOOLEAN MODE)
            UNION ALL
            SELECT n2.id,
                   MATCH(n2.title, n2.content_text) AGAINST (#{matchQuery} IN BOOLEAN MODE) AS relevance_score
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 0 AND n2.is_deleted = 0
              AND MATCH(n2.title, n2.content_text) AGAINST (#{matchQuery} IN BOOLEAN MODE)
        ) t
        INNER JOIN notes n ON n.id = t.id
        LEFT JOIN users u ON n.author_id = u.id
        ORDER BY t.relevance_score DESC, n.updated_at DESC, n.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> searchByFulltextPage(@Param("userId") Long userId, @Param("matchQuery") String matchQuery,
                                    @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
        SELECT (
            SELECT COUNT(*)
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 0 AND n1.is_deleted = 0
              AND (LOCATE(#{keyword}, n1.title) > 0 OR LOCATE(#{keyword}, n1.content_text) > 0)
        ) + (
            SELECT COUNT(*)
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 0 AND n2.is_deleted = 0
              AND (LOCATE(#{keyword}, n2.title) > 0 OR LOCATE(#{keyword}, n2.content_text) > 0)
        )
    """)
    long countKeywordByUserId(@Param("userId") Long userId, @Param("keyword") String keyword);

    @Select("""
        SELECT n.id, n.title, n.note_type, n.content_text, n.author_id, u.username AS author_name,
               n.is_favorite, n.is_archived, n.created_at, n.updated_at
        FROM (
            SELECT n1.id, n1.updated_at, (LOCATE(#{keyword}, n1.title) > 0) AS title_hit
            FROM notes n1
            WHERE n1.author_id = #{userId}
              AND n1.is_archived = 0 AND n1.is_deleted = 0
              AND (LOCATE(#{keyword}, n1.title) > 0 OR LOCATE(#{keyword}, n1.content_text) > 0)
            UNION ALL
            SELECT n2.id, n2.updated_at, (LOCATE(#{keyword}, n2.title) > 0) AS title_hit
            FROM note_collaborators nc
            INNER JOIN notes n2 ON n2.id = nc.note_id
            WHERE nc.user_id = #{userId}
              AND n2.author_id != #{userId}
              AND n2.is_archived = 0 AND n2.is_deleted = 0
              AND (LOCATE(#{keyword}, n2.title) > 0 OR LOCATE(#{keyword}, n2.content_text) > 0)
        ) t
        INNER JOIN notes n ON n.id = t.id
        LEFT JOIN users u ON n.author_id = u.id
        ORDER BY t.title_hit DESC, n.updated_at DESC, n.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> searchByKeywordPage(@Param("userId") Long userId, @Param("keyword") String keyword,
                                   @Param("offset") int offset, @Param("limit") int limit);

    @Select("<script>" +
            "SELECT note_id, permission FROM note_collaborators WHERE user_id = #{userId} AND note_id IN " +
            "<foreach collection='noteIds' item='nid' open='(' separator=',' close=')'>#{nid}</foreach>" +
            "</script>")
    List<com.deepnote.model.NotePermissionRow> findCollaboratorPermissions(@Param("userId") Long userId, @Param("noteIds") List<Long> noteIds);

    @Select("SELECT @@global.ngram_token_size")
    Integer getNgramTokenSize();

    /** 文件夹视图：仅作者本人的笔记按文件夹过滤（协作者的笔记归在原作者文件夹，不参与本视图） */
    @Select("""
        SELECT n.id, n.title, n.note_type, n.author_id, u.username AS author_name, n.is_favorite, n.is_pinned, n.is_archived, n.folder_id, n.created_at, n.updated_at
        FROM notes n
        LEFT JOIN users u ON n.author_id = u.id
        WHERE n.author_id = #{userId}
          AND n.folder_id = #{folderId}
          AND n.is_archived = 0 AND n.is_deleted = 0
        ORDER BY n.is_pinned DESC, n.updated_at DESC, n.id DESC
        LIMIT #{limit} OFFSET #{offset}
    """)
    List<Note> findByFolderPage(@Param("userId") Long userId, @Param("folderId") Long folderId,
                                @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
        SELECT COUNT(*)
        FROM notes n
        WHERE n.author_id = #{userId}
          AND n.folder_id = #{folderId}
          AND n.is_archived = 0 AND n.is_deleted = 0
    """)
    long countByFolder(@Param("userId") Long userId, @Param("folderId") Long folderId);

    /** 移动笔记到文件夹：folderId 为 NULL 表示移回根目录 */
    @Update("UPDATE notes SET folder_id = #{folderId}, updated_at = NOW() WHERE id = #{id}")
    int updateFolder(@Param("id") Long id, @Param("folderId") Long folderId);
}
