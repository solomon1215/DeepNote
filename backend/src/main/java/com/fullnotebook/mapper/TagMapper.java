package com.fullnotebook.mapper;

import com.fullnotebook.model.Tag;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface TagMapper {

    @Select("SELECT id, name, color, user_id FROM tags WHERE name = #{name} AND user_id = #{userId}")
    Tag findByNameAndUserId(@Param("name") String name, @Param("userId") Long userId);

    @Select("SELECT id, name, color, user_id FROM tags WHERE id = #{id}")
    Tag findById(Long id);

    @Select("SELECT id, name, color, user_id FROM tags WHERE user_id = #{userId} ORDER BY name")
    List<Tag> findAllByUserId(Long userId);

    @Insert("INSERT INTO tags (name, color, user_id) VALUES (#{name}, #{color}, #{userId})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Tag tag);

    @Select("<script>" +
            "SELECT id, name, color, user_id FROM tags WHERE user_id = #{userId} AND name IN " +
            "<foreach collection='names' item='name' open='(' separator=',' close=')'>#{name}</foreach>" +
            "</script>")
    List<Tag> findByUserAndNames(@Param("userId") Long userId, @Param("names") List<String> names);

    /** 当前读：并发插入同名标签后回查 ID，避免 RR 快照读看不到其他事务刚提交的标签 */
    @Select("<script>" +
            "SELECT id, name, color, user_id FROM tags WHERE user_id = #{userId} AND name IN " +
            "<foreach collection='names' item='name' open='(' separator=',' close=')'>#{name}</foreach>" +
            " FOR UPDATE" +
            "</script>")
    List<Tag> findByUserAndNamesForUpdate(@Param("userId") Long userId, @Param("names") List<String> names);

    /** 批量创建标签；ON DUPLICATE KEY UPDATE 使并发创建同 (user_id, name) 时安全幂等 */
    @Insert("<script>" +
            "INSERT INTO tags (name, color, user_id) VALUES " +
            "<foreach collection='tags' item='tag' separator=','>(#{tag.name}, #{tag.color}, #{tag.userId})</foreach>" +
            " ON DUPLICATE KEY UPDATE name = VALUES(name)" +
            "</script>")
    int insertBatch(@Param("tags") List<Tag> tags);

    @Update("UPDATE tags SET name = #{name}, color = #{color} WHERE id = #{id} AND user_id = #{userId}")
    int update(Tag tag);

    @Delete("DELETE FROM tags WHERE id = #{id} AND user_id = #{userId}")
    int deleteById(@Param("id") Long id, @Param("userId") Long userId);

    @Select("""
        SELECT t.id, t.name, t.color, t.user_id
        FROM tags t
        INNER JOIN note_tags nt ON t.id = nt.tag_id
        WHERE nt.note_id = #{noteId}
    """)
    List<Tag> findByNoteId(Long noteId);

    @Select("<script>" +
            "SELECT nt.note_id, t.id, t.name, t.color " +
            "FROM note_tags nt INNER JOIN tags t ON t.id = nt.tag_id " +
            "WHERE nt.note_id IN " +
            "<foreach collection='noteIds' item='nid' open='(' separator=',' close=')'>#{nid}</foreach>" +
            " ORDER BY t.name" +
            "</script>")
    List<com.fullnotebook.model.NoteTagRow> findByNoteIds(@Param("noteIds") List<Long> noteIds);
}
