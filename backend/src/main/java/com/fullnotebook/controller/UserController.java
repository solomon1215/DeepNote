package com.fullnotebook.controller;

import com.fullnotebook.common.Result;
import com.fullnotebook.dto.AuthDTO;
import com.fullnotebook.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/user")
@RequiredArgsConstructor
@Tag(name = "User", description = "用户管理")
public class UserController {

    private final UserService userService;

    @GetMapping("/profile")
    @Operation(summary = "获取用户资料")
    public Result<AuthDTO.UserDTO> getProfile(@RequestAttribute Long userId) {
        return Result.ok(userService.getProfile(userId));
    }

    @PutMapping("/profile")
    @Operation(summary = "更新用户资料")
    public Result<AuthDTO.UserDTO> updateProfile(
            @RequestAttribute Long userId,
            @RequestBody AuthDTO.UserDTO dto) {
        return Result.ok(userService.updateProfile(userId, dto));
    }

    @PutMapping("/password")
    @Operation(summary = "修改密码")
    public Result<Void> changePassword(
            @RequestAttribute Long userId,
            @RequestBody ChangePasswordRequest request) {
        userService.changePassword(userId, request.getOldPassword(), request.getNewPassword());
        return Result.ok();
    }

    @lombok.Data
    public static class ChangePasswordRequest {
        private String oldPassword;
        private String newPassword;
    }
}
