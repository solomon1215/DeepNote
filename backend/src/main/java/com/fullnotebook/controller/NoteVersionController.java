package com.fullnotebook.controller;

import com.fullnotebook.common.Result;
import com.fullnotebook.dto.NoteVersionDTO;
import com.fullnotebook.service.NoteVersionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.Data;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/notes/{noteId}/versions")
@Tag(name = "笔记历史版本", description = "时光机：版本存档、预览、回滚与删除")
public class NoteVersionController {

    private final NoteVersionService versionService;

    public NoteVersionController(NoteVersionService versionService) {
        this.versionService = versionService;
    }

    @GetMapping
    @Operation(summary = "获取版本列表（不含正文快照）")
    public Result<List<NoteVersionDTO>> listVersions(
            @PathVariable Long noteId,
            @RequestAttribute Long userId) {
        return Result.ok(versionService.listVersions(noteId, userId));
    }

    @GetMapping("/{versionId}")
    @Operation(summary = "获取单个版本详情（含 HTML 快照）")
    public Result<NoteVersionDTO> getVersion(
            @PathVariable Long noteId,
            @PathVariable Long versionId,
            @RequestAttribute Long userId) {
        return Result.ok(versionService.getVersion(noteId, versionId, userId));
    }

    @PostMapping
    @Operation(summary = "保存版本（手动 MANUAL 或自动 AUTO）")
    public Result<NoteVersionDTO.CreateResult> createVersion(
            @PathVariable Long noteId,
            @RequestAttribute Long userId,
            @RequestBody SaveVersionRequest request) {
        return Result.ok(versionService.createVersion(
            noteId, userId, request.getTitle(), request.getContent(), request.getSource(), request.getSummary()));
    }

    @PostMapping("/{versionId}/restore")
    @Operation(summary = "回滚到指定版本（自动备份当前版本后返回目标快照）")
    public Result<NoteVersionDTO> restoreVersion(
            @PathVariable Long noteId,
            @PathVariable Long versionId,
            @RequestAttribute Long userId,
            @RequestBody RestoreVersionRequest request) {
        return Result.ok(versionService.restoreVersion(
            noteId, versionId, userId, request.getCurrentTitle(), request.getCurrentContent()));
    }

    @DeleteMapping("/{versionId}")
    @Operation(summary = "删除指定版本（仅所有者）")
    public Result<Void> deleteVersion(
            @PathVariable Long noteId,
            @PathVariable Long versionId,
            @RequestAttribute Long userId) {
        versionService.deleteVersion(noteId, versionId, userId);
        return Result.ok();
    }

    @Data
    public static class SaveVersionRequest {
        private String title;
        private String content;
        private String source;
        private String summary;
    }

    @Data
    public static class RestoreVersionRequest {
        private String currentTitle;
        private String currentContent;
    }
}
