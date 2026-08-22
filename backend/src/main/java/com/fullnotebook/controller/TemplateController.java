package com.fullnotebook.controller;

import com.fullnotebook.common.Result;
import com.fullnotebook.dto.NoteDTO;
import com.fullnotebook.dto.TemplateDTO;
import com.fullnotebook.model.Note;
import com.fullnotebook.service.NoteService;
import com.fullnotebook.service.TemplateService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/templates")
@RequiredArgsConstructor
@Tag(name = "Templates", description = "模板管理")
public class TemplateController {

    private final TemplateService templateService;
    private final NoteService noteService;

    @GetMapping
    @Operation(summary = "获取模板列表")
    public Result<List<TemplateDTO>> getTemplates(@RequestAttribute Long userId) {
        return Result.ok(templateService.getTemplates(userId));
    }

    @GetMapping("/categories")
    @Operation(summary = "获取模板分类列表")
    public Result<List<String>> getCategories() {
        return Result.ok(templateService.getCategories());
    }

    @GetMapping("/{id}")
    @Operation(summary = "获取模板详情")
    public Result<TemplateDTO> getTemplate(@PathVariable Long id) {
        return Result.ok(templateService.getTemplate(id));
    }

    @PostMapping
    @Operation(summary = "创建自定义模板")
    public Result<TemplateDTO> createTemplate(
            @RequestAttribute Long userId,
            @RequestBody TemplateDTO dto) {
        return Result.ok(templateService.createTemplate(userId, dto));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "删除自定义模板")
    public Result<Void> deleteTemplate(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        templateService.deleteTemplate(id, userId);
        return Result.ok();
    }

    @PutMapping("/{id}")
    @Operation(summary = "更新自定义模板")
    public Result<TemplateDTO> updateTemplate(
            @PathVariable Long id,
            @RequestAttribute Long userId,
            @RequestBody TemplateDTO dto) {
        return Result.ok(templateService.updateTemplate(id, userId, dto));
    }

    @PostMapping("/{id}/use")
    @Operation(summary = "使用模板创建笔记")
    public Result<NoteDTO> useTemplate(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        Note note = templateService.useTemplate(userId, id);
        return Result.ok(noteService.getNote(note.getId(), userId));
    }
}
