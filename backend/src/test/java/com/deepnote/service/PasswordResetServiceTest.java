package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.PasswordResetTokenMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.PasswordResetToken;
import com.deepnote.model.User;
import com.deepnote.service.mail.MailSender;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PasswordResetServiceTest {

    @Mock
    private UserMapper userMapper;

    @Mock
    private PasswordResetTokenMapper tokenMapper;

    @Mock
    private MailSender mailSender;

    @Mock
    private PasswordEncoder passwordEncoder;

    private PasswordResetService passwordResetService;

    private User testUser;

    @BeforeEach
    void setUp() {
        passwordResetService = new PasswordResetService(userMapper, tokenMapper, mailSender, passwordEncoder);
        ReflectionTestUtils.setField(passwordResetService, "frontendUrl", "http://localhost:3000");
        ReflectionTestUtils.setField(passwordResetService, "ttlMinutes", 30);

        testUser = User.builder().id(1L).username("testuser").email("test@example.com").build();
        when(userMapper.findByEmail("test@example.com")).thenReturn(testUser);
    }

    @Test
    void forgotPasswordShouldInvalidateOldTokensInsertNewAndSendEmail() {
        when(tokenMapper.countRecentByUserId(1L, 60)).thenReturn(0);

        passwordResetService.forgotPassword("test@example.com");

        // 旧令牌先作废，再插入新令牌
        verify(tokenMapper).invalidateByUserId(1L);
        ArgumentCaptor<PasswordResetToken> captor = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(tokenMapper).insert(captor.capture());
        PasswordResetToken saved = captor.getValue();
        assertEquals(1L, saved.getUserId());
        assertNotNull(saved.getTokenHash());
        assertEquals(64, saved.getTokenHash().length());
        assertTrue(saved.getExpiresAt().isAfter(LocalDateTime.now().plusMinutes(29)));

        // 邮件正文里包含完整重置链接
        ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailSender).sendHtml(eq("test@example.com"), contains("密码重置"), htmlCaptor.capture());
        assertTrue(htmlCaptor.getValue().contains("http://localhost:3000/reset-password?token="));
    }

    @Test
    void forgotPasswordShouldSilentlyIgnoreUnknownEmail() {
        when(userMapper.findByEmail("nobody@example.com")).thenReturn(null);

        assertDoesNotThrow(() -> passwordResetService.forgotPassword("nobody@example.com"));
        verify(mailSender, never()).sendHtml(anyString(), anyString(), anyString());
        verify(tokenMapper, never()).insert(any());
    }

    @Test
    void forgotPasswordShouldRejectWhenTooManyRequests() {
        when(tokenMapper.countRecentByUserId(1L, 60)).thenReturn(3);

        AppException ex = assertThrows(AppException.class,
                () -> passwordResetService.forgotPassword("test@example.com"));
        assertTrue(ex.getMessage().contains("频繁"));
        verify(mailSender, never()).sendHtml(anyString(), anyString(), anyString());
    }

    @Test
    void resetPasswordShouldEncodeAndPersistNewPasswordAndMarkUsed() {
        PasswordResetToken record = PasswordResetToken.builder()
                .id(10L).userId(1L).tokenHash("abc123").build();
        // 服务内部会先对明文令牌做 SHA-256 再查库，桩直接按任意哈希值命中
        when(tokenMapper.findValidByTokenHash(anyString())).thenReturn(record);
        when(passwordEncoder.encode("newPassword1")).thenReturn("{bcrypt}encoded");

        passwordResetService.resetPassword("plain-token", "newPassword1");

        verify(passwordEncoder).encode("newPassword1");
        verify(userMapper).updatePassword(1L, "{bcrypt}encoded");
        verify(tokenMapper).markUsed(10L);
    }

    @Test
    void resetPasswordShouldRejectInvalidToken() {
        when(tokenMapper.findValidByTokenHash(anyString())).thenReturn(null);

        AppException ex = assertThrows(AppException.class,
                () -> passwordResetService.resetPassword("bad-token", "newPassword1"));
        assertTrue(ex.getMessage().contains("无效"));
        verify(userMapper, never()).updatePassword(anyLong(), anyString());
        verify(tokenMapper, never()).markUsed(anyLong());
    }

    @Test
    void resetPasswordShouldRejectBlankToken() {
        AppException ex = assertThrows(AppException.class,
                () -> passwordResetService.resetPassword("  ", "newPassword1"));
        assertTrue(ex.getMessage().contains("无效"));
        verify(tokenMapper, never()).findValidByTokenHash(anyString());
    }

    @Test
    void forgotPasswordShouldLinkMailTokenHashToInsertRecord() {
        // 验证邮件里的明文令牌与库里的哈希一一对应（同一令牌的完整闭环）
        when(tokenMapper.countRecentByUserId(1L, 60)).thenReturn(0);

        passwordResetService.forgotPassword("test@example.com");

        ArgumentCaptor<PasswordResetToken> tokenCaptor = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(tokenMapper).insert(tokenCaptor.capture());
        ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailSender).sendHtml(anyString(), anyString(), htmlCaptor.capture());

        Matcher m = Pattern.compile("token=([0-9a-f]{64})").matcher(htmlCaptor.getValue());
        assertTrue(m.find(), "邮件正文应包含 64 位十六进制令牌");
        String plainToken = m.group(1);
        String expectedHash = sha256Hex(plainToken);
        assertEquals(expectedHash, tokenCaptor.getValue().getTokenHash());
    }

    private String sha256Hex(String value) {
        try {
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            return java.util.HexFormat.of().formatHex(digest.digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
