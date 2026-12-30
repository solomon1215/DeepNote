package com.fullnotebook.ai;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.NoteDTO;
import com.fullnotebook.service.NoteService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.stream.Collectors;

@Slf4j
@Component
public class NoteAiTools {

    private final NoteService noteService;

    public NoteAiTools(NoteService noteService) {
        this.noteService = noteService;
    }

    @Tool(description = "为用户创建一个新笔记。当用户要求创建笔记、写日记、记录想法、写文章等需要生成笔记内容时调用此工具。" +
            "请根据用户的原始内容，美化为结构化的HTML格式，添加合适的标题和排版。")
    public String createNote(
            @ToolParam(description = "笔记标题，根据用户内容生成一个简洁的标题") String title,
            @ToolParam(description = "笔记内容，HTML格式，需要根据用户原始内容进行美化和结构化排版") String content,
            @ToolParam(description = "标签名称，多个用逗号分隔，根据内容自动推断合适的标签", required = false) String tags,
            ToolContext toolContext) {
        Long userId = getUserId(toolContext);
        log.info("[Tool调用] createNote | userId={} | title={} | tags={}", userId, title, tags);
        log.debug("[Tool调用] createNote | content={}", content);

        Map<String, Object> startEvent = new HashMap<>();
        startEvent.put("tool", "createNote");
        startEvent.put("phase", "start");
        startEvent.put("detail", title == null ? "创建笔记" : "创建笔记《" + title + "》");
        emitToolEvent(toolContext, startEvent);

        NoteDTO dto = new NoteDTO();
        dto.setTitle(title);
        dto.setContent(content);
        dto.setNoteType("richtext");

        if (tags != null && !tags.isBlank()) {
            List<NoteDTO.TagDTO> tagDtos = Arrays.stream(tags.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .map(name -> {
                        NoteDTO.TagDTO tagDto = new NoteDTO.TagDTO();
                        tagDto.setName(name);
                        return tagDto;
                    })
                    .collect(Collectors.toList());
            dto.setTags(tagDtos);
        } else {
            dto.setTags(new ArrayList<>());
        }

        NoteDTO result = noteService.createNote(userId, dto);
        log.info("[Tool结果] createNote | 笔记创建成功 | noteId={} | title={}", result.getId(), result.getTitle());

        Map<String, Object> resultEvent = new HashMap<>();
        resultEvent.put("tool", "createNote");
        resultEvent.put("phase", "result");
        resultEvent.put("noteId", result.getId());
        resultEvent.put("title", result.getTitle());
        resultEvent.put("detail", "创建成功");
        emitToolEvent(toolContext, resultEvent);

        return "笔记创建成功，笔记ID: " + result.getId() + "，标题: " + result.getTitle();
    }

    @Tool(description = "搜索用户的笔记（仅返回标题和摘要预览）。需要查看某篇笔记的完整内容时，请使用 getNoteDetail 工具。")
    public List<Map<String, Object>> searchNotes(
            @ToolParam(description = "搜索关键词") String keyword,
            ToolContext toolContext) {
        Long userId = getUserId(toolContext);
        log.info("[Tool调用] searchNotes | userId={} | keyword={}", userId, keyword);

        emitToolEvent(toolContext, Map.of("tool", "searchNotes", "phase", "start", "detail", "搜索：" + keyword));

        List<NoteDTO> results = noteService.searchNotes(userId, keyword, 1, 50).getItems();
        log.info("[Tool结果] searchNotes | 找到 {} 条笔记", results.size());

        emitToolEvent(toolContext, Map.of("tool", "searchNotes", "phase", "result", "detail", "找到 " + results.size() + " 条笔记"));

        return results.stream().map(this::toSummary).collect(Collectors.toList());
    }

    @Tool(description = "获取用户最近更新的笔记列表（最多返回最近 50 条，仅包含标题和摘要预览）。需要查看某篇笔记的完整内容时，请使用 getNoteDetail 工具。")
    public List<Map<String, Object>> listNotes(ToolContext toolContext) {
        Long userId = getUserId(toolContext);
        log.info("[Tool调用] listNotes | userId={}", userId);

        emitToolEvent(toolContext, Map.of("tool", "listNotes", "phase", "start"));

        List<NoteDTO> results = noteService.getNotesPage(userId, 1, 50).getItems();
        log.info("[Tool结果] listNotes | 共 {} 条笔记", results.size());

        emitToolEvent(toolContext, Map.of("tool", "listNotes", "phase", "result", "detail", "共 " + results.size() + " 条笔记"));

        return results.stream().map(this::toSummary).collect(Collectors.toList());
    }

    @Tool(description = "获取一篇笔记的完整内容（含HTML全文）。当需要基于某篇笔记的完整内容进行总结、分析、润色或回答问题时调用此工具。")
    public Object getNoteDetail(
            @ToolParam(description = "笔记ID") Long noteId,
            ToolContext toolContext) {
        Long userId = getUserId(toolContext);
        log.info("[Tool调用] getNoteDetail | userId={} | noteId={}", userId, noteId);

        emitToolEvent(toolContext, Map.of("tool", "getNoteDetail", "phase", "start", "detail", "查看笔记全文"));

        String denied = checkAccess(noteId, userId);
        if (denied != null) {
            log.warn("[Tool结果] getNoteDetail | {}", denied);
            return denied;
        }

        NoteDTO note = noteService.getNote(noteId, userId);
        if (note == null) {
            return "笔记 " + noteId + " 不存在";
        }

        emitToolEvent(toolContext, Map.of("tool", "getNoteDetail", "phase", "result", "detail", "已获取《" + note.getTitle() + "》"));
        log.info("[Tool结果] getNoteDetail | 已获取笔记 | noteId={} | title={}", noteId, note.getTitle());
        return note;
    }

    @Tool(description = "为用户的笔记生成修改建议（不会直接修改笔记）。当用户要求修改、润色、改写、优化、精简某篇笔记时调用此工具。" +
            "生成的建议会以卡片形式展示给用户，只有用户确认应用后才会真正修改笔记。")
    public String proposeNoteUpdate(
            @ToolParam(description = "要修改的笔记ID") Long noteId,
            @ToolParam(description = "修改后的完整标题") String title,
            @ToolParam(description = "修改后的完整内容，HTML格式") String content,
            @ToolParam(description = "修改说明，用一句话简述做了哪些改动", required = false) String summary,
            ToolContext toolContext) {
        Long userId = getUserId(toolContext);
        log.info("[Tool调用] proposeNoteUpdate | userId={} | noteId={} | summary={}", userId, noteId, summary);

        emitToolEvent(toolContext, Map.of("tool", "proposeNoteUpdate", "phase", "start", "detail", "生成修改建议"));

        String denied = checkAccess(noteId, userId);
        if (denied != null) {
            log.warn("[Tool结果] proposeNoteUpdate | {}", denied);
            return denied;
        }

        Map<String, Object> proposalEvent = new HashMap<>();
        proposalEvent.put("tool", "proposeNoteUpdate");
        proposalEvent.put("phase", "proposal");
        proposalEvent.put("noteId", noteId);
        proposalEvent.put("title", title);
        proposalEvent.put("content", content);
        proposalEvent.put("summary", summary == null ? "" : summary);
        emitToolEvent(toolContext, proposalEvent);

        log.info("[Tool结果] proposeNoteUpdate | 建议已生成 | noteId={}", noteId);
        return "修改建议已生成并展示给用户，等待用户确认。请提醒用户在聊天中查看建议卡片，选择应用或放弃。不要重复生成建议。";
    }

    @Tool(description = "删除一个笔记（移入回收站）。", returnDirect = true)
    public String deleteNote(
            @ToolParam(description = "要删除的笔记ID") Long noteId,
            ToolContext toolContext) {
        Long userId = getUserId(toolContext);
        log.info("[Tool调用] deleteNote | userId={} | noteId={}", userId, noteId);

        String denied = checkAccess(noteId, userId);
        if (denied != null) {
            log.warn("[Tool结果] deleteNote | {}", denied);
            return denied;
        }

        emitToolEvent(toolContext, Map.of("tool", "deleteNote", "phase", "start", "detail", "删除笔记 " + noteId));

        noteService.deleteNote(noteId, userId);
        log.info("[Tool结果] deleteNote | 笔记 {} 已移入回收站", noteId);
        return "笔记 " + noteId + " 已移入回收站";
    }

    @Tool(description = "收藏或取消收藏一个笔记。", returnDirect = true)
    public NoteDTO toggleFavorite(
            @ToolParam(description = "笔记ID") Long noteId,
            ToolContext toolContext) {
        Long userId = getUserId(toolContext);
        log.info("[Tool调用] toggleFavorite | userId={} | noteId={}", userId, noteId);

        String denied = checkAccess(noteId, userId);
        if (denied != null) {
            log.warn("[Tool结果] toggleFavorite | {}", denied);
            NoteDTO deniedDto = new NoteDTO();
            deniedDto.setId(noteId);
            deniedDto.setTitle(denied);
            return deniedDto;
        }

        emitToolEvent(toolContext, Map.of("tool", "toggleFavorite", "phase", "start", "detail", "更新收藏状态"));

        NoteDTO result = noteService.toggleFavorite(noteId, userId);
        log.info("[Tool结果] toggleFavorite | noteId={} | isFavorite={}", noteId, result.getIsFavorite());
        return result;
    }

    private Long getUserId(ToolContext toolContext) {
        return (Long) toolContext.getContext().get("userId");
    }

    /**
     * 权限门：校验用户是笔记作者或协作者，否则返回拒绝信息
     */
    private String checkAccess(Long noteId, Long userId) {
        try {
            noteService.assertCanRead(noteId, userId);
            return null;
        } catch (AppException e) {
            return "无权访问笔记 " + noteId + "（笔记不存在或没有权限）";
        }
    }

    @SuppressWarnings("unchecked")
    private void emitToolEvent(ToolContext toolContext, Map<String, Object> event) {
        Object sink = toolContext.getContext().get("toolEventSink");
        if (sink instanceof Consumer) {
            try {
                ((Consumer<Map<String, Object>>) sink).accept(event);
            } catch (Exception e) {
                log.warn("[Tool事件] 推送失败", e);
            }
        }
    }

    /**
     * 裁剪笔记为摘要，避免完整内容撑爆模型上下文
     */
    private Map<String, Object> toSummary(NoteDTO note) {
        Map<String, Object> summary = new HashMap<>();
        summary.put("id", note.getId());
        summary.put("title", note.getTitle());
        summary.put("tags", note.getTags() == null ? List.of()
                : note.getTags().stream().map(NoteDTO.TagDTO::getName).collect(Collectors.toList()));
        summary.put("updatedAt", note.getUpdatedAt() == null ? "" : note.getUpdatedAt().toString());
        // 列表/搜索结果仅返回 snippet（不查完整 content），详情兜底走 toPreview
        summary.put("preview", note.getSnippet() != null
                ? note.getSnippet()
                : toPreview(note.getContent(), 150));
        return summary;
    }

    private String toPreview(String html, int maxLen) {
        if (html == null || html.isBlank()) {
            return "";
        }
        String text = html.replaceAll("<[^>]*>", " ").replaceAll("\\s+", " ").trim();
        return text.length() <= maxLen ? text : text.substring(0, maxLen) + "...";
    }
}
