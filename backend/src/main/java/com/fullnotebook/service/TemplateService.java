package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.TemplateDTO;
import com.fullnotebook.mapper.NoteMapper;
import com.fullnotebook.mapper.TemplateMapper;
import com.fullnotebook.model.Note;
import com.fullnotebook.model.Template;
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

    public List<TemplateDTO> getTemplates(Long userId) {
        return templateMapper.findByUserId(userId).stream()
                .map(this::toDTO)
                .collect(Collectors.toList());
    }

    public List<String> getCategories() {
        return templateMapper.findCategories();
    }

    public TemplateDTO getTemplate(Long id) {
        Template template = templateMapper.findById(id);
        if (template == null) {
            throw AppException.notFound("模板不存在");
        }
        return toDTO(template);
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
        return toDTO(template);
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
        return toDTO(templateMapper.findById(id));
    }

    @Transactional
    public Note useTemplate(Long userId, Long templateId) {
        Template template = templateMapper.findById(templateId);
        if (template == null) {
            throw AppException.notFound("模板不存在");
        }

        Note note = Note.builder()
                .title(template.getName())
                .content(template.getContent())
                .authorId(userId)
                .isFavorite(false)
                .isArchived(false)
                .build();
        note.setContentText(com.fullnotebook.util.PlainTextExtractor.extract(note.getNoteType(), note.getContent()));
        noteMapper.insert(note);
        return note;
    }

    private TemplateDTO toDTO(Template template) {
        TemplateDTO dto = new TemplateDTO();
        dto.setId(template.getId());
        dto.setName(template.getName());
        dto.setDescription(template.getDescription());
        dto.setContent(template.getContent());
        dto.setCategory(template.getCategory());
        dto.setIcon(template.getIcon());
        dto.setIsSystem(template.getIsSystem());
        dto.setAuthorId(template.getAuthorId());
        dto.setCreatedAt(template.getCreatedAt());
        dto.setUpdatedAt(template.getUpdatedAt());
        return dto;
    }
}
