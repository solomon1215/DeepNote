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

    @Insert("INSERT INTO tags (name, color, user_id) VALUES (#{name}, #{color}, #{userId})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Tag tag);

    @Select("""
        SELECT t.id, t.name, t.color, t.user_id
        FROM tags t
        INNER JOIN note_tags nt ON t.id = nt.tag_id
        WHERE nt.note_id = #{noteId}
    """)
    List<Tag> findByNoteId(Long noteId);
}
