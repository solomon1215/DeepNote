package com.fullnotebook.ai;

import com.fullnotebook.dto.NoteDTO;
import com.fullnotebook.dto.PageResult;
import com.fullnotebook.service.NoteService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.ai.chat.model.ToolContext;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NoteAiToolsTest {

    @Mock
    private NoteService noteService;

    @Mock
    private ToolContext toolContext;

    @InjectMocks
    private NoteAiTools noteAiTools;

    @Test
    void searchNotes_usesSnippetWhenContentIsAbsent() {
        when(toolContext.getContext()).thenReturn(Map.of("userId", 1L));
        NoteDTO row = new NoteDTO();
        row.setId(10L);
        row.setTitle("量子计算");
        row.setSnippet("量子计算是信息科学的前沿方向");
        when(noteService.searchNotes(1L, "量子", 1, 50)).thenReturn(PageResult.of(List.of(row), 1, 1, 50));

        List<Map<String, Object>> result = noteAiTools.searchNotes("量子", toolContext);

        assertEquals(1, result.size());
        assertEquals("量子计算是信息科学的前沿方向", result.get(0).get("preview"));
        assertNull(row.getContent());
    }

    @Test
    void listNotes_usesSnippetWhenContentIsAbsent() {
        when(toolContext.getContext()).thenReturn(Map.of("userId", 1L));
        NoteDTO row = new NoteDTO();
        row.setId(11L);
        row.setTitle("最近笔记");
        row.setSnippet("列表摘要文本");
        when(noteService.getNotesPage(1L, 1, 50)).thenReturn(PageResult.of(List.of(row), 1, 1, 50));

        List<Map<String, Object>> result = noteAiTools.listNotes(toolContext);

        assertEquals(1, result.size());
        assertEquals("列表摘要文本", result.get(0).get("preview"));
    }

    @Test
    void toSummary_fallsBackToContentPreviewForDetailDto() {
        when(toolContext.getContext()).thenReturn(Map.of("userId", 1L));
        NoteDTO row = new NoteDTO();
        row.setId(12L);
        row.setTitle("详情笔记");
        row.setContent("<p>详情正文预览</p>");
        when(noteService.searchNotes(1L, "详情", 1, 50)).thenReturn(PageResult.of(List.of(row), 1, 1, 50));

        List<Map<String, Object>> result = noteAiTools.searchNotes("详情", toolContext);

        assertEquals("详情正文预览", result.get(0).get("preview"));
    }

    @Test
    void getNoteDetail_usesSingleReadableNoteLookup() {
        when(toolContext.getContext()).thenReturn(Map.of("userId", 1L));
        NoteDTO note = new NoteDTO();
        note.setId(10L);
        note.setTitle("详情");
        note.setContent("<p>正文</p>");
        when(noteService.findReadableNote(10L, 1L)).thenReturn(note);

        Object result = noteAiTools.getNoteDetail(10L, toolContext);

        assertSame(note, result);
        verify(noteService, times(1)).findReadableNote(10L, 1L);
        verify(noteService, never()).getNote(anyLong(), anyLong());
        verify(noteService, never()).assertCanRead(anyLong(), anyLong());
    }

    @Test
    void getNoteDetail_deniedReturnsMessage() {
        when(toolContext.getContext()).thenReturn(Map.of("userId", 1L));
        when(noteService.findReadableNote(10L, 1L)).thenReturn(null);

        Object result = noteAiTools.getNoteDetail(10L, toolContext);

        assertEquals("无权访问笔记 10（笔记不存在或没有权限）", result);
        verify(noteService, never()).getNote(anyLong(), anyLong());
    }

    @Test
    void proposeNoteUpdate_usesCanReadInsteadOfAssertCanRead() {
        when(toolContext.getContext()).thenReturn(Map.of("userId", 1L));
        when(noteService.canRead(10L, 1L)).thenReturn(true);

        String result = noteAiTools.proposeNoteUpdate(10L, "新标题", "<p>正文</p>", "说明", toolContext);

        assertTrue(result.contains("修改建议已生成"));
        verify(noteService).canRead(10L, 1L);
        verify(noteService, never()).assertCanRead(anyLong(), anyLong());
        verify(noteService, never()).getNote(anyLong(), anyLong());
    }
}
