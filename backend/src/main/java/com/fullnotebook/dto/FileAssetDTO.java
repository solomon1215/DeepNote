package com.fullnotebook.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class FileAssetDTO {
    private Long id;
    private String fileName;
    private String url;
    private String mimeType;
    private Long size;
}
