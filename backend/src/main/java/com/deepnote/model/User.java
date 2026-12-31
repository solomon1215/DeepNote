package com.deepnote.model;

import lombok.*;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class User {
    private Long id;
    private String username;
    private String email;
    private String password;
    private String avatar;
    /** 邮箱是否已通过激活邮件验证；存量用户迁移时已置 1 */
    private Boolean emailVerified;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    /** 在协作者列表查询中由 note_collaborators.permission 映射 */
    private String permission;
}
