package com.deepnote.controller;

import com.deepnote.common.Result;
import com.deepnote.dto.CommentCreateRequest;
import com.deepnote.model.NoteComment;
import com.deepnote.service.CommentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/notes/{noteId}/comments")
@RequiredArgsConstructor
@Tag(name = "Comments", description = "笔记评论")
public class CommentController {

    private final CommentService commentService;

    @GetMapping
    @Operation(summary = "获取笔记评论列表")
    public Result<List<NoteComment>> listComments(@PathVariable Long noteId, @RequestAttribute Long userId) {
        return Result.ok(commentService.listComments(noteId, userId));
    }

    @GetMapping("/count")
    @Operation(summary = "获取笔记评论数")
    public Result<Map<String, Integer>> commentCount(@PathVariable Long noteId, @RequestAttribute Long userId) {
        return Result.ok(Map.of("count", commentService.commentCount(noteId, userId)));
    }

    @PostMapping
    @Operation(summary = "发表评论（支持回复与 @ 提及）")
    public Result<NoteComment> addComment(@PathVariable Long noteId,
                                          @RequestAttribute Long userId,
                                          @Valid @RequestBody CommentCreateRequest request) {
        return Result.ok(commentService.addComment(noteId, userId, request.getContent(), request.getReplyToId()));
    }

    @DeleteMapping("/{commentId}")
    @Operation(summary = "删除评论（本人或笔记所有者）")
    public Result<Void> deleteComment(@PathVariable Long noteId,
                                      @PathVariable Long commentId,
                                      @RequestAttribute Long userId) {
        commentService.deleteComment(noteId, commentId, userId);
        return Result.ok();
    }
}
