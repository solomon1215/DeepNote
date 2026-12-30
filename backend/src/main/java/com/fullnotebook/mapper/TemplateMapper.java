package com.fullnotebook.mapper;

import com.fullnotebook.model.Template;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface TemplateMapper {

    @Select("SELECT t.*, u.username as author_name FROM templates t LEFT JOIN users u ON t.author_id = u.id ORDER BY t.is_system DESC, t.created_at DESC")
    List<Template> findAll();

    @Select("SELECT t.*, u.username as author_name FROM templates t LEFT JOIN users u ON t.author_id = u.id WHERE t.id = #{id}")
    Template findById(Long id);

    // 互斥两段 UNION ALL：系统模板与用户自建模板不重叠，避免 OR 导致全表扫描
    @Select("""
        SELECT t.*, u.username AS author_name FROM templates t
        LEFT JOIN users u ON t.author_id = u.id
        WHERE t.is_system = 1
        UNION ALL
        SELECT t.*, u.username AS author_name FROM templates t
        LEFT JOIN users u ON t.author_id = u.id
        WHERE t.is_system = 0 AND t.author_id = #{authorId}
        ORDER BY is_system DESC, created_at DESC
    """)
    List<Template> findByUserId(Long authorId);

    @Select("SELECT DISTINCT category FROM templates ORDER BY category")
    List<String> findCategories();

    @Insert("INSERT INTO templates (name, description, content, category, icon, is_system, author_id) VALUES (#{name}, #{description}, #{content}, #{category}, #{icon}, #{isSystem}, #{authorId})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Template template);

    @Delete("DELETE FROM templates WHERE id = #{id} AND is_system = 0 AND author_id = #{authorId}")
    int deleteById(@Param("id") Long id, @Param("authorId") Long authorId);

    @Update("UPDATE templates SET name = #{name}, description = #{description}, content = #{content}, category = #{category}, icon = #{icon}, updated_at = NOW() WHERE id = #{id} AND is_system = 0 AND author_id = #{authorId}")
    int update(Template template);
}
