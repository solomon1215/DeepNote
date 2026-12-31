package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.EmailVerificationTokenMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.EmailVerificationToken;
import com.deepnote.model.User;
import com.deepnote.service.mail.MailSender;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.HexFormat;

/**
 * 注册邮箱验证流程：
 * 1. sendVerification：为未验证用户生成一次性激活令牌（明文只进邮件链接，库中仅存 SHA-256 哈希），
 *    旧令牌作废，按用户限流防止邮件轰炸；
 * 2. verifyEmail：校验令牌有效（未使用、未过期）后标记邮箱已验证并作废令牌；
 * 3. resendIfUnverified：登录被拦截时自动补发（限流内静默，超限不发）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmailVerificationService {

    private static final int TOKEN_BYTES = 32;
    private static final int MAX_SENDS_PER_WINDOW = 3;
    private static final int RATE_WINDOW_MINUTES = 60;

    private final UserMapper userMapper;
    private final EmailVerificationTokenMapper tokenMapper;
    private final MailSender mailSender;
    private final SecureRandom secureRandom = new SecureRandom();

    @Value("${app.mail.frontend-url}")
    private String frontendUrl;

    @Value("${app.mail.verification-token-ttl-hours:24}")
    private int ttlHours;

    /** 为未验证用户发送激活邮件；限流超限抛 429（仅注册后首发场景直接调用） */
    public void sendVerification(User user) {
        if (Boolean.TRUE.equals(user.getEmailVerified())) {
            return;
        }
        if (tokenMapper.countRecentByUserId(user.getId(), RATE_WINDOW_MINUTES) >= MAX_SENDS_PER_WINDOW) {
            throw AppException.tooManyRequests("验证邮件发送过于频繁，请1小时后再试");
        }

        tokenMapper.invalidateByUserId(user.getId());

        String plainToken = generateToken();
        EmailVerificationToken record = EmailVerificationToken.builder()
                .userId(user.getId())
                .tokenHash(sha256Hex(plainToken))
                .expiresAt(LocalDateTime.now().plusHours(ttlHours))
                .build();
        tokenMapper.insert(record);

        mailSender.sendHtml(user.getEmail(), "DeepNote 邮箱验证", buildVerifyEmailHtml(user.getUsername(), plainToken));
        log.info("已向用户 {} 发送邮箱验证邮件", user.getId());
    }

    /**
     * 使用令牌完成邮箱验证：令牌无效/过期/已使用统一报错。
     * @return 被验证的用户 ID
     */
    public Long verifyEmail(String token) {
        if (token == null || token.isBlank()) {
            throw AppException.badRequest("验证链接无效或已过期，请重新登录触发发送");
        }
        EmailVerificationToken record = tokenMapper.findValidByTokenHash(sha256Hex(token));
        if (record == null) {
            throw AppException.badRequest("验证链接无效或已过期，请重新登录触发发送");
        }
        tokenMapper.markUsed(record.getId());
        userMapper.markEmailVerified(record.getUserId());
        log.info("用户 {} 已完成邮箱验证", record.getUserId());
        return record.getUserId();
    }

    /**
     * 未验证用户登录被拦截时自动补发验证邮件（限流内发送，超限静默跳过）。
     * @return 是否实际发送了邮件
     */
    public boolean resendIfUnverified(User user) {
        if (Boolean.TRUE.equals(user.getEmailVerified())) {
            return false;
        }
        try {
            sendVerification(user);
            return true;
        } catch (AppException e) {
            log.debug("用户 {} 补发验证邮件被限流，跳过", user.getId());
            return false;
        }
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

    private String buildVerifyEmailHtml(String username, String plainToken) {
        String link = frontendUrl + "/verify-email?token=" + plainToken;
        return """
                <div style="max-width:520px;margin:0 auto;font-family:'Segoe UI',Arial,sans-serif;color:#333;">
                  <h2 style="color:#1E3A5F;">DeepNote 邮箱验证</h2>
                  <p>你好，%s：</p>
                  <p>感谢注册 DeepNote！点击下面的链接完成邮箱验证（%d 小时内有效）：</p>
                  <p style="margin:24px 0;">
                    <a href="%s" style="display:inline-block;background:#1E3A5F;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;">验证邮箱</a>
                  </p>
                  <p style="font-size:13px;color:#888;">如果按钮无法点击，请复制以下链接到浏览器打开：<br/>%s</p>
                  <p style="font-size:13px;color:#888;">如果你没有注册过 DeepNote，请忽略本邮件。</p>
                </div>
                """.formatted(username, ttlHours, link, link);
    }
}
