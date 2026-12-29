package com.fullnotebook.controller;

import com.fullnotebook.common.AppException;
import com.fullnotebook.common.Result;
import com.fullnotebook.dto.FileAssetDTO;
import com.fullnotebook.model.FileAsset;
import com.fullnotebook.service.FileAssetService;
import com.fullnotebook.service.NoteService;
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
@RequestMapping("/api/files/images")
@RequiredArgsConstructor
@Tag(name = "FileAsset", description = "笔记图片上传与读取")
public class FileAssetController {

    private final FileAssetService fileAssetService;
    private final NoteService noteService;

    @PostMapping
    @Operation(summary = "上传笔记图片")
    public Result<FileAssetDTO> uploadImage(
            @RequestAttribute Long userId,
            @RequestParam(required = false) Long noteId,
            @RequestParam("file") MultipartFile file) {
        if (noteId != null) {
            // 只有对笔记有编辑权限的用户才能把新图片挂到该笔记名下
            noteService.requireWritableNote(noteId, userId);
        }
        return Result.ok(fileAssetService.uploadImage(userId, noteId, file));
    }

    @GetMapping("/{fileName}")
    @Operation(summary = "读取图片（需具备所属笔记的查看权限）")
    public ResponseEntity<InputStreamResource> getImage(
            @RequestAttribute Long userId,
            @PathVariable String fileName) {
        FileAsset asset = fileAssetService.findByFileName(fileName);
        if (asset.getNoteId() != null) {
            // 已绑定笔记：复用笔记可读权限（作者或协作者可看）
            noteService.assertCanRead(asset.getNoteId(), userId);
        } else if (!asset.getUploaderId().equals(userId)) {
            // 尚未绑定笔记的图片仅上传者本人可见
            throw AppException.forbidden("无权查看该图片");
        }

        FileAssetService.ImageResource resource = fileAssetService.openImage(asset);
        MediaType mediaType = MediaType.parseMediaType(asset.getMimeType());
        return ResponseEntity.ok()
                .contentType(mediaType)
                .contentLength(asset.getFileSize())
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate())
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + asset.getFileName() + "\"")
                .header("X-Content-Type-Options", "nosniff")
                .body(new InputStreamResource(resource.input()));
    }
}
