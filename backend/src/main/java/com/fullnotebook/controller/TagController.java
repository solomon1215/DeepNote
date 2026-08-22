package com.fullnotebook.controller;

import com.fullnotebook.common.Result;
import com.fullnotebook.service.TagService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/tags")
@RequiredArgsConstructor
@Tag(name = "Tags", description = "标签管理")
public class TagController {

    private final TagService tagService;

    @GetMapping
    @Operation(summary = "获取用户标签列表")
    public Result<List<com.fullnotebook.model.Tag>> getUserTags(@RequestAttribute Long userId) {
        return Result.ok(tagService.getUserTags(userId));
    }

    @PostMapping
    @Operation(summary = "创建标签")
    public Result<com.fullnotebook.model.Tag> createTag(
            @RequestAttribute Long userId,
            @RequestBody com.fullnotebook.model.Tag tag) {
        return Result.ok(tagService.createTag(userId, tag));
    }

    @PutMapping("/{id}")
    @Operation(summary = "更新标签")
    public Result<com.fullnotebook.model.Tag> updateTag(
            @PathVariable Long id,
            @RequestAttribute Long userId,
            @RequestBody com.fullnotebook.model.Tag tag) {
        return Result.ok(tagService.updateTag(userId, id, tag));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "删除标签")
    public Result<Void> deleteTag(
            @PathVariable Long id,
            @RequestAttribute Long userId) {
        tagService.deleteTag(userId, id);
        return Result.ok();
    }
}
