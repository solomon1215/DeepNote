package com.deepnote.ai;

import com.deepnote.dto.AiChatRequest;
import com.deepnote.dto.AiWritingRequest;
import com.deepnote.dto.AiWritingResponse;
import com.deepnote.dto.NoteDTO;
import com.deepnote.dto.PageResult;
import com.deepnote.service.NoteService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.ai.chat.client.ChatClient;
import reactor.core.publisher.Flux;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.mockito.Answers.RETURNS_DEEP_STUBS;

@ExtendWith(MockitoExtension.class)
class AiWritingServiceTest {

    @Mock
    private ChatClient.Builder chatClientBuilder;

    private ChatClient chatClient;

    @Mock
    private NoteService noteService;

    private AiWritingService service;

    @BeforeEach
    void setUp() {
        chatClient = mock(ChatClient.class, RETURNS_DEEP_STUBS);
        lenient().when(chatClientBuilder.build()).thenReturn(chatClient);
        service = new AiWritingService(chatClientBuilder, noteService, new ObjectMapper());
    }

    private void stubChat(String reply) {
        when(chatClient.prompt().system(anyString()).user(anyString()).call().content()).thenReturn(reply);
    }

    private NoteDTO note(long id, String title, String content) {
        NoteDTO n = new NoteDTO();
        n.setId(id);
        n.setTitle(title);
        n.setContent(content);
        n.setNoteType("richtext");
        return n;
    }

    private AiWritingRequest request(String action) {
        AiWritingRequest req = new AiWritingRequest();
        req.setAction(action);
        req.setLang("zh");
        req.setUseReferences(true);
        AiChatRequest.CurrentNoteDTO current = new AiChatRequest.CurrentNoteDTO();
        current.setId(100L);
        current.setTitle("机器学习笔记");
        current.setContent("<p>梯度下降用于优化损失函数</p>");
        req.setCurrentNote(current);
        req.setSelection("梯度下降用于优化损失函数");
        return req;
    }

    @Test
    @DisplayName("润色动作自动参考相关笔记并过滤当前笔记")
    void polishCollectsRelatedNotesAndExcludesCurrent() {
        stubChat("梯度下降通过沿负梯度方向迭代更新参数，以最小化损失函数。");
        when(noteService.searchNotes(eq(7L), anyString(), eq(1), eq(6)))
                .thenReturn(PageResult.of(List.of(
                        note(100L, "机器学习笔记", "当前笔记"),
                        note(201L, "优化算法", "SGD 与 Adam 的区别")), 2, 1, 6));

        when(noteService.findReadableNote(201L, 7L)).thenReturn(note(201L, "优化算法", "SGD 与 Adam 的区别"));

        AiWritingResponse resp = service.write(7L, request("polish"));

        assertEquals("polish", resp.getAction());
        assertTrue(resp.getResult().contains("负梯度"));
        assertEquals(1, resp.getReferences().size());
        assertEquals(201L, resp.getReferences().get(0).getNoteId());
        assertEquals("优化算法", resp.getReferences().get(0).getTitle());
    }

    @Test
    @DisplayName("诊断动作解析结构化问题列表与参考笔记 ID")
    void diagnoseParsesIssues() {
        stubChat("""
                ```json
                {"summary":"整体清晰但缺少公式说明",
                 "issues":[{"title":"缺少收敛条件","severity":"高","detail":"未说明学习率影响","suggestion":"补充学习率与收敛条件","noteIds":[201]}]}
                ```
                """);
        when(noteService.searchNotes(eq(7L), anyString(), eq(1), eq(6)))
                .thenReturn(PageResult.of(List.of(note(201L, "优化算法", "学习率过大会导致震荡")), 1, 1, 6));
        when(noteService.findReadableNote(201L, 7L)).thenReturn(note(201L, "优化算法", "学习率过大会导致震荡"));

        AiWritingResponse resp = service.write(7L, request("diagnose"));

        assertEquals("整体清晰但缺少公式说明", resp.getResult());
        assertNotNull(resp.getIssues());
        assertEquals(1, resp.getIssues().size());
        assertEquals("缺少收敛条件", resp.getIssues().get(0).getTitle());
        assertEquals("高", resp.getIssues().get(0).getSeverity());
        assertEquals(List.of(201L), resp.getIssues().get(0).getNoteIds());
    }

    @Test
    @DisplayName("手动指定参考笔记走读权限校验，无权限的笔记被忽略")
    void manualReferencesRespectPermissions() {
        stubChat("润色结果");
        AiWritingRequest req = request("polish");
        req.setReferenceNoteIds(List.of(301L, 302L));
        req.setUseReferences(false);
        when(noteService.findReadableNote(301L, 7L)).thenReturn(null);
        when(noteService.findReadableNote(302L, 7L)).thenReturn(note(302L, "可读笔记", "允许参考的内容"));

        AiWritingResponse resp = service.write(7L, req);

        assertEquals(1, resp.getReferences().size());
        assertEquals(302L, resp.getReferences().get(0).getNoteId());
        verify(noteService, never()).searchNotes(any(), anyString(), anyInt(), anyInt());
    }

    @Test
    @DisplayName("无检索命中时回退最近笔记作为背景")
    void fallsBackToRecentNotes() {
        stubChat("续写内容");
        when(noteService.searchNotes(eq(7L), anyString(), eq(1), eq(6)))
                .thenReturn(PageResult.of(List.of(), 0, 1, 6));
        when(noteService.getNotesPage(7L, 1, 6))
                .thenReturn(PageResult.of(List.of(note(100L, "机器学习笔记", "当前"), note(401L, "最近笔记", "最近内容")), 2, 1, 6));
        when(noteService.findReadableNote(401L, 7L)).thenReturn(note(401L, "最近笔记", "最近内容"));

        AiWritingResponse resp = service.write(7L, request("continue"));

        assertEquals("continue", resp.getAction());
        assertEquals(1, resp.getReferences().size());
        assertEquals(401L, resp.getReferences().get(0).getNoteId());
    }

    @Test
    @DisplayName("改为列表动作把 Markdown 列表规范为 HTML 列表并保留参考来源")
    void toListAction() {
        stubChat("- 沿负梯度方向迭代\n- 更新模型参数");
        when(noteService.searchNotes(eq(7L), anyString(), eq(1), eq(6)))
                .thenReturn(PageResult.of(List.of(note(201L, "优化算法", "梯度下降步骤")), 1, 1, 6));
        when(noteService.findReadableNote(201L, 7L)).thenReturn(note(201L, "优化算法", "梯度下降步骤"));

        AiWritingResponse resp = service.write(7L, request("list"));

        assertEquals("list", resp.getAction());
        assertTrue(resp.getResult().startsWith("<ul><li>"), resp.getResult());
        assertTrue(resp.getResult().contains("<li>更新模型参数</li>"));
        assertEquals(1, resp.getReferences().size());
    }

    @Test
    @DisplayName("新增摘要、大纲、纠错、标题与语气动作均被识别")
    void newWritingActionsAreAccepted() {
        for (String action : List.of("summarize", "outline", "proofread", "title", "tone")) {
            AiWritingRequest req = request(action);
            req.setTone("更学术");
            req.setUseReferences(false);
            stubChat("title".equals(action) ? "<h3>梯度下降</h3>" : "<p>修订正文</p>");

            AiWritingResponse resp = service.write(7L, req);

            assertEquals(action, resp.getAction());
            if ("title".equals(action)) {
                assertEquals("梯度下降", resp.getResult());
            } else {
                assertEquals("<p>修订正文</p>", resp.getResult());
            }
        }
    }

    @Test
    @DisplayName("流式路径逐段输出并汇总为富文本结果")
    void streamingProducesHtmlResult() {
        AiWritingRequest req = request("polish");
        req.setUseReferences(false);
        when(chatClient.prompt().system(anyString()).user(anyString()).stream().content())
                .thenReturn(Flux.just("<p>梯度下降通过", "负梯度迭代更新参数。</p>"));

        AiWritingService.Prepared prepared = service.prepare(7L, req);
        StringBuilder acc = new StringBuilder();
        service.stream(prepared).doOnNext(acc::append).blockLast();
        AiWritingResponse resp = service.finalize(prepared, acc.toString(), "zh");

        assertEquals("polish", resp.getAction());
        assertEquals("<p>梯度下降通过负梯度迭代更新参数。</p>", resp.getResult());
        assertTrue(prepared.systemPrompt().contains("<ul><li>"));
        assertTrue(resp.getReferences().isEmpty());
    }

    @Test
    @DisplayName("诊断 JSON 非法时降级为原文展示，不抛异常")
    void diagnoseFallsBackOnInvalidJson() {
        stubChat("模型没有按 JSON 输出");
        when(noteService.searchNotes(eq(7L), anyString(), eq(1), eq(6)))
                .thenReturn(PageResult.of(List.of(), 0, 1, 6));
        when(noteService.getNotesPage(7L, 1, 6)).thenReturn(PageResult.of(List.of(), 0, 1, 6));

        AiWritingResponse resp = service.write(7L, request("diagnose"));

        assertEquals("模型没有按 JSON 输出", resp.getResult());
        assertEquals(1, resp.getIssues().size());
    }
}
