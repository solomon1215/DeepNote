package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.EmailVerificationTokenMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.EmailVerificationToken;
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
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class EmailVerificationServiceTest {

    @Mock
    private UserMapper userMapper;

    @Mock
    private EmailVerificationTokenMapper tokenMapper;

    @Mock
    private MailSender mailSender;

    private EmailVerificationService emailVerificationService;

    private User testUser;

    @BeforeEach
    void setUp() {
        emailVerificationService = new EmailVerificationService(userMapper, tokenMapper, mailSender);
        ReflectionTestUtils.setField(emailVerificationService, "frontendUrl", "http://localhost:3000");
        ReflectionTestUtils.setField(emailVerificationService, "ttlHours", 24);

        testUser = User.builder().id(1L).username("testuser").email("test@example.com").emailVerified(false).build();
    }

    @Test
    void sendVerification_shouldInvalidateOldTokensInsertNewAndSendEmail() {
        when(tokenMapper.countRecentByUserId(1L, 60)).thenReturn(0);

        emailVerificationService.sendVerification(testUser);

        // 旧令牌先作废，再插入新令牌
        verify(tokenMapper).invalidateByUserId(1L);
        ArgumentCaptor<EmailVerificationToken> captor = ArgumentCaptor.forClass(EmailVerificationToken.class);
        verify(tokenMapper).insert(captor.capture());
        EmailVerificationToken saved = captor.getValue();
        assertEquals(1L, saved.getUserId());
        assertEquals(64, saved.getTokenHash().length());
        assertTrue(saved.getExpiresAt().isAfter(LocalDateTime.now().plusHours(23)));

        // 邮件正文里包含完整激活链接
        ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
        verify(mailSender).sendHtml(eq("test@example.com"), contains("验证"), htmlCaptor.capture());
        assertTrue(htmlCaptor.getValue().contains("http://localhost:3000/verify-email?token="));
    }

    @Test
    void sendVerification_shouldSkipAlreadyVerifiedUser() {
        User verified = User.builder().id(1L).username("testuser").email("test@example.com").emailVerified(true).build();

        emailVerificationService.sendVerification(verified);

        verify(tokenMapper, never()).insert(any());
        verify(mailSender, never()).sendHtml(anyString(), anyString(), anyString());
    }

    @Test
    void sendVerification_shouldRejectWhenTooManyRequests() {
        when(tokenMapper.countRecentByUserId(1L, 60)).thenReturn(3);

        AppException ex = assertThrows(AppException.class,
                () -> emailVerificationService.sendVerification(testUser));
        assertTrue(ex.getMessage().contains("频繁"));
        verify(mailSender, never()).sendHtml(anyString(), anyString(), anyString());
    }

    @Test
    void verifyEmail_shouldMarkTokenUsedAndUserVerified() {
        EmailVerificationToken record = EmailVerificationToken.builder()
                .id(10L).userId(1L).tokenHash("a".repeat(64))
                .expiresAt(LocalDateTime.now().plusHours(1)).build();
        when(tokenMapper.findValidByTokenHash(anyString())).thenReturn(record);
        when(tokenMapper.markUsed(10L)).thenReturn(1);
        when(userMapper.markEmailVerified(1L)).thenReturn(1);

        Long userId = emailVerificationService.verifyEmail("plain-token");

        assertEquals(1L, userId);
        verify(tokenMapper).markUsed(10L);
        verify(userMapper).markEmailVerified(1L);
    }

    @Test
    void verifyEmail_shouldRejectInvalidToken() {
        when(tokenMapper.findValidByTokenHash(anyString())).thenReturn(null);

        AppException ex = assertThrows(AppException.class,
                () -> emailVerificationService.verifyEmail("bad-token"));
        assertTrue(ex.getMessage().contains("无效"));
        verify(userMapper, never()).markEmailVerified(anyLong());
    }

    @Test
    void verifyEmail_shouldRejectBlankToken() {
        AppException ex = assertThrows(AppException.class, () -> emailVerificationService.verifyEmail(" "));
        assertTrue(ex.getMessage().contains("无效"));
    }

    @Test
    void resendIfUnverified_shouldSendWithinRateLimitAndStaySilentWhenLimited() {
        when(tokenMapper.countRecentByUserId(1L, 60)).thenReturn(0);
        assertTrue(emailVerificationService.resendIfUnverified(testUser));
        verify(mailSender).sendHtml(anyString(), anyString(), anyString());

        // 超限后静默返回 false，不抛异常（登录拦截场景不能因限流报错）
        when(tokenMapper.countRecentByUserId(1L, 60)).thenReturn(3);
        assertFalse(emailVerificationService.resendIfUnverified(testUser));
    }

    @Test
    void resendIfUnverified_shouldReturnFalseForVerifiedUser() {
        User verified = User.builder().id(1L).username("testuser").email("test@example.com").emailVerified(true).build();

        assertFalse(emailVerificationService.resendIfUnverified(verified));
        verify(mailSender, never()).sendHtml(anyString(), anyString(), anyString());
    }
}
