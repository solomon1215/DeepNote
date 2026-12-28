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

    @PostMapping("/login")
    @Operation(summary = "用户登录")
    public Result<AuthDTO.AuthResponse> login(
            @Valid @RequestBody AuthDTO.LoginRequest request,
            HttpServletRequest httpRequest) {
        loginRateLimiter.check(httpRequest.getRemoteAddr() + ":" + request.getEmail());
        return Result.ok(authService.login(request));
    }

    @PostMapping("/register")
    @Operation(summary = "用户注册")
    public Result<AuthDTO.AuthResponse> register(@Valid @RequestBody AuthDTO.RegisterRequest request) {
        return Result.ok(authService.register(request));
    }
}
