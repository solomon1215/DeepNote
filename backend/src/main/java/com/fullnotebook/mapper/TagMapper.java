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
