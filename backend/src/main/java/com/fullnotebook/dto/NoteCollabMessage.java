package com.fullnotebook.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class NoteCollabMessage {
    private Long noteId;
    private Long userId;
    private String username;
    private String content;
    private String title;
    private String type;
    private List<UserInfo> users;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserInfo {
        private Long userId;
        private String username;
    }
}
