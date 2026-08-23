package com.fullnotebook.controller;

import com.fullnotebook.dto.NoteCollabMessage;
import com.fullnotebook.mapper.NoteMapper;
import com.fullnotebook.model.Note;
import com.fullnotebook.security.JwtProvider;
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
    private final JwtProvider jwtProvider;
    private final SimpMessagingTemplate messagingTemplate;

    private final Map<Long, Map<Long, String>> onlineUsers = new ConcurrentHashMap<>();

    @MessageMapping("/collab/{noteId}")
    public void handleNoteUpdate(
            @DestinationVariable Long noteId,
            @Payload NoteCollabMessage message,
            StompHeaderAccessor headerAccessor) {

        message.setNoteId(noteId);

        String token = null;
        if (headerAccessor.getSessionAttributes() != null) {
            token = (String) headerAccessor.getSessionAttributes().get("token");
        }

        if (token != null && jwtProvider.validateToken(token)) {
            Long userId = jwtProvider.getUserIdFromToken(token);
            message.setUserId(userId);
        }

        if (message.getType() == null) {
            message.setType("content");
        }

        String destination = "/topic/collab/" + noteId;

        if ("join".equals(message.getType())) {
            onlineUsers.computeIfAbsent(noteId, k -> new ConcurrentHashMap<>())
                    .put(message.getUserId(), message.getUsername());
            log.info(">>> User {} ({}) joined note {}, online: {}",
                    message.getUsername(), message.getUserId(), noteId, onlineUsers.get(noteId));

            NoteCollabMessage userListMsg = new NoteCollabMessage();
            userListMsg.setNoteId(noteId);
            userListMsg.setType("user_list");
            userListMsg.setUsers(new ArrayList<>(onlineUsers.get(noteId).entrySet()).stream()
                    .map(e -> new NoteCollabMessage.UserInfo(e.getKey(), e.getValue()))
                    .toList());
            messagingTemplate.convertAndSend(destination, userListMsg);
            return;
        }

        if ("leave".equals(message.getType())) {
            Map<Long, String> users = onlineUsers.get(noteId);
            if (users != null) {
                users.remove(message.getUserId());
                if (users.isEmpty()) {
                    onlineUsers.remove(noteId);
                }
            }
            log.info(">>> User {} ({}) left note {}, online: {}",
                    message.getUsername(), message.getUserId(), noteId,
                    onlineUsers.getOrDefault(noteId, Collections.emptyMap()));

            NoteCollabMessage userListMsg = new NoteCollabMessage();
            userListMsg.setNoteId(noteId);
            userListMsg.setType("user_list");
            userListMsg.setUsers(new ArrayList<>(onlineUsers.getOrDefault(noteId, Collections.emptyMap()).entrySet()).stream()
                    .map(e -> new NoteCollabMessage.UserInfo(e.getKey(), e.getValue()))
                    .toList());
            messagingTemplate.convertAndSend(destination, userListMsg);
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

        log.info("<<< Broadcasting {} for note {} from user {}",
                message.getType(), noteId, message.getUserId());
        messagingTemplate.convertAndSend(destination, message);
    }
}
