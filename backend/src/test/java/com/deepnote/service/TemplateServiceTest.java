package com.deepnote.service;

import com.deepnote.mapper.NoteMapper;
import com.deepnote.mapper.TemplateMapper;
import com.deepnote.model.Note;
import com.deepnote.model.Template;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TemplateServiceTest {

    @Mock
    private TemplateMapper templateMapper;

    @Mock
    private NoteMapper noteMapper;

    private TemplateService service;

    @BeforeEach
    void setUp() {
        service = new TemplateService(templateMapper, noteMapper);
    }

    private Template systemTemplate() {
        return Template.builder()
                .id(1L)
                .name("会议记录")
                .description("标准会议记录模板")
                .content("<h2>参会人</h2><p>@提及</p>")
                .category("团队协作")
                .nameEn("Meeting Notes")
                .descriptionEn("Standard meeting notes template")
                .contentEn("<h2>Attendees</h2><p>@mention</p>")
                .categoryEn("Team Collaboration")
                .isSystem(true)
                .build();
    }

    private Template customTemplate() {
        return Template.builder()
                .id(20L)
                .name("我的模板")
                .description("自定义描述")
                .content("<p>自定义正文</p>")
                .category("默认")
                .isSystem(false)
                .authorId(7L)
                .build();
    }

    @Test
    @org.junit.jupiter.api.DisplayName("英文语言返回系统模板英文内容且不影响自定义模板")
    void getTemplatesLocalizesSystemTemplateOnly() {
        when(templateMapper.findByUserId(7L)).thenReturn(List.of(systemTemplate(), customTemplate()));

        var result = service.getTemplates(7L, "en");

        assertEquals(2, result.size());
        var system = result.get(0);
        assertEquals("Meeting Notes", system.getName());
        assertEquals("Standard meeting notes template", system.getDescription());
        assertEquals("<h2>Attendees</h2><p>@mention</p>", system.getContent());
        assertEquals("Team Collaboration", system.getCategory());
        var custom = result.get(1);
        assertEquals("我的模板", custom.getName());
        assertEquals("<p>自定义正文</p>", custom.getContent());
    }

    @Test
    @org.junit.jupiter.api.DisplayName("中文或未知语言返回系统模板中文内容")
    void getTemplatesFallsBackToChinese() {
        when(templateMapper.findByUserId(7L)).thenReturn(List.of(systemTemplate()));

        var zh = service.getTemplates(7L, "zh");
        var fr = service.getTemplates(7L, "fr");

        assertEquals("会议记录", zh.get(0).getName());
        assertEquals("团队协作", zh.get(0).getCategory());
        assertEquals("会议记录", fr.get(0).getName());
        assertEquals("<h2>参会人</h2><p>@提及</p>", fr.get(0).getContent());
    }

    @Test
    @org.junit.jupiter.api.DisplayName("英文语言返回模板英文详情")
    void getTemplateReturnsEnglish() {
        when(templateMapper.findById(1L)).thenReturn(systemTemplate());

        var dto = service.getTemplate(1L, "en");

        assertEquals("Meeting Notes", dto.getName());
        assertEquals("Team Collaboration", dto.getCategory());
    }

    @Test
    @org.junit.jupiter.api.DisplayName("英文语言用英文标题与正文创建笔记")
    void useTemplateCreatesEnglishNote() {
        when(templateMapper.findById(1L)).thenReturn(systemTemplate());
        when(noteMapper.insert(any(Note.class))).thenReturn(1);

        Note created = service.useTemplate(7L, 1L, "en");

        ArgumentCaptor<Note> captor = ArgumentCaptor.forClass(Note.class);
        verify(noteMapper).insert(captor.capture());
        assertEquals("Meeting Notes", created.getTitle());
        assertEquals("<h2>Attendees</h2><p>@mention</p>", created.getContent());
        assertTrue(created.getContentText().contains("Attendees"));
        assertEquals(7L, captor.getValue().getAuthorId());
    }

    @Test
    @org.junit.jupiter.api.DisplayName("缺少英文内容时回退中文")
    void useTemplateFallsBackToChinese() {
        Template partial = systemTemplate();
        partial.setContentEn(null);
        when(templateMapper.findById(1L)).thenReturn(partial);
        when(noteMapper.insert(any(Note.class))).thenReturn(1);

        Note created = service.useTemplate(7L, 1L, "en");

        assertEquals("Meeting Notes", created.getTitle());
        assertEquals("<h2>参会人</h2><p>@提及</p>", created.getContent());
    }
}
