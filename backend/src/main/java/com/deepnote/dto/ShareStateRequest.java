package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(description = "公开分享开关请求")
public class ShareStateRequest {

    @Schema(description = "是否开启公开分享链接", example = "true")
    private Boolean enabled;
}
