package com.deepnote.ai;

import com.deepnote.dto.AiWritingRequest;
import com.deepnote.dto.AiWritingResponse;
import com.deepnote.dto.NoteDTO;
import com.deepnote.dto.PageResult;
import com.deepnote.service.NoteService;
import com.deepnote.util.PlainTextExtractor;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 编辑页 AI 写作扩展：基于当前笔记与账号内其他相关笔记进行改写或写作诊断。
 * 参考笔记检索完全复用 NoteService 的权限过滤路径，不会跨用户泄露内容。
 * 提供同步与流式两条调用路径，非诊断动作统一输出可插入 Tiptap 的 HTML 片段。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AiWritingService {

    private static final int MAX_REFERENCES = 3;
    private static final int MAX_REF_CHARS = 1200;
    private static final int MAX_NOTE_CHARS = 3000;
    private static final int MAX_SELECTION_CHARS = 2000;
    private static final int MAX_ISSUES = 8;
    private static final Set<String> ACTIONS = Set.of(
            "polish", "expand", "shorten", "continue", "translate", "list",
            "summarize", "outline", "proofread", "title", "tone", "diagnose", "custom");

    private final ChatClient.Builder chatClientBuilder;
    private final NoteService noteService;
    private final ObjectMapper objectMapper;

    /** 一次写作请求的已就绪上下文，供同步与流式入口共用 */
    public record Prepared(
            String action,
            boolean english,
            List<AiWritingResponse.Reference> references,
            String systemPrompt,
            String userPrompt) {
    }

    /** 同步调用（兼容旧接口与单测） */
    public AiWritingResponse write(Long userId, AiWritingRequest request) {
        Prepared p = prepare(userId, request);
        String raw = chatClientBuilder.build().prompt()
                .system(p.systemPrompt())
                .user(p.userPrompt())
                .call()
                .content();
        return finalize(p, raw == null ? "" : raw, request.getLang());
    }

    /** 组装参考笔记与提示词，不做模型调用 */
    public Prepared prepare(Long userId, AiWritingRequest request) {
        String action = normalizeAction(request.getAction());
        boolean english = "en".equalsIgnoreCase(request.getLang());
        String currentTitle = safe(request.getCurrentNote() == null ? "" : request.getCurrentNote().getTitle());
        String currentHtml = safe(request.getCurrentNote() == null ? "" : request.getCurrentNote().getContent());
        String currentPlain = truncate(PlainTextExtractor.extract("richtext", currentHtml), MAX_NOTE_CHARS);
        String selection = truncate(safe(request.getSelection()), MAX_SELECTION_CHARS);

        List<AiWritingResponse.Reference> references = collectReferences(userId, request, currentTitle, selection, currentPlain);
        String contextBlock = buildReferenceBlock(references);
        String systemPrompt = buildSystemPrompt(action, english, request, references);
        String userPrompt = buildUserPrompt(action, english, currentTitle, currentPlain, selection, contextBlock, request);
        return new Prepared(action, english, references, systemPrompt, userPrompt);
    }

    /** 逐 token 流式输出 */
    public Flux<String> stream(Prepared prepared) {
        return chatClientBuilder.build().prompt()
                .system(prepared.systemPrompt())
                .user(prepared.userPrompt())
                .stream()
                .content();
    }

    /** 将模型完整输出解析为响应（诊断 JSON / 富文本 HTML / 纯文本标题） */
    public AiWritingResponse finalize(Prepared prepared, String output, String lang) {
        String cleaned = stripCodeFence(safe(output).trim());
        AiWritingResponse response = new AiWritingResponse();
        response.setAction(prepared.action());
        response.setReferences(prepared.references());
        if ("diagnose".equals(prepared.action())) {
            parseDiagnosis(cleaned, "en".equalsIgnoreCase(lang), response);
        } else {
            response.setResult("title".equals(prepared.action()) ? stripHtmlTags(cleaned) : normalizeHtml(cleaned));
        }
        return response;
    }

    private String normalizeAction(String action) {
        if (action == null || action.isBlank()) return "polish";
        String a = action.trim().toLowerCase(Locale.ROOT);
        return ACTIONS.contains(a) ? a : "polish";
    }

    private List<AiWritingResponse.Reference> collectReferences(
            Long userId, AiWritingRequest request, String currentTitle, String selection, String currentPlain) {
        Long currentNoteId = request.getCurrentNote() == null ? null : request.getCurrentNote().getId();
        List<Long> candidateIds = new ArrayList<>();
        Set<Long> seen = new HashSet<>();
        if (currentNoteId != null) seen.add(currentNoteId);

        // 1. 用户手动勾选的参考笔记
        if (request.getReferenceNoteIds() != null) {
            for (Long id : request.getReferenceNoteIds()) {
                if (id == null || !seen.add(id)) continue;
                candidateIds.add(id);
                if (candidateIds.size() >= MAX_REFERENCES) break;
            }
        }

        if (Boolean.TRUE.equals(request.getUseReferences()) && candidateIds.size() < MAX_REFERENCES) {
            // 2. 根据标题/选区关键词自动检索相关笔记（复用已建 ngram 全文索引的搜索）
            for (String keyword : extractKeywords(currentTitle, selection, currentPlain)) {
                PageResult<NoteDTO> found = noteService.searchNotes(userId, keyword, 1, 6);
                for (NoteDTO note : found.getItems()) {
                    if (note.getId() == null || !seen.add(note.getId())) continue;
                    candidateIds.add(note.getId());
                    if (candidateIds.size() >= MAX_REFERENCES) break;
                }
                if (candidateIds.size() >= MAX_REFERENCES) break;
            }

            // 3. 关键词无命中时，用最近更新的笔记作为写作背景
            if (candidateIds.isEmpty()) {
                PageResult<NoteDTO> recent = noteService.getNotesPage(userId, 1, 6);
                for (NoteDTO note : recent.getItems()) {
                    if (note.getId() == null || !seen.add(note.getId())) continue;
                    candidateIds.add(note.getId());
                    if (candidateIds.size() >= MAX_REFERENCES) break;
                }
            }
        }

        // 统一按主键读取全文并完成读权限校验（限制最多 3 篇）
        List<AiWritingResponse.Reference> refs = new ArrayList<>();
        for (Long id : candidateIds) {
            NoteDTO note = noteService.findReadableNote(id, userId);
            if (note != null) refs.add(toReference(note));
        }
        return refs;
    }

    private List<String> extractKeywords(String title, String selection, String currentPlain) {
        List<String> keywords = new ArrayList<>();
        addKeywordParts(keywords, selection.isEmpty() ? title : selection);
        addKeywordParts(keywords, title);
        if (keywords.isEmpty()) addKeywordParts(keywords, currentPlain);
        return keywords;
    }

    private void addKeywordParts(List<String> out, String text) {
        if (text == null || text.isBlank()) return;
        for (String part : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
            if (part.length() < 2 || part.length() > 14 || out.contains(part)) continue;
            out.add(part);
            if (out.size() >= 3) return;
        }
    }

    private AiWritingResponse.Reference toReference(NoteDTO note) {
        String plain = note.getContent() != null && !note.getContent().isBlank()
                ? PlainTextExtractor.extract(note.getNoteType(), note.getContent())
                : safe(note.getSnippet());
        AiWritingResponse.Reference ref = new AiWritingResponse.Reference();
        ref.setNoteId(note.getId());
        ref.setTitle(note.getTitle());
        ref.setExcerpt(truncate(plain, MAX_REF_CHARS));
        return ref;
    }

    private String buildReferenceBlock(List<AiWritingResponse.Reference> refs) {
        if (refs.isEmpty()) return "（没有找到可引用的其他笔记）";
        StringBuilder sb = new StringBuilder();
        for (AiWritingResponse.Reference ref : refs) {
            sb.append("\n--- 参考笔记 ID=").append(ref.getNoteId())
                    .append(" 标题=《").append(safe(ref.getTitle())).append("》 ---\n")
                    .append(safe(ref.getExcerpt())).append('\n');
        }
        return sb.toString();
    }

    private String buildSystemPrompt(String action, boolean english, AiWritingRequest request,
                                     List<AiWritingResponse.Reference> refs) {
        String lang = english ? "English" : "简体中文";
        String base = """
                你是 DeepNote 编辑页内的 AI 写作助手。用户正在编辑一篇笔记，你可参考其账号内其他相关笔记来辅助写作。
                规则：
                1. 输出语言使用 %s（除非用户明确要求翻译为其他语言）。
                2. 只能依据提供的笔记内容，不要编造未提供的事实或来源。
                3. 参考笔记仅作背景与素材；相关时自然吸收其信息，不要生硬照抄。
                """ .formatted(lang);

        StringBuilder sb = new StringBuilder(base);
        String htmlRule = "只输出正文 HTML 片段（可用 <p>、<ul><li>、<ol><li>、<strong>、<em>、<h3>、<blockquote>、<code>），"
                + "不要 <html>/<body> 外壳、不要 Markdown 语法或代码围栏、不要任何解释。\n";
        switch (action) {
            case "expand" -> sb.append("任务：对用户选中的段落进行扩写，补充论据、细节与过渡，保持原有风格。").append(htmlRule);
            case "shorten" -> sb.append("任务：精简用户选中的段落，保留核心观点，删除冗余。").append(htmlRule);
            case "continue" -> sb.append("任务：接着用户选中的段落（若未选中则接着当前笔记末尾）自然续写 1-2 段，保持一致语气。只输出续写的新内容，不要重复原文。").append(htmlRule);
            case "translate" -> sb.append("任务：将用户选中的段落（若未选中则当前笔记正文）翻译为 ")
                    .append(safe(request.getTargetLang()).isEmpty() ? (english ? "简体中文" : "English") : safe(request.getTargetLang()))
                    .append("。只输出译文。").append(htmlRule);
            case "list" -> sb.append("任务：把用户选中的段落改写成结构清晰的列表，提炼要点、不遗漏关键信息；"
                    + "必须使用 <ul><li>...</li></ul> 或 <ol><li>...</li></ol> 结构，每行一项。").append(htmlRule);
            case "summarize" -> sb.append("任务：为当前笔记（或用户选中文本）提炼 2-4 句核心结论，突出关键观点与可行动信息。").append(htmlRule);
            case "outline" -> sb.append("任务：根据当前笔记（或用户选中文本）生成层级大纲，用 <h3> 表示章节、<ul><li> 表示要点，保持原文顺序。").append(htmlRule);
            case "proofread" -> sb.append("任务：校对当前笔记（或用户选中文本），改正错别字、语病、标点与不一致表述，只输出修订后的完整正文，不要逐条批改说明。").append(htmlRule);
            case "title" -> sb.append("任务：根据当前笔记（或用户选中文本）生成一个简洁、准确的标题（不超过 30 字）。只输出标题纯文本，不要引号、HTML 标签、Markdown 或解释。\n");
            case "tone" -> sb.append("任务：将用户选中的段落（若未选中则当前笔记正文）改写为 ")
                    .append(safe(request.getTone()).isEmpty() ? "更正式" : truncate(safe(request.getTone()), 40))
                    .append(" 的语气，保持原意与关键信息。").append(htmlRule);
            case "custom" -> sb.append("任务：按用户的自定义指令处理选中文本（若未选中则处理当前笔记）。")
                    .append("自定义指令：").append(truncate(safe(request.getInstruction()), 500)).append("\n")
                    .append(htmlRule);
            case "diagnose" -> sb.append("""
                    任务：对照当前笔记与参考笔记，找出写作中值得关注的问题（信息矛盾、事实不一致、遗漏的关键点、结构或表达问题、可补充的相关素材）。
                    必须只输出一个严格合法的 JSON 对象，不要任何前后说明或代码围栏，格式为：
                    {"summary":"一句话总体评价","issues":[{"title":"简短问题标题","severity":"高|中|低","detail":"具体问题说明","suggestion":"可执行的修改建议","noteIds":[参考笔记ID数字]}]}
                    最多给出 8 条问题；若没有明显问题，issues 返回空数组；noteIds 只能填写下方参考笔记中出现过的 ID。
                    """).append('\n');
            default -> sb.append("任务：润色用户选中的段落（若未选中则润色当前笔记正文），改善表达、逻辑与流畅度，不改变原意。").append(htmlRule);
        }
        if (!refs.isEmpty()) {
            sb.append("可用参考笔记 ID 列表：")
                    .append(refs.stream().map(r -> String.valueOf(r.getNoteId())).reduce((a, b) -> a + ", " + b).orElse(""))
                    .append('\n');
        }
        return sb.toString();
    }

    private String buildUserPrompt(String action, boolean english, String currentTitle,
                                   String currentPlain, String selection, String contextBlock, AiWritingRequest request) {
        StringBuilder sb = new StringBuilder();
        sb.append("当前笔记标题：").append(currentTitle.isEmpty() ? "（无标题）" : currentTitle).append('\n');
        sb.append("当前笔记正文：\n").append(currentPlain.isEmpty() ? "（空）" : currentPlain).append('\n');
        if (!selection.isEmpty()) {
            sb.append("用户选中的文本：\n").append(selection).append('\n');
        } else if (!"diagnose".equals(action)) {
            sb.append("（用户未选中文本，请直接处理当前笔记正文）\n");
        }
        sb.append("其他相关笔记：").append(contextBlock).append('\n');
        if ("custom".equals(action) && !safe(request.getInstruction()).isEmpty()) {
            sb.append("用户自定义要求：").append(safe(request.getInstruction())).append('\n');
        }
        if (english) sb.append("Respond in English.\n");
        return sb.toString();
    }

    private void parseDiagnosis(String output, boolean english, AiWritingResponse response) {
        try {
            String json = extractJsonObject(output);
            JsonNode root = objectMapper.readTree(json);
            JsonNode summary = root.get("summary");
            response.setResult(summary != null && !summary.isNull() ? summary.asText() : "");
            List<AiWritingResponse.Issue> issues = new ArrayList<>();
            JsonNode arr = root.get("issues");
            if (arr != null && arr.isArray()) {
                for (JsonNode node : arr) {
                    if (issues.size() >= MAX_ISSUES) break;
                    AiWritingResponse.Issue issue = new AiWritingResponse.Issue();
                    issue.setTitle(textOf(node, "title"));
                    issue.setSeverity(textOf(node, "severity"));
                    issue.setDetail(textOf(node, "detail"));
                    issue.setSuggestion(textOf(node, "suggestion"));
                    List<Long> ids = new ArrayList<>();
                    JsonNode idArr = node.get("noteIds");
                    if (idArr != null && idArr.isArray()) {
                        for (JsonNode idNode : idArr) {
                            if (idNode.canConvertToLong()) ids.add(idNode.asLong());
                        }
                    }
                    issue.setNoteIds(ids);
                    issues.add(issue);
                }
            }
            response.setIssues(issues);
        } catch (Exception ex) {
            log.warn("[AI写作诊断] JSON 解析失败，降级为原文展示: {}", ex.getMessage());
            AiWritingResponse.Issue fallback = new AiWritingResponse.Issue();
            fallback.setTitle(english ? "Diagnosis output" : "诊断结果");
            fallback.setSeverity("中");
            fallback.setDetail(output);
            response.setResult(output);
            response.setIssues(List.of(fallback));
        }
    }

    private String textOf(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v != null && !v.isNull() ? v.asText() : "";
    }

    private String extractJsonObject(String output) {
        String cleaned = stripCodeFence(output);
        int start = cleaned.indexOf('{');
        int end = cleaned.lastIndexOf('}');
        if (start >= 0 && end > start) return cleaned.substring(start, end + 1);
        return cleaned;
    }

    private String stripCodeFence(String text) {
        return safe(text).replaceFirst("^```(?:json|html|markdown|text)?\\s*", "")
                .replaceFirst("\\s*```$", "").trim();
    }

    /** 去掉模型偶发附加的整页外壳；若模型仍返回 Markdown/纯文本，转成安全 HTML 段落与列表 */
    private String normalizeHtml(String text) {
        String s = stripCodeFence(text)
                .replaceFirst("(?is)^\\s*<!doctype html>\\s*", "")
                .replaceFirst("(?is)^\\s*<html[^>]*>\\s*", "")
                .replaceFirst("(?is)\\s*</html>\\s*$", "")
                .replaceFirst("(?is)^\\s*<body[^>]*>\\s*", "")
                .replaceFirst("(?is)\\s*</body>\\s*$", "")
                .trim();
        if (s.contains("<")) return s;
        return plainTextToHtml(s);
    }

    private String plainTextToHtml(String text) {
        String[] lines = text.split("\\r?\\n");
        StringBuilder out = new StringBuilder();
        String listType = null;
        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()) {
                closeList(out, listType);
                listType = null;
                continue;
            }
            String type = null;
            String item = trimmed;
            if (trimmed.matches("^[-*+]\\s+.*")) {
                type = "ul";
                item = trimmed.replaceFirst("^[-*+]\\s+", "");
            } else if (trimmed.matches("^\\d+[.)]\\s+.*")) {
                type = "ol";
                item = trimmed.replaceFirst("^\\d+[.)]\\s+", "");
            }
            if (type != null) {
                if (!type.equals(listType)) {
                    closeList(out, listType);
                    out.append('<').append(type).append('>');
                    listType = type;
                }
                out.append("<li>").append(escapeHtml(item)).append("</li>");
            } else {
                closeList(out, listType);
                listType = null;
                out.append("<p>").append(escapeHtml(trimmed)).append("</p>");
            }
        }
        closeList(out, listType);
        return out.toString();
    }

    private void closeList(StringBuilder out, String listType) {
        if (listType != null) out.append("</").append(listType).append('>');
    }

    private String escapeHtml(String s) {
        return safe(s).replace("&", "&amp;").replace("<", "&lt;")
                .replace(">", "&gt;").replace("\"", "&quot;");
    }

    private String stripHtmlTags(String s) {
        return safe(s).replaceAll("<[^>]*>", "").replace("&amp;", "&")
                .replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").trim();
    }

    private String safe(String value) {
        return value == null ? "" : value;
    }

    private String truncate(String value, int maxChars) {
        String s = safe(value);
        return s.length() <= maxChars ? s : s.substring(0, maxChars);
    }
}
