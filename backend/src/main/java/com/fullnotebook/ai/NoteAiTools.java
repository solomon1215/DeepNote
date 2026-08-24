package com.fullnotebook.ai;

import com.fullnotebook.dto.NoteDTO;
import com.fullnotebook.service.NoteService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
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
        Long userId = (Long) toolContext.getContext().get("userId");
        log.info("[Tool调用] createNote | userId={} | title={} | tags={}", userId, title, tags);
        log.debug("[Tool调用] createNote | content={}", content);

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
        return "笔记创建成功，笔记ID: " + result.getId() + "，标题: " + result.getTitle();
    }

    @Tool(description = "搜索用户的笔记。根据关键词搜索用户的笔记列表。返回搜索结果供你参考。")
    public List<NoteDTO> searchNotes(
            @ToolParam(description = "搜索关键词") String keyword,
            ToolContext toolContext) {
        Long userId = (Long) toolContext.getContext().get("userId");
        log.info("[Tool调用] searchNotes | userId={} | keyword={}", userId, keyword);

        List<NoteDTO> results = noteService.searchNotes(userId, keyword);
        log.info("[Tool结果] searchNotes | 找到 {} 条笔记", results.size());
        return results;
    }

    @Tool(description = "获取用户的所有笔记列表。返回笔记列表供你参考。")
    public List<NoteDTO> listNotes(ToolContext toolContext) {
        Long userId = (Long) toolContext.getContext().get("userId");
        log.info("[Tool调用] listNotes | userId={}", userId);

        List<NoteDTO> results = noteService.getNotes(userId);
        log.info("[Tool结果] listNotes | 共 {} 条笔记", results.size());
        return results;
    }

    @Tool(description = "删除一个笔记（移入回收站）。", returnDirect = true)
    public String deleteNote(
            @ToolParam(description = "要删除的笔记ID") Long noteId,
            ToolContext toolContext) {
        Long userId = (Long) toolContext.getContext().get("userId");
        log.info("[Tool调用] deleteNote | userId={} | noteId={}", userId, noteId);

        noteService.deleteNote(noteId);
        log.info("[Tool结果] deleteNote | 笔记 {} 已移入回收站", noteId);
        return "笔记 " + noteId + " 已移入回收站";
    }

    @Tool(description = "收藏或取消收藏一个笔记。", returnDirect = true)
    public NoteDTO toggleFavorite(
            @ToolParam(description = "笔记ID") Long noteId,
            ToolContext toolContext) {
        Long userId = (Long) toolContext.getContext().get("userId");
        log.info("[Tool调用] toggleFavorite | userId={} | noteId={}", userId, noteId);

        NoteDTO result = noteService.toggleFavorite(noteId);
        log.info("[Tool结果] toggleFavorite | noteId={} | isFavorite={}", noteId, result.getIsFavorite());
        return result;
    }
}
