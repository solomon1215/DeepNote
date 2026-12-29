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

    public void assertIsOwner(Long noteId, Long userId) {
        Note note = requireNote(noteId);
        if (!note.getAuthorId().equals(userId)) {
            throw AppException.forbidden("只有笔记作者可执行此操作");
        }
    }

    public List<NoteDTO> getNotes(Long userId) {
        List<Note> notes = noteMapper.findByUserId(userId);
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
    }

    public List<NoteDTO> getFavoriteNotes(Long userId) {
        List<Note> notes = noteMapper.findFavoritesByUserId(userId);
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
    }

    public List<NoteDTO> getCollaboratedNotes(Long userId) {
        List<Note> notes = noteMapper.findCollaboratedByUserId(userId);
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
    }

    public List<NoteDTO> getArchivedNotes(Long userId) {
        List<Note> notes = noteMapper.findArchivedByUserId(userId);
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
    }

    public NoteDTO getNote(Long noteId, Long userId) {
        return toDTO(requireReadableNote(noteId, userId));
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
        Note note = requireReadableNote(noteId, userId);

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
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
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
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
    }

    @Transactional
    public NoteDTO addCollaborator(Long noteId, String email, Long requesterId) {
        assertIsOwner(noteId, requesterId);
        Note note = requireNote(noteId);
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
        noteMapper.insertCollaborator(noteId, user.getId());
        return getNote(noteId, requesterId);
    }

    public List<User> getCollaborators(Long noteId, Long userId) {
        requireReadableNote(noteId, userId);
        return noteMapper.findCollaboratorsByNoteId(noteId);
    }

    @Transactional
    public void removeCollaborator(Long noteId, Long collaboratorId, Long userId) {
        assertIsOwner(noteId, userId);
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

    private NoteDTO toDTO(Note note) {
        NoteDTO dto = new NoteDTO();
        dto.setId(note.getId());
        dto.setTitle(note.getTitle());
        dto.setNoteType(note.getNoteType());
        dto.setContent(note.getContent());
        dto.setAuthorId(note.getAuthorId());
        dto.setAuthorName(note.getAuthorName());
        dto.setIsFavorite(Boolean.TRUE.equals(note.getIsFavorite()));
        dto.setIsArchived(Boolean.TRUE.equals(note.getIsArchived()));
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
