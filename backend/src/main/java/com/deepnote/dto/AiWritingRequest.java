package com.deepnote.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;

@Data
@Schema(description = "编辑页 AI 写作请求")
public class AiWritingRequest {

    @Schema(description = "动作：polish/expand/shorten/continue/translate/list/summarize/outline/proofread/title/tone/diagnose/custom", example = "polish")
    private String action = "polish";

    @Schema(description = "选中的文本（纯文本）")
    private String selection;

    @Schema(description = "自定义指令（action=custom 时必填）")
    private String instruction;

    @Schema(description = "翻译目标语言（action=translate 时使用）")
    private String targetLang;

    @Schema(description = "目标语气风格（action=tone 时使用，如：正式、简洁、学术、轻松、友好）")
    private String tone;

    @Schema(description = "界面语言：zh 或 en")
    private String lang = "zh";

    @Schema(description = "是否自动参考账号内其他相关笔记")
    private Boolean useReferences = true;

    @Schema(description = "手动指定的参考笔记 ID 列表")
    private List<Long> referenceNoteIds;

    @Schema(description = "当前笔记上下文")
    private AiChatRequest.CurrentNoteDTO currentNote;
}
