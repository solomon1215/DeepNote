package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.PasswordResetTokenMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.PasswordResetToken;
import com.deepnote.model.User;
import com.deepnote.service.mail.MailSender;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.HexFormat;

/**
 * 密码重置流程：
 * 1. forgotPassword：按邮箱生成一次性令牌（明文只进邮件链接，库中仅存 SHA-256 哈希），旧令牌作废；
 *    邮箱不存在时静默返回，避免暴露注册信息。
 * 2. resetPassword：校验令牌有效（未使用、未过期）后更新密码并立刻作废令牌。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PasswordResetService {

    private static final int TOKEN_BYTES = 32;
    private static final int MAX_REQUESTS_PER_WINDOW = 3;
    private static final int RATE_WINDOW_MINUTES = 60;

    private final UserMapper userMapper;
    private final PasswordResetTokenMapper tokenMapper;
    private final MailSender mailSender;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom secureRandom = new SecureRandom();

    @Value("${app.mail.frontend-url}")
    private String frontendUrl;

    @Value("${app.mail.reset-token-ttl-minutes:30}")
    private int ttlMinutes;

    /** 发起密码重置：无论邮箱是否存在都返回成功语义，防止账号枚举 */
    public void forgotPassword(String email) {
        User user = userMapper.findByEmail(email);
        if (user == null) {
            log.debug("密码重置请求的邮箱未注册：{}", email);
            return;
        }
        if (tokenMapper.countRecentByUserId(user.getId(), RATE_WINDOW_MINUTES) >= MAX_REQUESTS_PER_WINDOW) {
            throw AppException.tooManyRequests("重置请求过于频繁，请1小时后再试");
        }

        tokenMapper.invalidateByUserId(user.getId());

        String plainToken = generateToken();
        PasswordResetToken record = PasswordResetToken.builder()
                .userId(user.getId())
                .tokenHash(sha256Hex(plainToken))
                .expiresAt(LocalDateTime.now().plusMinutes(ttlMinutes))
                .build();
        tokenMapper.insert(record);

        mailSender.sendHtml(user.getEmail(), "DeepNote 密码重置", buildResetEmailHtml(user.getUsername(), plainToken));
        log.info("已向用户 {} 发送密码重置邮件", user.getId());
    }

    /** 使用令牌重置密码；令牌无效/过期/已使用统一报错，避免泄露细节 */
    public void resetPassword(String token, String newPassword) {
        if (token == null || token.isBlank()) {
            throw AppException.badRequest("重置链接无效或已过期，请重新申请");
        }
        PasswordResetToken record = tokenMapper.findValidByTokenHash(sha256Hex(token));
        if (record == null) {
            throw AppException.badRequest("重置链接无效或已过期，请重新申请");
        }
        String encoded = passwordEncoder.encode(newPassword);
        int updated = userMapper.updatePassword(record.getUserId(), encoded);
        tokenMapper.markUsed(record.getId());
        if (updated == 0) {
            log.warn("密码重置时未找到用户 {}", record.getUserId());
        }
        log.info("用户 {} 已通过重置链接更新密码", record.getUserId());
    }

    private String generateToken() {
        byte[] bytes = new byte[TOKEN_BYTES];
        secureRandom.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    private String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 不可用", e);
        }
    }

    private String buildResetEmailHtml(String username, String plainToken) {
        String link = frontendUrl + "/reset-password?token=" + plainToken;
        return """
                <div style="max-width:520px;margin:0 auto;font-family:'Segoe UI',Arial,sans-serif;color:#333;">
                  <h2 style="color:#1E3A5F;">DeepNote 密码重置</h2>
                  <p>你好，%s：</p>
                  <p>我们收到了你的密码重置请求。点击下面的链接设置新密码（%d 分钟内有效）：</p>
                  <p style="margin:24px 0;">
                    <a href="%s" style="display:inline-block;background:#1E3A5F;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;">重置密码</a>
                  </p>
                  <p style="font-size:13px;color:#888;">如果按钮无法点击，请复制以下链接到浏览器打开：<br/>%s</p>
                  <p style="font-size:13px;color:#888;">如果你没有申请重置密码，请忽略本邮件，你的密码不会改变。</p>
                </div>
                """.formatted(username, ttlMinutes, link, link);
    }
}
