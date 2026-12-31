package com.deepnote.controller;

import com.deepnote.common.Result;
import com.deepnote.dto.AuthDTO;
import com.deepnote.service.AvatarService;
import com.deepnote.service.UserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.concurrent.TimeUnit;

@RestController
@RequiredArgsConstructor
@Tag(name = "Avatar", description = "用户头像上传与读取")
public class AvatarController {

    private final AvatarService avatarService;
    private final UserService userService;

    @PostMapping("/api/user/avatar")
    @Operation(summary = "上传头像（≤2MB，JPG/PNG/GIF/WebP）")
    public Result<AuthDTO.UserDTO> uploadAvatar(
            @RequestAttribute Long userId,
            @RequestParam("file") MultipartFile file) {
        avatarService.uploadAvatar(userId, file);
        return Result.ok(userService.getProfile(userId));
    }

    @DeleteMapping("/api/user/avatar")
    @Operation(summary = "移除头像，恢复默认占位")
    public Result<AuthDTO.UserDTO> removeAvatar(@RequestAttribute Long userId) {
        avatarService.removeAvatar(userId);
        return Result.ok(userService.getProfile(userId));
    }

    @GetMapping("/api/files/avatars/{fileName}")
    @Operation(summary = "公开读取头像（文件名 32 位随机 hex，不可枚举）")
    public ResponseEntity<InputStreamResource> getAvatar(@PathVariable String fileName) {
        AvatarService.AvatarResource resource = avatarService.openAvatar(fileName);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(resource.mimeType()))
                .cacheControl(CacheControl.maxAge(7, TimeUnit.DAYS).cachePublic())
                .body(new InputStreamResource(resource.input()));
    }
}
