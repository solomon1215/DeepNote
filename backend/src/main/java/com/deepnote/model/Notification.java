package com.deepnote.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/** 站内通知。type：COMMENT（评论了你的笔记）/ REPLY（回复了你）/ MENTION（@了你）/ COLLAB_INVITE（邀请协作） */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Notification {
    public static final String TYPE_COMMENT = "COMMENT";
    public static final String TYPE_REPLY = "REPLY";
    public static final String TYPE_MENTION = "MENTION";
    public static final String TYPE_COLLAB_INVITE = "COLLAB_INVITE";

    private Long id;
    private Long userId;
    private Long actorId;
    private String type;
    private Long noteId;
    private String content;
    private Boolean isRead;
    private LocalDateTime createdAt;

    /** 关联展示字段（查询时联表填充） */
    private String actorName;
    private String noteTitle;
}
