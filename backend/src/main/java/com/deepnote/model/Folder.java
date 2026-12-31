package com.deepnote.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Folder {

    private Long id;

    private Long userId;

    private String name;

    /** 父文件夹ID；NULL 表示根级文件夹 */
    private Long parentId;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}
