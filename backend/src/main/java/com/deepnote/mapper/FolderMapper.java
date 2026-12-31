package com.deepnote.mapper;

import com.deepnote.model.Folder;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface FolderMapper {

    @Select("SELECT id, user_id, name, parent_id, created_at, updated_at FROM folders WHERE user_id = #{userId} ORDER BY name")
    List<Folder> findByUserId(Long userId);

    @Select("SELECT id, user_id, name, parent_id, created_at, updated_at FROM folders WHERE id = #{id}")
    Folder findById(Long id);

    @Insert("INSERT INTO folders (user_id, name, parent_id, created_at, updated_at) VALUES (#{userId}, #{name}, #{parentId}, NOW(), NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Folder folder);

    @Update("UPDATE folders SET name = #{name} WHERE id = #{id}")
    int updateName(@Param("id") Long id, @Param("name") String name);

    /** 移动文件夹到新的父级；parentId 为 NULL 表示移到根级 */
    @Update("UPDATE folders SET parent_id = #{parentId} WHERE id = #{id}")
    int updateParent(@Param("id") Long id, @Param("parentId") Long parentId);

    /** 子文件夹与笔记的处理交给外键级联（folders.parent_id ON DELETE CASCADE、notes.folder_id ON DELETE SET NULL） */
    @Delete("DELETE FROM folders WHERE id = #{id}")
    int deleteById(Long id);

    @Select("SELECT COUNT(*) FROM folders WHERE user_id = #{userId}")
    int countByUserId(Long userId);
}
