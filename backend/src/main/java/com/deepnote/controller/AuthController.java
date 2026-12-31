package com.deepnote.controller;

import com.deepnote.common.Result;
import com.deepnote.dto.AuthDTO;
import com.deepnote.security.LoginRateLimiter;
import com.deepnote.service.AuthService;
import com.deepnote.service.PasswordResetService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Tag(name = "Auth", description = "用户认证")
public class AuthController {

    private final AuthService authService;
    private final LoginRateLimiter loginRateLimiter;
    private final PasswordResetService passwordResetService;
    private final com.deepnote.service.EmailVerificationService emailVerificationService;
    private final com.deepnote.service.UserService userService;
    private final com.deepnote.security.AuthCookieSupport authCookieSupport;

    @PostMapping("/login")
    @Operation(summary = "用户登录")
    public Result<AuthDTO.AuthResponse> login(
            @Valid @RequestBody AuthDTO.LoginRequest request,
            HttpServletRequest httpRequest,
            jakarta.servlet.http.HttpServletResponse response) {
        loginRateLimiter.check(httpRequest.getRemoteAddr() + ":" + request.getEmail());
        AuthDTO.AuthResponse result = authService.login(request);
        writeCookie(response, authCookieSupport.buildLoginCookie(result.getToken()));
        return Result.ok(result);
    }

    @PostMapping("/register")
    @Operation(summary = "用户注册：创建未验证账号并发送激活邮件，不再直接登录")
    public Result<AuthDTO.RegisterResponse> register(
            @Valid @RequestBody AuthDTO.RegisterRequest request) {
        return Result.ok(authService.register(request));
    }

    @PostMapping("/verify-email")
    @Operation(summary = "使用激活邮件链接中的令牌完成邮箱验证")
    public Result<Void> verifyEmail(@Valid @RequestBody AuthDTO.VerifyEmailRequest request) {
        emailVerificationService.verifyEmail(request.getToken());
        return Result.ok();
    }

    @PostMapping("/resend-verification")
    @Operation(summary = "重新发送验证邮件：无论邮箱是否注册均返回成功，防止账号枚举")
    public Result<Void> resendVerification(
            @Valid @RequestBody AuthDTO.ResendVerificationRequest request,
            HttpServletRequest httpRequest) {
        loginRateLimiter.check("verify:" + httpRequest.getRemoteAddr() + ":" + request.getEmail());
        var user = userService.findByEmailForVerification(request.getEmail());
        // 静默语义：未注册或已验证时同样返回成功，不暴露账号信息
        if (user != null && !Boolean.TRUE.equals(user.getEmailVerified())) {
            try {
                emailVerificationService.sendVerification(user);
            } catch (com.deepnote.common.AppException e) {
                // 限流时静默，保持防枚举语义
            }
        }
        return Result.ok();
    }

    @PostMapping("/forgot-password")
    @Operation(summary = "发起密码重置：发送重置邮件（邮箱不存在时不报错，防止账号枚举）")
    public Result<Void> forgotPassword(
            @Valid @RequestBody AuthDTO.ForgotPasswordRequest request,
            HttpServletRequest httpRequest) {
        loginRateLimiter.check("pwd:" + httpRequest.getRemoteAddr() + ":" + request.getEmail());
        passwordResetService.forgotPassword(request.getEmail());
        return Result.ok();
    }

    @PostMapping("/reset-password")
    @Operation(summary = "使用邮件链接中的令牌重置密码")
    public Result<Void> resetPassword(@Valid @RequestBody AuthDTO.ResetPasswordRequest request) {
        passwordResetService.resetPassword(request.getToken(), request.getNewPassword());
        return Result.ok();
    }

    @PostMapping("/logout")
    @Operation(summary = "退出登录并清除图片读取 Cookie")
    public Result<Void> logout(jakarta.servlet.http.HttpServletResponse response) {
        writeCookie(response, authCookieSupport.buildClearCookie());
        return Result.ok();
    }

    private void writeCookie(jakarta.servlet.http.HttpServletResponse response, String setCookieValue) {
        response.addHeader(org.springframework.http.HttpHeaders.SET_COOKIE, setCookieValue);
    }
}
