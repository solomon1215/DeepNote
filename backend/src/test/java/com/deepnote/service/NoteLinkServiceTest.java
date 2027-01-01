package com.deepnote.service;

import com.deepnote.dto.BacklinkDTO;
import com.deepnote.mapper.NoteLinkMapper;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.model.Note;
import com.deepnote.model.NoteLink;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NoteLinkServiceTest {

    @Mock
    private NoteLinkMapper noteLinkMapper;

    @Mock
    private NoteMapper noteMapper;

    @InjectMocks
    private NoteLinkService noteLinkService;

    // ---------- extractTargetIds ----------

    @Test
    void extractTargetIds_parsesDataNoteIdAndSkipsSelf() {
        String html = "<p>a<span data-note-id=\"3\" data-note-label=\"x\">x</span></p>"
                + "<p>b<span data-note-id=\"3\">dup</span><span data-note-id=\"5\">y</span>"
                + "<span data-note-id=\"9\">self</span></p>";
        Set<Long> ids = NoteLinkService.extractTargetIds(html, 9L);
        assertEquals(Set.of(3L, 5L), ids);
    }

    @Test
    void extractTargetIds_emptyOrNullContent() {
        assertTrue(NoteLinkService.extractTargetIds(null, 1L).isEmpty());
        assertTrue(NoteLinkService.extractTargetIds("", 1L).isEmpty());
        assertTrue(NoteLinkService.extractTargetIds("<p>no links</p>", 1L).isEmpty());
    }

    // ---------- syncNoteLinks ----------

    @Test
    void syncNoteLinks_filtersDeletedAndForeignTargets() {
        Note deleted = Note.builder().id(5L).authorId(1L).isDeleted(true).build();
        Note foreign = Note.builder().id(6L).authorId(2L).isDeleted(false).build();
        Note valid = Note.builder().id(7L).authorId(1L).isDeleted(false).build();
        when(noteMapper.findById(5L)).thenReturn(deleted);
        when(noteMapper.findById(6L)).thenReturn(foreign);
        when(noteMapper.findById(7L)).thenReturn(valid);
        when(noteLinkMapper.findBySource(1L)).thenReturn(List.of());

        noteLinkService.syncNoteLinks(1L, 1L, "richtext",
                "<p><span data-note-id=\"5\"></span><span data-note-id=\"6\"></span><span data-note-id=\"7\"></span></p>");

        // 只有 7 满足：存在 + 未删除 + 同作者
        verify(noteLinkMapper).insert(1L, 7L);
        verify(noteLinkMapper, never()).insert(eq(1L), eq(5L));
        verify(noteLinkMapper, never()).insert(eq(1L), eq(6L));
        verify(noteLinkMapper, never()).deleteOne(anyLong(), anyLong());
    }

    @Test
    void syncNoteLinks_diffRemovesStaleAndInsertsNew() {
        Note target3 = Note.builder().id(3L).authorId(1L).isDeleted(false).build();
        when(noteMapper.findById(3L)).thenReturn(target3);
        NoteLink existing = NoteLink.builder().id(10L).sourceNoteId(1L).targetNoteId(2L).build();
        when(noteLinkMapper.findBySource(1L)).thenReturn(List.of(existing));

        // 现有 → 2；新内容 → 3：应删 2 增 3
        noteLinkService.syncNoteLinks(1L, 1L, "richtext",
                "<span data-note-id=\"3\"></span>");

        verify(noteLinkMapper).deleteOne(1L, 2L);
        verify(noteLinkMapper).insert(1L, 3L);
    }

    @Test
    void syncNoteLinks_nonRichtextClearsLinks() {
        NoteLink existing = NoteLink.builder().id(10L).sourceNoteId(1L).targetNoteId(2L).build();
        when(noteLinkMapper.findBySource(1L)).thenReturn(List.of(existing));

        noteLinkService.syncNoteLinks(1L, 1L, "spreadsheet", "{\"cells\":{}}");

        verify(noteLinkMapper).deleteOne(1L, 2L);
        verify(noteMapper, never()).findById(anyLong());
    }

    @Test
    void syncNoteLinks_skipsWhenNoChange() {
        Note target2 = Note.builder().id(2L).authorId(1L).isDeleted(false).build();
        when(noteMapper.findById(2L)).thenReturn(target2);
        NoteLink existing = NoteLink.builder().id(10L).sourceNoteId(1L).targetNoteId(2L).build();
        when(noteLinkMapper.findBySource(1L)).thenReturn(List.of(existing));

        noteLinkService.syncNoteLinks(1L, 1L, "richtext", "<span data-note-id=\"2\"></span>");

        verify(noteLinkMapper, never()).insert(anyLong(), anyLong());
        verify(noteLinkMapper, never()).deleteOne(anyLong(), anyLong());
    }

    // ---------- getBacklinks ----------

    @Test
    void getBacklinks_mapsRowsToDto() {
        Map<String, Object> row = new HashMap<>();
        row.put("id", 7L);
        row.put("title", "来源笔记");
        row.put("note_type", "richtext");
        row.put("snippet", "摘要内容");
        row.put("updated_at", LocalDateTime.of(2027, 1, 1, 8, 0));
        when(noteLinkMapper.findBacklinkRows(1L, 1L)).thenReturn(List.of(row));

        List<BacklinkDTO> result = noteLinkService.getBacklinks(1L, 1L);

        assertEquals(1, result.size());
        assertEquals(7L, result.get(0).getId());
        assertEquals("来源笔记", result.get(0).getTitle());
        assertEquals("richtext", result.get(0).getNoteType());
        assertEquals("摘要内容", result.get(0).getSnippet());
        assertEquals(LocalDateTime.of(2027, 1, 1, 8, 0), result.get(0).getUpdatedAt());
    }

    @Test
    void getBacklinks_emptyList() {
        when(noteLinkMapper.findBacklinkRows(1L, 1L)).thenReturn(List.of());
        assertTrue(noteLinkService.getBacklinks(1L, 1L).isEmpty());
    }
}
