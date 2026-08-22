package com.fullnotebook.controller;

import com.fullnotebook.common.Result;
import com.fullnotebook.dto.NoteDTO;
import com.fullnotebook.service.NoteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/notes")
@RequiredArgsConstructor
@Tag(name = "Notes", description = "笔记管理")
public class NoteController {

    private final NoteService noteService;

    @GetMapping
    @Operation(summary = "获取笔记列表")
    public Result<List<NoteDTO>> getNotes(@RequestAttribute Long userId) {
        return Result.ok(noteService.getNotes(userId));
    }

    @GetMapping("/favorites")
    @Operation(summary = "获取收藏笔记列表")
    public Result<List<NoteDTO>> getFavoriteNotes(@RequestAttribute Long userId) {
        return Result.ok(noteService.getFavoriteNotes(userId));
    }

    @GetMapping("/collaborated")
    @Operation(summary = "获取协作笔记列表")
    public Result<List<NoteDTO>> getCollaboratedNotes(@RequestAttribute Long userId) {
        return Result.ok(noteService.getCollaboratedNotes(userId));
    }

    @GetMapping("/archived")
    @Operation(summary = "获取归档笔记列表")
    public Result<List<NoteDTO>> getArchivedNotes(@RequestAttribute Long userId) {
        return Result.ok(noteService.getArchivedNotes(userId));
    }

    @GetMapping("/search")
    @Operation(summary = "搜索笔记")
    public Result<List<NoteDTO>> searchNotes(
            @RequestAttribute Long userId,
            @RequestParam String keyword) {
        return Result.ok(noteService.searchNotes(userId, keyword));
    }

    @GetMapping("/{id}")
    @Operation(summary = "获取笔记详情")
    public Result<NoteDTO> getNote(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        return Result.ok(noteService.getNote(id, userId));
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
    public Result<Void> deleteNote(@PathVariable Long id) {
        noteService.deleteNote(id);
        return Result.ok();
    }

    @PutMapping("/{id}/favorite")
    @Operation(summary = "收藏/取消收藏笔记")
    public Result<NoteDTO> toggleFavorite(@PathVariable Long id) {
        return Result.ok(noteService.toggleFavorite(id));
    }

    @PutMapping("/{id}/archive")
    @Operation(summary = "归档/取消归档笔记")
    public Result<NoteDTO> toggleArchive(@PathVariable Long id) {
        return Result.ok(noteService.toggleArchive(id));
    }

    @PostMapping("/{id}/collaborators")
    @Operation(summary = "添加协作者")
    public Result<NoteDTO> addCollaborator(
            @PathVariable Long id,
            @RequestBody CollaboratorRequest request) {
        return Result.ok(noteService.addCollaborator(id, request.getEmail()));
    }

    @lombok.Data
    public static class CollaboratorRequest {
        private String email;
    }
}
