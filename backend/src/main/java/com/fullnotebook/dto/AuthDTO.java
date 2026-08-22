package com.fullnotebook.dto;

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

        public UserDTO(Long id, String username, String email, String avatar) {
            this.id = id;
            this.username = username;
            this.email = email;
            this.avatar = avatar;
        }
    }
}
