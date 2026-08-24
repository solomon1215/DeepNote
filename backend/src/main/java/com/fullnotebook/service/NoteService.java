package com.fullnotebook.service;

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

    private final NoteMapper noteMapper;
    private final TagMapper tagMapper;
    private final UserMapper userMapper;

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
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }
        return toDTO(note);
    }

    @Transactional
    public NoteDTO createNote(Long userId, NoteDTO dto) {
        User user = userMapper.findById(userId);
        if (user == null) {
            throw new RuntimeException("User not found");
        }

        Note note = Note.builder()
                .title(dto.getTitle())
                .noteType(dto.getNoteType() != null ? dto.getNoteType() : "richtext")
                .content(dto.getContent())
                .authorId(userId)
                .build();

        noteMapper.insert(note);

        if (dto.getTags() != null) {
            String[] defaultColors = {"#1890ff", "#52c41a", "#faad14", "#f5222d", "#722ed1", "#13c2c2", "#eb2f96", "#fa8c16"};
            for (NoteDTO.TagDTO tagDto : dto.getTags()) {
                Tag tag = tagMapper.findByNameAndUserId(tagDto.getName(), userId);
                if (tag == null) {
                    String color = tagDto.getColor();
                    if (color == null || color.isBlank()) {
                        color = defaultColors[(int) (Math.random() * defaultColors.length)];
                    }
                    tag = Tag.builder()
                            .name(tagDto.getName())
                            .color(color)
                            .userId(userId)
                            .build();
                    tagMapper.insert(tag);
                }
                noteMapper.insertNoteTag(note.getId(), tag.getId());
            }
        }

        return getNote(note.getId(), userId);
    }

    @Transactional
    public NoteDTO updateNote(Long noteId, Long userId, NoteDTO dto) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }

        note.setTitle(dto.getTitle());
        note.setNoteType(dto.getNoteType() != null ? dto.getNoteType() : note.getNoteType());
        note.setContent(dto.getContent());
        noteMapper.update(note);

        if (dto.getTags() != null) {
            noteMapper.deleteNoteTags(noteId);
            for (NoteDTO.TagDTO tagDto : dto.getTags()) {
                Tag tag = tagMapper.findByNameAndUserId(tagDto.getName(), userId);
                if (tag == null) {
                    tag = Tag.builder()
                            .name(tagDto.getName())
                            .color(tagDto.getColor())
                            .userId(userId)
                            .build();
                    tagMapper.insert(tag);
                }
                noteMapper.insertNoteTag(noteId, tag.getId());
            }
        }

        return getNote(noteId, userId);
    }

    @Transactional
    public void deleteNote(Long noteId) {
        noteMapper.softDeleteById(noteId);
    }

    public List<NoteDTO> getTrashNotes(Long userId) {
        List<Note> notes = noteMapper.findDeletedByUserId(userId);
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
    }

    public NoteDTO restoreNote(Long noteId, Long userId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }
        noteMapper.restoreNote(noteId);
        return getNote(noteId, userId);
    }

    @Transactional
    public void permanentDeleteNote(Long noteId) {
        noteMapper.deleteNoteTags(noteId);
        noteMapper.permanentDeleteById(noteId);
    }

    public NoteDTO toggleFavorite(Long noteId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }
        noteMapper.toggleFavorite(noteId);
        return getNote(noteId, note.getAuthorId());
    }

    public NoteDTO toggleArchive(Long noteId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }
        noteMapper.toggleArchive(noteId);
        return getNote(noteId, note.getAuthorId());
    }

    public List<NoteDTO> searchNotes(Long userId, String keyword) {
        List<Note> notes = noteMapper.searchByKeyword(userId, keyword);
        return notes.stream().map(this::toDTO).collect(Collectors.toList());
    }

    @Transactional
    public NoteDTO addCollaborator(Long noteId, String email, Long requesterId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }
        if (!note.getAuthorId().equals(requesterId)) {
            throw new RuntimeException("Only the note owner can add collaborators");
        }
        User user = userMapper.findByEmail(email);
        if (user == null) {
            throw new RuntimeException("User not found");
        }
        if (note.getAuthorId().equals(user.getId())) {
            throw new RuntimeException("Cannot add the owner as a collaborator");
        }
        if (noteMapper.isCollaborator(noteId, user.getId()) > 0) {
            throw new RuntimeException("User is already a collaborator");
        }
        noteMapper.insertCollaborator(noteId, user.getId());
        return getNote(noteId, requesterId);
    }

    public List<com.fullnotebook.model.User> getCollaborators(Long noteId, Long userId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }
        if (!note.getAuthorId().equals(userId) && noteMapper.isCollaborator(noteId, userId) == 0) {
            throw new RuntimeException("Access denied");
        }
        return noteMapper.findCollaboratorsByNoteId(noteId);
    }

    @Transactional
    public void removeCollaborator(Long noteId, Long collaboratorId, Long userId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            throw new RuntimeException("Note not found");
        }
        if (!note.getAuthorId().equals(userId)) {
            throw new RuntimeException("Only the note owner can remove collaborators");
        }
        noteMapper.removeCollaborator(noteId, collaboratorId);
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
