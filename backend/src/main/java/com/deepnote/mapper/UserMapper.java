package com.deepnote.mapper;

import com.deepnote.model.User;
import org.apache.ibatis.annotations.*;

@Mapper
public interface UserMapper {

    @Select("SELECT id, username, email, password, avatar, email_verified, created_at, updated_at FROM users WHERE email = #{email}")
    User findByEmail(String email);

    @Select("SELECT id, username, email, password, avatar, email_verified, created_at, updated_at FROM users WHERE id = #{id}")
    User findById(Long id);

    @Select("SELECT COUNT(*) FROM users WHERE email = #{email}")
    int countByEmail(String email);

    @Select("SELECT COUNT(*) FROM users WHERE username = #{username}")
    int countByUsername(String username);

    @Insert("INSERT INTO users (username, email, password, avatar, created_at, updated_at) VALUES (#{username}, #{email}, #{password}, #{avatar}, NOW(), NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(User user);

    @Update("UPDATE users SET username = #{username}, email = #{email}, avatar = #{avatar}, updated_at = NOW() WHERE id = #{id}")
    int update(User user);

    @Update("UPDATE users SET password = #{password}, updated_at = NOW() WHERE id = #{id}")
    int updatePassword(@Param("id") Long id, @Param("password") String password);

    @Update("UPDATE users SET avatar = #{avatar}, updated_at = NOW() WHERE id = #{id}")
    int updateAvatar(@Param("id") Long id, @Param("avatar") String avatar);

    @Update("UPDATE users SET email_verified = 1, updated_at = NOW() WHERE id = #{id}")
    int markEmailVerified(@Param("id") Long id);
}
