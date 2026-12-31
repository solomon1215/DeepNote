package com.deepnote.controller;

import com.deepnote.common.Result;
import com.deepnote.dto.PublicNoteDTO;
import com.deepnote.service.NoteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 免登录公开访问接口。只提供按随机令牌的只读读取，
 * 令牌由笔记所有者/管理员显式开启时生成，关闭即失效。
 */
@RestController
@RequestMapping("/api/public")
@RequiredArgsConstructor
@Tag(name = "Public", description = "免登录公开访问")
public class PublicNoteController {

    private final NoteService noteService;

    @GetMapping("/notes/{token}")
    @Operation(summary = "按分享令牌读取公开笔记（免登录）")
    public Result<PublicNoteDTO> getSharedNote(@PathVariable String token) {
        return Result.ok(noteService.getSharedNote(token));
    }
}
