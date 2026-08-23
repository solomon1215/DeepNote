package com.fullnotebook.controller;

import com.fullnotebook.dto.NoteCollabMessage;
import com.fullnotebook.mapper.NoteMapper;
import com.fullnotebook.model.Note;
import com.fullnotebook.security.JwtProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.stereotype.Controller;

@Slf4j
@Controller
@RequiredArgsConstructor
public class NoteCollabController {

    private final NoteMapper noteMapper;
    private final JwtProvider jwtProvider;

    @MessageMapping("/collab/{noteId}")
    @SendTo("/topic/collab/{noteId}")
    public NoteCollabMessage handleNoteUpdate(
            @DestinationVariable Long noteId,
            @Payload NoteCollabMessage message,
            SimpMessageHeaderAccessor headerAccessor) {

        log.info(">>> Collab message received for note {}: type={}, userId={}, content length={}",
                noteId, message.getType(), message.getUserId(),
                message.getContent() != null ? message.getContent().length() : "null");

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

        log.info("<<< Broadcasting {} for note {} from user {} to topic /topic/collab/{}",
                message.getType(), noteId, message.getUserId(), noteId);
        return message;
    }
}
