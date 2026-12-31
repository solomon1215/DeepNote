package com.deepnote.mapper;

import com.deepnote.model.EmailVerificationToken;
import org.apache.ibatis.annotations.*;

@Mapper
public interface EmailVerificationTokenMapper {

    @Insert("INSERT INTO email_verification_tokens (user_id, token_hash, expires_at, created_at) " +
            "VALUES (#{userId}, #{tokenHash}, #{expiresAt}, NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(EmailVerificationToken token);

    /** 按令牌哈希取未使用且未过期的记录：走 uk_evt_token 唯一索引点查 */
    @Select("SELECT id, user_id, token_hash, expires_at, used_at, created_at FROM email_verification_tokens " +
            "WHERE token_hash = #{tokenHash} AND used_at IS NULL AND expires_at > NOW()")
    EmailVerificationToken findValidByTokenHash(String tokenHash);

    @Update("UPDATE email_verification_tokens SET used_at = NOW() WHERE id = #{id} AND used_at IS NULL")
    int markUsed(Long id);

    /** 该用户此前的未使用令牌全部作废（每次发送只保留最新一个） */
    @Update("UPDATE email_verification_tokens SET used_at = NOW() WHERE user_id = #{userId} AND used_at IS NULL")
    int invalidateByUserId(Long userId);

    /** 统计该用户近 N 分钟内发送次数，用于限流 */
    @Select("SELECT COUNT(*) FROM email_verification_tokens WHERE user_id = #{userId} AND created_at > NOW() - INTERVAL #{minutes} MINUTE")
    int countRecentByUserId(@Param("userId") Long userId, @Param("minutes") int minutes);

    @Delete("DELETE FROM email_verification_tokens WHERE expires_at < NOW() - INTERVAL 7 DAY")
    int deleteExpired();
}
