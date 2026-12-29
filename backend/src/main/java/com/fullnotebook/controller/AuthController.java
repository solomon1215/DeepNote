package com.fullnotebook.controller;

import com.fullnotebook.common.Result;
import com.fullnotebook.dto.AuthDTO;
import com.fullnotebook.security.LoginRateLimiter;
import com.fullnotebook.service.AuthService;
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
    private final com.fullnotebook.security.AuthCookieSupport authCookieSupport;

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
    @Operation(summary = "用户注册")
    public Result<AuthDTO.AuthResponse> register(
            @Valid @RequestBody AuthDTO.RegisterRequest request,
            jakarta.servlet.http.HttpServletResponse response) {
        AuthDTO.AuthResponse result = authService.register(request);
        writeCookie(response, authCookieSupport.buildLoginCookie(result.getToken()));
        return Result.ok(result);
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
