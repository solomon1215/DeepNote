package com.deepnote.controller;

import com.deepnote.common.Result;
import com.deepnote.dto.NoteDTO;
import com.deepnote.dto.PageResult;
import com.deepnote.dto.ShareStateRequest;
import com.deepnote.model.User;
import com.deepnote.service.NoteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/notes")
@RequiredArgsConstructor
@Tag(name = "Notes", description = "笔记管理")
public class NoteController {

    private final NoteService noteService;
    private final com.deepnote.service.TrashCleanupService trashCleanupService;

    @GetMapping
    @Operation(summary = "分页获取笔记列表（可按文件夹过滤）")
    public Result<PageResult<NoteDTO>> getNotes(
            @RequestAttribute Long userId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "updated") String sort,
            @RequestParam(required = false) Long folderId) {
        if (folderId != null) {
            return Result.ok(noteService.getFolderNotesPage(userId, folderId, page, size));
        }
        return Result.ok(noteService.getNotesPage(userId, page, size, sort));
    }

    @GetMapping("/favorites")
    @Operation(summary = "分页获取收藏笔记列表")
    public Result<PageResult<NoteDTO>> getFavoriteNotes(
            @RequestAttribute Long userId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.ok(noteService.getFavoriteNotesPage(userId, page, size));
    }

    @GetMapping("/collaborated")
    @Operation(summary = "分页获取协作笔记列表")
    public Result<PageResult<NoteDTO>> getCollaboratedNotes(
            @RequestAttribute Long userId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.ok(noteService.getCollaboratedNotesPage(userId, page, size));
    }

    @GetMapping("/archived")
    @Operation(summary = "分页获取归档笔记列表")
    public Result<PageResult<NoteDTO>> getArchivedNotes(
            @RequestAttribute Long userId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.ok(noteService.getArchivedNotesPage(userId, page, size));
    }

    @GetMapping("/search")
    @Operation(summary = "分页搜索笔记")
    public Result<PageResult<NoteDTO>> searchNotes(
            @RequestAttribute Long userId,
            @RequestParam String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.ok(noteService.searchNotes(userId, keyword, page, size));
    }

    @GetMapping("/{id}")
    @Operation(summary = "获取笔记详情")
    public Result<NoteDTO> getNote(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        return Result.ok(noteService.getNote(id, userId));
    }

    @GetMapping("/{id}/backlinks")
    @Operation(summary = "反向链接列表")
    public Result<List<com.deepnote.dto.BacklinkDTO>> getBacklinks(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        return Result.ok(noteService.getBacklinks(id, userId));
    }

    @PostMapping
    @Operation(summary = "创建笔记")
    public Result<NoteDTO> createNote(
            @RequestAttribute Long userId,
            @RequestBody NoteDTO dto) {
        return Result.ok(noteService.createNote(userId, dto));
    }

    @PutMapping("/{id}")
    @Operation(summary = "更新笔记")
    public Result<NoteDTO> updateNote(
            @PathVariable Long id,
            @RequestAttribute Long userId,
            @RequestBody NoteDTO dto) {
        return Result.ok(noteService.updateNote(id, userId, dto));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "删除笔记")
    public Result<Void> deleteNote(@PathVariable Long id, @RequestAttribute Long userId) {
        noteService.deleteNote(id, userId);
        return Result.ok();
    }

    @GetMapping("/trash")
    @Operation(summary = "分页获取回收站笔记")
    public Result<PageResult<NoteDTO>> getTrashNotes(
            @RequestAttribute Long userId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.ok(noteService.getTrashNotesPage(userId, page, size));
    }

    @PutMapping("/{id}/restore")
    @Operation(summary = "恢复笔记")
    public Result<NoteDTO> restoreNote(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        return Result.ok(noteService.restoreNote(id, userId));
    }

    @DeleteMapping("/{id}/permanent")
    @Operation(summary = "永久删除笔记")
    public Result<Void> permanentDeleteNote(@PathVariable Long id, @RequestAttribute Long userId) {
        noteService.permanentDeleteNote(id, userId);
        return Result.ok();
    }

    @PostMapping("/trash/cleanup-expired")
    @Operation(summary = "立即清理当前用户超过保留期（默认30天）的回收站笔记")
    public Result<Integer> cleanupExpiredTrash(@RequestAttribute Long userId) {
        return Result.ok(trashCleanupService.cleanupExpired(userId));
    }

    @PutMapping("/{id}/favorite")
    @Operation(summary = "收藏/取消收藏笔记")
    public Result<NoteDTO> toggleFavorite(@PathVariable Long id, @RequestAttribute Long userId) {
        return Result.ok(noteService.toggleFavorite(id, userId));
    }

    @PutMapping("/{id}/pin")
    @Operation(summary = "置顶/取消置顶笔记（仅所有者）")
    public Result<NoteDTO> togglePinned(@PathVariable Long id, @RequestAttribute Long userId) {
        return Result.ok(noteService.togglePinned(id, userId));
    }

    @PutMapping("/{id}/folder")
    @Operation(summary = "移动笔记到文件夹（仅所有者；folderId 为空表示移回根目录）")
    public Result<NoteDTO> moveNoteToFolder(
            @PathVariable Long id,
            @RequestAttribute Long userId,
            @RequestBody(required = false) Map<String, Long> body) {
        Long folderId = body != null ? body.get("folderId") : null;
        noteService.moveNoteToFolder(userId, id, folderId);
        return Result.ok(noteService.getNote(id, userId));
    }

    @PutMapping("/{id}/share")
    @Operation(summary = "开启/关闭公开分享链接（所有者或管理员）")
    public Result<NoteDTO> updateShareState(
            @PathVariable Long id,
            @RequestAttribute Long userId,
            @RequestBody ShareStateRequest request) {
        boolean enabled = request != null && Boolean.TRUE.equals(request.getEnabled());
        return Result.ok(noteService.setShareEnabled(id, userId, enabled));
    }

    @PutMapping("/{id}/archive")
    @Operation(summary = "归档/取消归档笔记")
    public Result<NoteDTO> toggleArchive(@PathVariable Long id, @RequestAttribute Long userId) {
        return Result.ok(noteService.toggleArchive(id, userId));
    }

    @PostMapping("/{id}/collaborators")
    @Operation(summary = "添加协作者（可指定 VIEW/EDIT/ADMIN，默认 EDIT）")
    public Result<NoteDTO> addCollaborator(
            @PathVariable Long id,
            @RequestAttribute Long userId,
            @RequestBody CollaboratorRequest request) {
        return Result.ok(noteService.addCollaborator(id, request.getEmail(), request.getPermission(), userId));
    }

    @GetMapping("/{id}/collaborators")
    @Operation(summary = "获取协作者列表")
    public Result<List<User>> getCollaborators(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        return Result.ok(noteService.getCollaborators(id, userId));
    }

    @PutMapping("/{id}/collaborators/{collaboratorId}")
    @Operation(summary = "修改协作者权限（VIEW/EDIT/ADMIN）")
    public Result<Void> updateCollaboratorPermission(
            @PathVariable Long id,
            @PathVariable Long collaboratorId,
            @RequestAttribute Long userId,
            @RequestBody CollaboratorRequest request) {
        noteService.updateCollaboratorPermission(id, collaboratorId, request.getPermission(), userId);
        return Result.ok();
    }

    @DeleteMapping("/{id}/collaborators/{collaboratorId}")
    @Operation(summary = "移除协作者")
    public Result<Void> removeCollaborator(
            @PathVariable Long id,
            @PathVariable Long collaboratorId,
            @RequestAttribute Long userId) {
        noteService.removeCollaborator(id, collaboratorId, userId);
        return Result.ok();
    }

    @lombok.Data
    public static class CollaboratorRequest {
        private String email;
        private String permission;
    }
}
