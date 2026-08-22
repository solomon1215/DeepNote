package com.fullnotebook.mapper;

import com.fullnotebook.model.User;
import org.apache.ibatis.annotations.*;

@Mapper
public interface UserMapper {

    @Select("SELECT id, username, email, password, avatar, created_at, updated_at FROM users WHERE email = #{email}")
    User findByEmail(String email);

    @Select("SELECT id, username, email, password, avatar, created_at, updated_at FROM users WHERE id = #{id}")
    User findById(Long id);

    @Select("SELECT COUNT(*) FROM users WHERE email = #{email}")
    int countByEmail(String email);

    @Select("SELECT COUNT(*) FROM users WHERE username = #{username}")
    int countByUsername(String username);

    @Insert("INSERT INTO users (username, email, password, avatar, created_at, updated_at) VALUES (#{username}, #{email}, #{password}, #{avatar}, NOW(), NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(User user);
}
