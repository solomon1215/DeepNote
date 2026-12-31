package com.deepnote.service;

import com.deepnote.dto.AuthDTO;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.User;
import com.deepnote.security.JwtProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserMapper userMapper;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtProvider jwtProvider;

    @Mock
    private EmailVerificationService emailVerificationService;

    @InjectMocks
    private AuthService authService;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(1L)
                .username("testuser")
                .email("test@example.com")
                .password("hashedpassword")
                .emailVerified(true)
                .build();
    }

    @Test
    void login_validCredentials_returnsToken() {
        AuthDTO.LoginRequest request = new AuthDTO.LoginRequest();
        request.setEmail("test@example.com");
        request.setPassword("password123");

        when(userMapper.findByEmail("test@example.com")).thenReturn(testUser);
        when(passwordEncoder.matches("password123", "hashedpassword")).thenReturn(true);
        when(jwtProvider.generateToken(1L, "test@example.com")).thenReturn("jwt-token");

        AuthDTO.AuthResponse response = authService.login(request);

        assertNotNull(response);
        assertEquals("jwt-token", response.getToken());
        assertEquals("testuser", response.getUser().getUsername());
    }

    @Test
    void login_wrongPassword_throwsException() {
        AuthDTO.LoginRequest request = new AuthDTO.LoginRequest();
        request.setEmail("test@example.com");
        request.setPassword("wrongpassword");

        when(userMapper.findByEmail("test@example.com")).thenReturn(testUser);
        when(passwordEncoder.matches("wrongpassword", "hashedpassword")).thenReturn(false);

        assertThrows(RuntimeException.class, () -> authService.login(request));
    }

    @Test
    void login_nonExistentEmail_throwsException() {
        AuthDTO.LoginRequest request = new AuthDTO.LoginRequest();
        request.setEmail("notfound@example.com");
        request.setPassword("password123");

        when(userMapper.findByEmail("notfound@example.com")).thenReturn(null);

        assertThrows(RuntimeException.class, () -> authService.login(request));
    }

    @Test
    void register_newUser_sendsVerificationEmailAndDoesNotIssueToken() {
        AuthDTO.RegisterRequest request = new AuthDTO.RegisterRequest();
        request.setUsername("newuser");
        request.setEmail("new@example.com");
        request.setPassword("password123");

        when(userMapper.countByEmail("new@example.com")).thenReturn(0);
        when(userMapper.countByUsername("newuser")).thenReturn(0);
        when(passwordEncoder.encode("password123")).thenReturn("hashedpassword");
        when(userMapper.insert(any(User.class))).thenAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId(2L);
            return 1;
        });

        AuthDTO.RegisterResponse response = authService.register(request);

        assertNotNull(response);
        assertEquals("new@example.com", response.getEmail());
        assertTrue(response.isEmailSent());
        // 注册后不再颁发登录凭据，改为发送验证邮件
        verify(emailVerificationService).sendVerification(any(User.class));
        verify(jwtProvider, never()).generateToken(anyLong(), anyString());
    }

    @Test
    void register_duplicateEmail_throwsException() {
        AuthDTO.RegisterRequest request = new AuthDTO.RegisterRequest();
        request.setUsername("newuser");
        request.setEmail("test@example.com");
        request.setPassword("password123");

        when(userMapper.countByEmail("test@example.com")).thenReturn(1);

        assertThrows(RuntimeException.class, () -> authService.register(request));
    }

    @Test
    void register_duplicateUsername_throwsException() {
        AuthDTO.RegisterRequest request = new AuthDTO.RegisterRequest();
        request.setUsername("testuser");
        request.setEmail("new@example.com");
        request.setPassword("password123");

        when(userMapper.countByEmail("new@example.com")).thenReturn(0);
        when(userMapper.countByUsername("testuser")).thenReturn(1);

        assertThrows(RuntimeException.class, () -> authService.register(request));
    }

    @Test
    void login_unverifiedUser_throwsForbiddenAndResendsVerification() {
        AuthDTO.LoginRequest request = new AuthDTO.LoginRequest();
        request.setEmail("test@example.com");
        request.setPassword("password123");

        User unverified = User.builder()
                .id(1L)
                .username("testuser")
                .email("test@example.com")
                .password("hashedpassword")
                .emailVerified(false)
                .build();
        when(userMapper.findByEmail("test@example.com")).thenReturn(unverified);
        when(passwordEncoder.matches("password123", "hashedpassword")).thenReturn(true);
        when(emailVerificationService.resendIfUnverified(unverified)).thenReturn(true);

        RuntimeException ex = assertThrows(RuntimeException.class, () -> authService.login(request));
        assertTrue(ex.getMessage().contains("未验证"));
        verify(jwtProvider, never()).generateToken(anyLong(), anyString());
    }

    @Test
    void register_mailFailure_doesNotRollbackRegistration() {
        AuthDTO.RegisterRequest request = new AuthDTO.RegisterRequest();
        request.setUsername("newuser");
        request.setEmail("new@example.com");
        request.setPassword("password123");

        when(userMapper.countByEmail("new@example.com")).thenReturn(0);
        when(userMapper.countByUsername("newuser")).thenReturn(0);
        when(passwordEncoder.encode("password123")).thenReturn("hashedpassword");
        when(userMapper.insert(any(User.class))).thenAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId(2L);
            return 1;
        });
        doThrow(new RuntimeException("smtp down")).when(emailVerificationService).sendVerification(any(User.class));

        AuthDTO.RegisterResponse response = authService.register(request);

        assertFalse(response.isEmailSent());
        assertEquals("new@example.com", response.getEmail());
        verify(userMapper).insert(any(User.class));
    }
}
