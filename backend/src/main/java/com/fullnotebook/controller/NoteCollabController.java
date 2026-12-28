package com.fullnotebook.controller;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.NoteCollabMessage;
import com.fullnotebook.mapper.NoteMapper;
import com.fullnotebook.mapper.UserMapper;
import com.fullnotebook.model.Note;
import com.fullnotebook.model.User;
import com.fullnotebook.service.NoteService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.stereotype.Controller;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Controller
@RequiredArgsConstructor
public class NoteCollabController {

    private final NoteMapper noteMapper;
    private final UserMapper userMapper;
    private final NoteService noteService;
    private final SimpMessagingTemplate messagingTemplate;

    private final Map<Long, Map<Long, String>> onlineUsers = new ConcurrentHashMap<>();

    @MessageMapping("/collab/{noteId}")
    public void handleNoteUpdate(
            @DestinationVariable Long noteId,
            @Payload NoteCollabMessage message,
            StompHeaderAccessor headerAccessor) {

        Long userId = resolveUserId(headerAccessor);
        if (userId == null) {
            log.warn("拒绝协作消息: 未认证连接");
            return;
        }

        try {
            noteService.assertCanRead(noteId, userId);
        } catch (AppException e) {
            log.warn("拒绝协作消息: 用户 {} 无权访问笔记 {}", userId, noteId);
            return;
        }

        User user = userMapper.findById(userId);
        String username = user != null ? user.getUsername() : String.valueOf(userId);

        message.setNoteId(noteId);
        message.setUserId(userId);
        message.setUsername(username);

        if (message.getType() == null) {
            message.setType("content");
        }

        String destination = "/topic/collab/" + noteId;

        if ("join".equals(message.getType())) {
            onlineUsers.computeIfAbsent(noteId, k -> new ConcurrentHashMap<>())
                    .put(userId, username);
            log.info(">>> User {} ({}) joined note {}", username, userId, noteId);
            broadcastUserList(destination, noteId);
            return;
        }

        if ("leave".equals(message.getType())) {
            Map<Long, String> users = onlineUsers.get(noteId);
            if (users != null) {
                users.remove(userId);
                if (users.isEmpty()) {
                    onlineUsers.remove(noteId);
                }
            }
            log.info(">>> User {} ({}) left note {}", username, userId, noteId);
            broadcastUserList(destination, noteId);
            return;
        }

        if ("content".equals(message.getType()) && message.getContent() != null) {
            try {
                Note note = noteMapper.findById(noteId);
                if (note != null) {
                    note.setTitle(message.getTitle() != null ? message.getTitle() : note.getTitle());
                    note.setContent(message.getContent());
                    noteMapper.update(note);
                }
            } catch (Exception e) {
                log.error("Failed to persist note {} from collab: {}", noteId, e.getMessage());
            }
        }

        log.info("<<< Broadcasting {} for note {} from user {}", message.getType(), noteId, userId);
        messagingTemplate.convertAndSend(destination, message);
    }

    private Long resolveUserId(StompHeaderAccessor headerAccessor) {
        if (headerAccessor.getSessionAttributes() != null) {
            Object userId = headerAccessor.getSessionAttributes().get("userId");
            if (userId instanceof Long) {
                return (Long) userId;
            }
        }
        if (headerAccessor.getUser() != null) {
            try {
                return Long.valueOf(headerAccessor.getUser().getName());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private void broadcastUserList(String destination, Long noteId) {
        NoteCollabMessage userListMsg = new NoteCollabMessage();
        userListMsg.setNoteId(noteId);
        userListMsg.setType("user_list");
        userListMsg.setUsers(onlineUsers.getOrDefault(noteId, Collections.emptyMap()).entrySet().stream()
                .map(e -> new NoteCollabMessage.UserInfo(e.getKey(), e.getValue()))
                .toList());
        messagingTemplate.convertAndSend(destination, userListMsg);
    }
}
