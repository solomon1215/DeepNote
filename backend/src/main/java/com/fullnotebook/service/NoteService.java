package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.NoteDTO;
import com.fullnotebook.mapper.NoteMapper;
import com.fullnotebook.mapper.TagMapper;
import com.fullnotebook.mapper.UserMapper;
import com.fullnotebook.model.Note;
import com.fullnotebook.model.Tag;
import com.fullnotebook.model.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class NoteService {

    private static final String[] DEFAULT_TAG_COLORS =
            {"#1E3A5F", "#FF6B35", "#4CAF50", "#2196F3", "#9C27B0", "#E53E3E", "#00BCD4", "#FF9800"};

    private final NoteMapper noteMapper;
    private final TagMapper tagMapper;
    private final UserMapper userMapper;
    private final CollabNotifier collabNotifier;

    public Note requireNote(Long noteId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw AppException.notFound("笔记不存在");
        }
        return note;
    }

    public Note requireReadableNote(Long noteId, Long userId) {
        Note note = requireNote(noteId);
        if (!note.getAuthorId().equals(userId) && noteMapper.isCollaborator(noteId, userId) == 0) {
            throw AppException.forbidden("无权访问该笔记");
        }
        return note;
    }

    public void assertCanRead(Long noteId, Long userId) {
        requireReadableNote(noteId, userId);
    }

    /** 返回用户在指定笔记上的角色：OWNER / ADMIN / EDIT / VIEW / null（无权） */
    public String resolveRole(Note note, Long userId) {
        if (userId != null && note.getAuthorId().equals(userId)) {
            return "OWNER";
        }
        String role = noteMapper.findCollaboratorPermission(note.getId(), userId);
        if (role != null && !role.isBlank()) {
            return role.toUpperCase();
        }
        // 兼容历史存量行 permission 为空的情况
        if (noteMapper.isCollaborator(note.getId(), userId) > 0) {
            return "EDIT";
        }
        return null;
    }

    public Note requireWritableNote(Long noteId, Long userId) {
        Note note = requireNote(noteId);
        String role = resolveRole(note, userId);
        if (role == null) {
            throw AppException.forbidden("无权访问该笔记");
        }
        if ("VIEW".equals(role)) {
            throw AppException.forbidden("只读协作者无权修改笔记");
        }
        return note;
    }

    private Note requireCollaboratorManager(Long noteId, Long userId) {
        Note note = requireNote(noteId);
        String role = resolveRole(note, userId);
        if (!"OWNER".equals(role) && !"ADMIN".equals(role)) {
            throw AppException.forbidden("只有所有者或管理员可管理协作者");
        }
        return note;
    }

    private String normalizePermission(String permission) {
        String value = (permission == null || permission.isBlank()) ? "EDIT" : permission.trim().toUpperCase();
        if (!List.of("VIEW", "EDIT", "ADMIN").contains(value)) {
            throw AppException.badRequest("无效的权限类型，仅支持 VIEW/EDIT/ADMIN");
        }
        return value;
    }

    public void assertIsOwner(Long noteId, Long userId) {
        Note note = requireNote(noteId);
        if (!note.getAuthorId().equals(userId)) {
            throw AppException.forbidden("只有笔记作者可执行此操作");
        }
    }

    public List<NoteDTO> getNotes(Long userId) {
        List<Note> notes = noteMapper.findByUserId(userId);
        return notes.stream().map(note -> toDTO(note, userId)).collect(Collectors.toList());
    }

    public List<NoteDTO> getFavoriteNotes(Long userId) {
        List<Note> notes = noteMapper.findFavoritesByUserId(userId);
        return notes.stream().map(note -> toDTO(note, userId)).collect(Collectors.toList());
    }

    public List<NoteDTO> getCollaboratedNotes(Long userId) {
        List<Note> notes = noteMapper.findCollaboratedByUserId(userId);
        return notes.stream().map(note -> toDTO(note, userId)).collect(Collectors.toList());
    }

    public List<NoteDTO> getArchivedNotes(Long userId) {
        List<Note> notes = noteMapper.findArchivedByUserId(userId);
        return notes.stream().map(note -> toDTO(note, userId)).collect(Collectors.toList());
    }

    public NoteDTO getNote(Long noteId, Long userId) {
        return toDTO(requireReadableNote(noteId, userId), userId);
    }

    @Transactional
    public NoteDTO createNote(Long userId, NoteDTO dto) {
        User user = userMapper.findById(userId);
        if (user == null) {
            throw AppException.notFound("用户不存在");
        }

        Note note = Note.builder()
                .title(dto.getTitle())
                .noteType(dto.getNoteType() != null ? dto.getNoteType() : "richtext")
                .content(dto.getContent())
                .authorId(userId)
                .build();

        noteMapper.insert(note);

        if (dto.getTags() != null) {
            for (NoteDTO.TagDTO tagDto : dto.getTags()) {
                attachTag(note.getId(), userId, tagDto);
            }
        }

        return getNote(note.getId(), userId);
    }

    @Transactional
    public NoteDTO updateNote(Long noteId, Long userId, NoteDTO dto) {
        Note note = requireWritableNote(noteId, userId);

        note.setTitle(dto.getTitle());
        note.setNoteType(dto.getNoteType() != null ? dto.getNoteType() : note.getNoteType());
        note.setContent(dto.getContent());
        noteMapper.update(note);

        if (dto.getTags() != null) {
            noteMapper.deleteNoteTags(noteId);
            for (NoteDTO.TagDTO tagDto : dto.getTags()) {
                attachTag(noteId, userId, tagDto);
            }
        }

        return getNote(noteId, userId);
    }

    @Transactional
    public void deleteNote(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.softDeleteById(noteId);
    }

    public List<NoteDTO> getTrashNotes(Long userId) {
        List<Note> notes = noteMapper.findDeletedByUserId(userId);
        return notes.stream().map(note -> toDTO(note, userId)).collect(Collectors.toList());
    }

    public NoteDTO restoreNote(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.restoreNote(noteId);
        return getNote(noteId, userId);
    }

    @Transactional
    public void permanentDeleteNote(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.deleteNoteTags(noteId);
        noteMapper.permanentDeleteById(noteId);
    }

    public NoteDTO toggleFavorite(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.toggleFavorite(noteId);
        return getNote(noteId, userId);
    }

    public NoteDTO toggleArchive(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.toggleArchive(noteId);
        return getNote(noteId, userId);
    }

    public List<NoteDTO> searchNotes(Long userId, String keyword) {
        List<Note> notes = noteMapper.searchByKeyword(userId, keyword);
        return notes.stream().map(note -> toDTO(note, userId)).collect(Collectors.toList());
    }

    @Transactional
    public NoteDTO addCollaborator(Long noteId, String email, String permission, Long requesterId) {
        Note note = requireCollaboratorManager(noteId, requesterId);
        String operatorRole = resolveRole(note, requesterId);
        String normalized = normalizePermission(permission);
        if ("ADMIN".equals(normalized) && !"OWNER".equals(operatorRole)) {
            throw AppException.forbidden("只有所有者可以授予管理员权限");
        }
        User user = userMapper.findByEmail(email);
        if (user == null) {
            throw AppException.badRequest("用户不存在");
        }
        if (note.getAuthorId().equals(user.getId())) {
            throw AppException.badRequest("不能添加作者本人为协作者");
        }
        if (noteMapper.isCollaborator(noteId, user.getId()) > 0) {
            throw AppException.badRequest("用户已是协作者");
        }
        noteMapper.insertCollaborator(noteId, user.getId(), normalized);
        return getNote(noteId, requesterId);
    }

    @Transactional
    public void updateCollaboratorPermission(Long noteId, Long collaboratorId, String permission, Long operatorId) {
        Note note = requireCollaboratorManager(noteId, operatorId);
        String operatorRole = resolveRole(note, operatorId);
        String normalized = normalizePermission(permission);
        if (note.getAuthorId().equals(collaboratorId)) {
            throw AppException.badRequest("不能修改所有者的权限");
        }
        String currentRole = noteMapper.findCollaboratorPermission(noteId, collaboratorId);
        if (currentRole == null || currentRole.isBlank()) {
            throw AppException.badRequest("该用户不是协作者");
        }
        if (("ADMIN".equals(normalized) || "ADMIN".equalsIgnoreCase(currentRole)) && !"OWNER".equals(operatorRole)) {
            throw AppException.forbidden("只有所有者可以变更管理员权限");
        }
        noteMapper.updateCollaboratorPermission(noteId, collaboratorId, normalized);
        // 断开在线连接，使客户端按最新权限重新握手（如降级为 VIEW 立即只读）
        collabNotifier.closeNoteConnections(noteId);
    }

    public List<User> getCollaborators(Long noteId, Long userId) {
        requireReadableNote(noteId, userId);
        return noteMapper.findCollaboratorsByNoteId(noteId);
    }

    @Transactional
    public void removeCollaborator(Long noteId, Long collaboratorId, Long userId) {
        Note note = requireCollaboratorManager(noteId, userId);
        String operatorRole = resolveRole(note, userId);
        String targetRole = noteMapper.findCollaboratorPermission(noteId, collaboratorId);
        if ("ADMIN".equalsIgnoreCase(targetRole) && !"OWNER".equals(operatorRole)) {
            throw AppException.forbidden("只有所有者可以移除管理员");
        }
        noteMapper.removeCollaborator(noteId, collaboratorId);
        collabNotifier.closeNoteConnections(noteId);
    }

    private void attachTag(Long noteId, Long userId, NoteDTO.TagDTO tagDto) {
        if (tagDto == null || tagDto.getName() == null || tagDto.getName().isBlank()) {
            throw AppException.badRequest("标签名不能为空");
        }
        Tag tag = tagMapper.findByNameAndUserId(tagDto.getName(), userId);
        if (tag == null) {
            String color = tagDto.getColor();
            if (color == null || color.isBlank()) {
                color = DEFAULT_TAG_COLORS[(int) (Math.abs(tagDto.getName().hashCode()) % DEFAULT_TAG_COLORS.length)];
            }
            tag = Tag.builder()
                    .name(tagDto.getName())
                    .color(color)
                    .userId(userId)
                    .build();
            tagMapper.insert(tag);
        }
        noteMapper.insertNoteTag(noteId, tag.getId());
    }

    private NoteDTO toDTO(Note note, Long viewerId) {
        NoteDTO dto = new NoteDTO();
        dto.setId(note.getId());
        dto.setTitle(note.getTitle());
        dto.setNoteType(note.getNoteType());
        dto.setContent(note.getContent());
        dto.setAuthorId(note.getAuthorId());
        dto.setAuthorName(note.getAuthorName());
        dto.setIsFavorite(Boolean.TRUE.equals(note.getIsFavorite()));
        dto.setIsArchived(Boolean.TRUE.equals(note.getIsArchived()));
        dto.setMyPermission(resolveRole(note, viewerId));
        dto.setCreatedAt(note.getCreatedAt());
        dto.setUpdatedAt(note.getUpdatedAt());

        List<Tag> tags = tagMapper.findByNoteId(note.getId());
        if (tags != null) {
            dto.setTags(tags.stream().map(tag -> {
                NoteDTO.TagDTO tagDto = new NoteDTO.TagDTO();
                tagDto.setId(tag.getId());
                tagDto.setName(tag.getName());
                tagDto.setColor(tag.getColor());
                return tagDto;
            }).collect(Collectors.toList()));
        } else {
            dto.setTags(new ArrayList<>());
        }

        return dto;
    }
}
