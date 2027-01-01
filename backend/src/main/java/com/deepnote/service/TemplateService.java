package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.TemplateDTO;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.mapper.TemplateMapper;
import com.deepnote.model.Note;
import com.deepnote.model.Template;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class TemplateService {

    private final TemplateMapper templateMapper;
    private final NoteMapper noteMapper;

    private static final String LANG_EN = "en";

    public List<TemplateDTO> getTemplates(Long userId, String lang) {
        return templateMapper.findByUserId(userId).stream()
                .map(template -> toDTO(template, lang))
                .collect(Collectors.toList());
    }

    public List<String> getCategories() {
        return templateMapper.findCategories();
    }

    public TemplateDTO getTemplate(Long id, String lang) {
        Template template = templateMapper.findById(id);
        if (template == null) {
            throw AppException.notFound("模板不存在");
        }
        return toDTO(template, lang);
    }

    @Transactional
    public TemplateDTO createTemplate(Long userId, TemplateDTO dto) {
        Template template = Template.builder()
                .name(dto.getName())
                .description(dto.getDescription())
                .content(dto.getContent())
                .category(dto.getCategory() != null ? dto.getCategory() : "默认")
                .icon(dto.getIcon() != null ? dto.getIcon() : "📄")
                .isSystem(false)
                .authorId(userId)
                .build();
        templateMapper.insert(template);
        return toDTO(template, "zh");
    }

    public void deleteTemplate(Long id, Long userId) {
        int result = templateMapper.deleteById(id, userId);
        if (result == 0) {
            throw AppException.forbidden("无法删除该模板");
        }
    }

    @Transactional
    public TemplateDTO updateTemplate(Long id, Long userId, TemplateDTO dto) {
        Template existing = templateMapper.findById(id);
        if (existing == null) {
            throw AppException.notFound("模板不存在");
        }
        if (existing.getIsSystem()) {
            throw AppException.forbidden("系统模板不可编辑");
        }
        if (!existing.getAuthorId().equals(userId)) {
            throw AppException.forbidden("无权编辑该模板");
        }
        Template template = Template.builder()
                .id(id)
                .name(dto.getName() != null ? dto.getName() : existing.getName())
                .description(dto.getDescription() != null ? dto.getDescription() : existing.getDescription())
                .content(dto.getContent() != null ? dto.getContent() : existing.getContent())
                .category(dto.getCategory() != null ? dto.getCategory() : existing.getCategory())
                .icon(dto.getIcon() != null ? dto.getIcon() : existing.getIcon())
                .isSystem(false)
                .authorId(userId)
                .build();
        templateMapper.update(template);
        return toDTO(templateMapper.findById(id), "zh");
    }

    @Transactional
    public Note useTemplate(Long userId, Long templateId, String lang) {
        Template template = templateMapper.findById(templateId);
        if (template == null) {
            throw AppException.notFound("模板不存在");
        }

        Note note = Note.builder()
                .title(localized(template.getNameEn(), template.getName(), lang, template.getIsSystem()))
                .content(localized(template.getContentEn(), template.getContent(), lang, template.getIsSystem()))
                .authorId(userId)
                .isFavorite(false)
                .isArchived(false)
                .build();
        note.setContentText(com.deepnote.util.PlainTextExtractor.extract(note.getNoteType(), note.getContent()));
        noteMapper.insert(note);
        return note;
    }

    /** 系统模板按 lang 返回预置英文内容；用户自建模板始终返回用户原文 */
    private String localized(String english, String chinese, String lang, Boolean isSystem) {
        return LANG_EN.equalsIgnoreCase(lang) && Boolean.TRUE.equals(isSystem)
                && english != null && !english.isBlank() ? english : chinese;
    }

    private TemplateDTO toDTO(Template template, String lang) {
        TemplateDTO dto = new TemplateDTO();
        dto.setId(template.getId());
        dto.setName(localized(template.getNameEn(), template.getName(), lang, template.getIsSystem()));
        dto.setDescription(localized(template.getDescriptionEn(), template.getDescription(), lang, template.getIsSystem()));
        dto.setContent(localized(template.getContentEn(), template.getContent(), lang, template.getIsSystem()));
        dto.setCategory(localized(template.getCategoryEn(), template.getCategory(), lang, template.getIsSystem()));
        dto.setIcon(template.getIcon());
        dto.setIsSystem(template.getIsSystem());
        dto.setAuthorId(template.getAuthorId());
        dto.setCreatedAt(template.getCreatedAt());
        dto.setUpdatedAt(template.getUpdatedAt());
        return dto;
    }
}
