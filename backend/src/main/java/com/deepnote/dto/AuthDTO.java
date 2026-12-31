package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

public class AuthDTO {

    @Data
    @Schema(description = "登录请求")
    public static class LoginRequest {
        @NotBlank(message = "邮箱不能为空")
        @Email(message = "邮箱格式不正确")
        @Schema(description = "邮箱", example = "test@example.com")
        private String email;

        @NotBlank(message = "密码不能为空")
        @Size(min = 6, message = "密码长度不能小于6位")
        @Schema(description = "密码", example = "123456")
        private String password;
    }

    @Data
    @Schema(description = "注册请求")
    public static class RegisterRequest {
        @NotBlank(message = "用户名不能为空")
        @Size(min = 2, max = 50, message = "用户名长度2-50位")
        @Schema(description = "用户名", example = "testuser")
        private String username;

        @NotBlank(message = "邮箱不能为空")
        @Email(message = "邮箱格式不正确")
        @Schema(description = "邮箱", example = "test@example.com")
        private String email;

        @NotBlank(message = "密码不能为空")
        @Size(min = 6, message = "密码长度不能小于6位")
        @Schema(description = "密码", example = "123456")
        private String password;
    }

    @Data
    @Schema(description = "忘记密码请求")
    public static class ForgotPasswordRequest {
        @NotBlank(message = "邮箱不能为空")
        @Email(message = "邮箱格式不正确")
        @Schema(description = "注册邮箱", example = "test@example.com")
        private String email;
    }

    @Data
    @Schema(description = "重置密码请求")
    public static class ResetPasswordRequest {
        @NotBlank(message = "重置令牌不能为空")
        @Schema(description = "邮件链接中的重置令牌")
        private String token;

        @NotBlank(message = "密码不能为空")
        @Size(min = 6, message = "密码长度不能小于6位")
        @Schema(description = "新密码", example = "123456")
        private String newPassword;
    }

    @Data
    @Schema(description = "注册响应：注册不再直接登录，引导用户查收验证邮件")
    public static class RegisterResponse {
        @Schema(description = "注册邮箱")
        private String email;

        @Schema(description = "验证邮件是否发送成功（false 时可稍后重新发送）")
        private boolean emailSent;

        public RegisterResponse(String email, boolean emailSent) {
            this.email = email;
            this.emailSent = emailSent;
        }
    }

    @Data
    @Schema(description = "邮箱验证请求")
    public static class VerifyEmailRequest {
        @NotBlank(message = "验证令牌不能为空")
        @Schema(description = "激活邮件链接中的令牌")
        private String token;
    }

    @Data
    @Schema(description = "重新发送验证邮件请求")
    public static class ResendVerificationRequest {
        @NotBlank(message = "邮箱不能为空")
        @Email(message = "邮箱格式不正确")
        @Schema(description = "注册邮箱", example = "test@example.com")
        private String email;
    }

    @Data
    @Schema(description = "认证响应")
    public static class AuthResponse {
        @Schema(description = "JWT Token")
        private String token;

        @Schema(description = "用户信息")
        private UserDTO user;

        public AuthResponse(String token, UserDTO user) {
            this.token = token;
            this.user = user;
        }
    }

    @Data
    @Schema(description = "用户信息")
    public static class UserDTO {
        @Schema(description = "用户ID")
        private Long id;

        @Schema(description = "用户名")
        private String username;

        @Schema(description = "邮箱")
        private String email;

        @Schema(description = "头像URL")
        private String avatar;

        @Schema(description = "邮箱是否已验证")
        private boolean emailVerified;

        public UserDTO(Long id, String username, String email, String avatar) {
            this(id, username, email, avatar, false);
        }

        public UserDTO(Long id, String username, String email, String avatar, boolean emailVerified) {
            this.id = id;
            this.username = username;
            this.email = email;
            this.avatar = avatar;
            this.emailVerified = emailVerified;
        }
    }
}
