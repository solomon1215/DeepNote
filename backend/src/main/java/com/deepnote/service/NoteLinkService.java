package com.deepnote.service;

import com.deepnote.dto.BacklinkDTO;
import com.deepnote.mapper.NoteLinkMapper;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.model.Note;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 双向链接索引：从富文本 HTML 中提取 noteLink 节点（data-note-id），
 * 与 note_links 表差量同步；反链查询走 target 侧索引。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NoteLinkService {

    /** Tiptap noteLink 节点渲染出的属性标记 */
    private static final Pattern DATA_NOTE_ID = Pattern.compile("data-note-id=\"(\\d+)\"");

    private final NoteLinkMapper noteLinkMapper;
    private final NoteMapper noteMapper;

    /** 从富文本 HTML 提取目标笔记 ID 集合（不含自身，去重） */
    public static Set<Long> extractTargetIds(String contentHtml, Long selfId) {
        Set<Long> ids = new HashSet<>();
        if (contentHtml == null || contentHtml.isEmpty()) {
            return ids;
        }
        Matcher m = DATA_NOTE_ID.matcher(contentHtml);
        while (m.find()) {
            Long id = Long.parseLong(m.group(1));
            if (!id.equals(selfId)) {
                ids.add(id);
            }
        }
        return ids;
    }

    /**
     * 保存笔记后同步链接索引：只保留仍存在、未删除、与来源同作者的目标；
     * 与已有关系做差量增删。非富文本内容清空链接。
     */
    @Transactional
    public void syncNoteLinks(Long sourceId, Long authorId, String noteType, String contentHtml) {
        Set<Long> targets;
        if ("richtext".equals(noteType) && contentHtml != null && contentHtml.contains("data-note-id")) {
            targets = extractTargetIds(contentHtml, sourceId).stream()
                    .filter(id -> {
                        Note target = noteMapper.findById(id);
                        return target != null && !Boolean.TRUE.equals(target.getIsDeleted())
                                && authorId.equals(target.getAuthorId());
                    })
                    .collect(Collectors.toSet());
        } else {
            targets = Set.of();
        }

        Set<Long> existing = noteLinkMapper.findBySource(sourceId).stream()
                .map(l -> l.getTargetNoteId())
                .collect(Collectors.toSet());

        int added = 0;
        int removed = 0;
        for (Long id : targets) {
            if (!existing.contains(id)) {
                noteLinkMapper.insert(sourceId, id);
                added++;
            }
        }
        for (Long id : existing) {
            if (!targets.contains(id)) {
                noteLinkMapper.deleteOne(sourceId, id);
                removed++;
            }
        }
        if (added + removed > 0) {
            log.info("note links synced: source={}, +{} -{}", sourceId, added, removed);
        }
    }

    /** 反向链接列表：调用者须对目标笔记有读权限（由 Controller 保证），只返回同作者未删除的来源笔记 */
    public List<BacklinkDTO> getBacklinks(Long targetId, Long authorId) {
        List<Map<String, Object>> rows = noteLinkMapper.findBacklinkRows(targetId, authorId);
        return rows.stream().map(row -> {
            LocalDateTime updatedAt = toLocalDateTime(row.get("updated_at"));
            return new BacklinkDTO(
                    ((Number) row.get("id")).longValue(),
                    (String) row.get("title"),
                    (String) row.get("note_type"),
                    (String) row.get("snippet"),
                    updatedAt
            );
        }).collect(Collectors.toList());
    }

    private static LocalDateTime toLocalDateTime(Object value) {
        if (value == null) return null;
        if (value instanceof LocalDateTime ldt) return ldt;
        if (value instanceof Date date) return date.toInstant().atZone(ZoneId.systemDefault()).toLocalDateTime();
        return null;
    }
}
