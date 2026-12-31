package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.NoteDTO;
import com.deepnote.mapper.CommentMapper;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.Note;
import com.deepnote.model.NoteComment;
import com.deepnote.model.Notification;
import com.deepnote.model.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 笔记评论：列表 / 发表（@提及解析）/ 删除。
 * 通知规则：每个事件每人最多一条，优先级 MENTION &gt; REPLY &gt; COMMENT。
 * 提及只解析笔记参与者（作者 + 协作者），避免任意 @ 骚扰无关用户。
 */
@Service
@RequiredArgsConstructor
public class CommentService {

    private static final Pattern MENTION_PATTERN = Pattern.compile("@([\\w\\u4e00-\\u9fa5-]{1,50})");
    private static final int MAX_CONTENT_LENGTH = 2000;

    private final CommentMapper commentMapper;
    private final NoteService noteService;
    private final NoteMapper noteMapper;
    private final UserMapper userMapper;
    private final NotificationService notificationService;

    public List<NoteComment> listComments(Long noteId, Long userId) {
        noteService.getNote(noteId, userId);
        return commentMapper.findByNoteId(noteId);
    }

    public int commentCount(Long noteId, Long userId) {
        noteService.getNote(noteId, userId);
        return commentMapper.countByNoteId(noteId);
    }

    @Transactional
    public NoteComment addComment(Long noteId, Long userId, String content, Long replyToId) {
        NoteDTO note = noteService.getNote(noteId, userId);
        if ("VIEW".equals(note.getMyPermission())) {
            throw AppException.forbidden("只读权限无法评论");
        }
        String normalized = content == null ? "" : content.trim();
        if (normalized.isEmpty()) {
            throw AppException.badRequest("评论内容不能为空");
        }
        if (normalized.length() > MAX_CONTENT_LENGTH) {
            throw AppException.badRequest("评论内容不能超过 " + MAX_CONTENT_LENGTH + " 字");
        }
        NoteComment parent = validateReplyTarget(noteId, replyToId);

        NoteComment comment = NoteComment.builder()
                .noteId(noteId)
                .userId(userId)
                .content(normalized)
                .replyToId(parent != null ? parent.getId() : null)
                .build();
        commentMapper.insert(comment);

        notifyRelatedUsers(note, userId, normalized, parent);
        return commentMapper.findById(comment.getId());
    }

    private NoteComment validateReplyTarget(Long noteId, Long replyToId) {
        if (replyToId == null) {
            return null;
        }
        NoteComment parent = commentMapper.findById(replyToId);
        if (parent == null || Boolean.TRUE.equals(parent.getIsDeleted()) || !noteId.equals(parent.getNoteId())) {
            throw AppException.badRequest("回复的评论不存在");
        }
        return parent;
    }

    private void notifyRelatedUsers(NoteDTO note, Long actorId, String content, NoteComment parent) {
        Map<String, User> participants = findParticipants(note.getId());
        Set<Long> notified = new HashSet<>();
        notified.add(actorId);

        // 1. @ 提及（最高优先级）
        for (User user : extractMentions(content, participants)) {
            if (notified.add(user.getId())) {
                notificationService.create(user.getId(), actorId, Notification.TYPE_MENTION,
                        note.getId(), content);
            }
        }
        // 2. 回复对象
        if (parent != null && notified.add(parent.getUserId())) {
            notificationService.create(parent.getUserId(), actorId, Notification.TYPE_REPLY,
                    note.getId(), content);
        }
        // 3. 笔记作者
        if (notified.add(note.getAuthorId())) {
            notificationService.create(note.getAuthorId(), actorId, Notification.TYPE_COMMENT,
                    note.getId(), content);
        }
    }

    private List<User> extractMentions(String content, Map<String, User> participants) {
        List<User> mentioned = new ArrayList<>();
        Matcher matcher = MENTION_PATTERN.matcher(content);
        while (matcher.find()) {
            User user = participants.get(matcher.group(1));
            if (user != null) {
                mentioned.add(user);
            }
        }
        return mentioned;
    }

    /** 笔记参与者：作者 + 全部协作者，按用户名索引 */
    private Map<String, User> findParticipants(Long noteId) {
        Map<String, User> participants = new HashMap<>();
        List<User> collaborators = noteMapper.findCollaboratorsByNoteId(noteId);
        if (collaborators != null) {
            for (User user : collaborators) {
                if (user.getUsername() != null) {
                    participants.put(user.getUsername(), user);
                }
            }
        }
        Note note = noteMapper.findById(noteId);
        if (note != null) {
            User author = userMapper.findById(note.getAuthorId());
            if (author != null && author.getUsername() != null) {
                participants.putIfAbsent(author.getUsername(), author);
            }
        }
        return participants;
    }

    @Transactional
    public void deleteComment(Long noteId, Long commentId, Long userId) {
        NoteDTO note = noteService.getNote(noteId, userId);
        NoteComment comment = commentMapper.findById(commentId);
        if (comment == null || Boolean.TRUE.equals(comment.getIsDeleted()) || !noteId.equals(comment.getNoteId())) {
            throw AppException.notFound("评论不存在");
        }
        boolean isCommentOwner = userId.equals(comment.getUserId());
        boolean isNoteOwner = userId.equals(note.getAuthorId());
        if (!isCommentOwner && !isNoteOwner) {
            throw AppException.forbidden("只能删除自己的评论");
        }
        commentMapper.softDeleteById(commentId);
    }
}
