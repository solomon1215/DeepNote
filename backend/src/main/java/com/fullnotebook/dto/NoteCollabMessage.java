package com.fullnotebook.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class NoteCollabMessage {
    private Long noteId;
    private Long userId;
    private String username;
    private String content;
    private String title;
    private String type; // "content", "title", "cursor", "join", "leave"
}
