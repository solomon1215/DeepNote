package com.deepnote.controller;

import com.deepnote.common.Result;
import com.deepnote.model.Folder;
import com.deepnote.service.FolderService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/folders")
@RequiredArgsConstructor
@Tag(name = "Folders", description = "笔记文件夹层级")
public class FolderController {

    private final FolderService folderService;

    @GetMapping
    @Operation(summary = "获取当前用户的全部文件夹（扁平列表，前端组树）")
    public Result<List<Folder>> listFolders(@RequestAttribute Long userId) {
        return Result.ok(folderService.listFolders(userId));
    }

    @PostMapping
    @Operation(summary = "新建文件夹（parentId 为空表示根级）")
    public Result<Folder> createFolder(@RequestAttribute Long userId, @RequestBody FolderRequest request) {
        return Result.ok(folderService.createFolder(userId, request.getName(), request.getParentId()));
    }

    @PutMapping("/{id}")
    @Operation(summary = "重命名文件夹；带 newParentId 或 moveToRoot 时同时为移动文件夹")
    public Result<Folder> updateFolder(
            @RequestAttribute Long userId,
            @PathVariable Long id,
            @RequestBody FolderRequest request) {
        boolean moved = false;
        if (request.getNewParentId() != null) {
            folderService.moveFolder(userId, id, request.getNewParentId());
            moved = true;
        } else if (Boolean.TRUE.equals(request.getMoveToRoot())) {
            folderService.moveFolder(userId, id, null);
            moved = true;
        }
        if (request.getName() != null) {
            return Result.ok(folderService.renameFolder(userId, id, request.getName()));
        }
        return moved ? Result.ok() : Result.ok();
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "删除文件夹（子文件夹级联删除，其中笔记回到根目录）")
    public Result<Void> deleteFolder(@RequestAttribute Long userId, @PathVariable Long id) {
        folderService.deleteFolder(userId, id);
        return Result.ok();
    }

    @Data
    public static class FolderRequest {
        @Size(max = 100, message = "文件夹名称不能超过100个字符")
        private String name;

        private Long parentId;

        private Long newParentId;

        private Boolean moveToRoot;
    }
}
