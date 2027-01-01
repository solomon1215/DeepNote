package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;

@Data
@Schema(description = "编辑页 AI 写作响应")
public class AiWritingResponse {

    @Schema(description = "动作")
    private String action;

    @Schema(description = "改写结果文本（诊断类为摘要）")
    private String result;

    @Schema(description = "诊断问题列表（仅 action=diagnose）")
    private List<Issue> issues;

    @Schema(description = "实际参考的其他笔记")
    private List<Reference> references;

    @Data
    @Schema(description = "写作问题")
    public static class Issue {
        private String title;
        private String severity;
        private String detail;
        private String suggestion;
        private List<Long> noteIds;
    }

    @Data
    @Schema(description = "参考笔记")
    public static class Reference {
        private Long noteId;
        private String title;
        private String excerpt;
    }
}
