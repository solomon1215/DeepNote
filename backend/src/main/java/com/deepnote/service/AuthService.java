package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.AuthDTO;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.User;
import com.deepnote.security.JwtProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;
    private final JwtProvider jwtProvider;
    private final EmailVerificationService emailVerificationService;

    public AuthDTO.AuthResponse login(AuthDTO.LoginRequest request) {
        User user = userMapper.findByEmail(request.getEmail());
        if (user == null) {
            throw AppException.unauthorized("邮箱或密码错误");
        }
        if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            throw AppException.unauthorized("邮箱或密码错误");
        }
        if (!Boolean.TRUE.equals(user.getEmailVerified())) {
            // 未验证登录：限流内自动补发验证邮件，避免用户找不到入口
            boolean resent = emailVerificationService.resendIfUnverified(user);
            throw AppException.forbidden(resent
                    ? "邮箱未验证，激活邮件已重新发送，请查收后完成验证"
                    : "邮箱未验证，请查收激活邮件并点击链接完成验证（邮件24小时内有效）");
        }

        String token = jwtProvider.generateToken(user.getId(), user.getEmail());
        return new AuthDTO.AuthResponse(token, toUserDTO(user));
    }

    /**
     * 注册：创建未验证用户并发送激活邮件，不再直接颁发登录凭据。
     * 邮件发送失败不回滚注册（可稍后重新发送），仅在响应中如实标记。
     */
    public AuthDTO.RegisterResponse register(AuthDTO.RegisterRequest request) {
        if (userMapper.countByEmail(request.getEmail()) > 0) {
            throw AppException.badRequest("邮箱已被注册");
        }
        if (userMapper.countByUsername(request.getUsername()) > 0) {
            throw AppException.badRequest("用户名已被占用");
        }

        User user = User.builder()
                .username(request.getUsername())
                .email(request.getEmail())
                .password(passwordEncoder.encode(request.getPassword()))
                .emailVerified(false)
                .build();

        userMapper.insert(user);

        boolean emailSent = true;
        try {
            emailVerificationService.sendVerification(user);
        } catch (AppException e) {
            // 限流等业务异常不应出现在注册路径（新用户无历史发送记录），仅邮件通道故障会走到这里
            log.warn("注册后发送验证邮件失败：{}", e.getMessage());
            emailSent = false;
        } catch (RuntimeException e) {
            log.warn("注册后发送验证邮件异常：{}", e.getMessage());
            emailSent = false;
        }
        return new AuthDTO.RegisterResponse(user.getEmail(), emailSent);
    }

    private AuthDTO.UserDTO toUserDTO(User user) {
        return new AuthDTO.UserDTO(user.getId(), user.getUsername(), user.getEmail(), user.getAvatar(),
                Boolean.TRUE.equals(user.getEmailVerified()));
    }
}
