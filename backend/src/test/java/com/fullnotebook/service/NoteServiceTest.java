package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.NoteDTO;
import com.fullnotebook.mapper.NoteMapper;
import com.fullnotebook.mapper.TagMapper;
import com.fullnotebook.mapper.UserMapper;
import com.fullnotebook.model.Note;
import com.fullnotebook.model.Tag;
import com.fullnotebook.model.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NoteServiceTest {

    @Mock
    private NoteMapper noteMapper;

    @Mock
    private TagMapper tagMapper;

    @Mock
    private UserMapper userMapper;

    @Mock
    private CollabNotifier collabNotifier;

    @InjectMocks
    private NoteService noteService;

    private User testUser;
    private Note testNote;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(1L)
                .username("testuser")
                .email("test@example.com")
                .build();
        testNote = Note.builder()
                .id(1L)
                .title("Test Note")
                .content("Test content")
                .authorId(1L)
                .authorName("testuser")
                .build();
    }

    @Test
    void getNotes_shouldReturnNotesForUser() {
        when(noteMapper.findByUserId(1L)).thenReturn(List.of(testNote));
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        List<NoteDTO> notes = noteService.getNotes(1L);

        assertNotNull(notes);
        assertEquals(1, notes.size());
        assertEquals("Test Note", notes.get(0).getTitle());
    }

    @Test
    void getNote_shouldReturnNote() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO note = noteService.getNote(1L, 1L);

        assertNotNull(note);
        assertEquals("Test Note", note.getTitle());
    }

    @Test
    void getNote_nonOwnerNonCollaborator_shouldThrowForbidden() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.isCollaborator(1L, 2L)).thenReturn(0);

        AppException ex = assertThrows(AppException.class, () -> noteService.getNote(1L, 2L));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(tagMapper, never()).findByNoteId(anyLong());
    }

    @Test
    void getNote_collaborator_shouldReturnNote() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.isCollaborator(1L, 2L)).thenReturn(1);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO note = noteService.getNote(1L, 2L);
        assertEquals("Test Note", note.getTitle());
    }

    @Test
    void updateNote_nonOwnerNonCollaborator_shouldThrowForbidden() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Hacked");
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.isCollaborator(1L, 2L)).thenReturn(0);

        AppException ex = assertThrows(AppException.class, () -> noteService.updateNote(1L, 2L, inputDto));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(noteMapper, never()).update(any(Note.class));
    }

    @Test
    void createNote_shouldCreateNote() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("New Note");
        inputDto.setContent("Content");

        when(userMapper.findById(1L)).thenReturn(testUser);
        when(noteMapper.insert(any(Note.class))).thenAnswer(invocation -> {
            Note n = invocation.getArgument(0);
            n.setId(2L);
            return 1;
        });
        when(noteMapper.findById(2L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO result = noteService.createNote(1L, inputDto);

        assertNotNull(result);
        verify(noteMapper).insert(any(Note.class));
    }

    @Test
    void updateNote_shouldUpdateNote() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Updated Title");
        inputDto.setContent("Updated Content");

        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.update(any(Note.class))).thenReturn(1);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO result = noteService.updateNote(1L, 1L, inputDto);

        assertNotNull(result);
        verify(noteMapper).update(any(Note.class));
    }

    @Test
    void deleteNote_shouldSoftDeleteNote() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.softDeleteById(1L)).thenReturn(1);

        noteService.deleteNote(1L, 1L);

        verify(noteMapper).softDeleteById(1L);
    }

    @Test
    void deleteNote_nonOwner_shouldThrowForbidden() {
        when(noteMapper.findById(1L)).thenReturn(testNote);

        AppException ex = assertThrows(AppException.class, () -> noteService.deleteNote(1L, 2L));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(noteMapper, never()).softDeleteById(anyLong());
    }

    @Test
    void toggleFavorite_nonOwner_shouldThrowForbidden() {
        when(noteMapper.findById(1L)).thenReturn(testNote);

        AppException ex = assertThrows(AppException.class, () -> noteService.toggleFavorite(1L, 2L));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(noteMapper, never()).toggleFavorite(anyLong());
    }

    @Test
    void searchNotes_shouldReturnMatchingNotes() {
        when(noteMapper.searchByKeyword(1L, "Test")).thenReturn(List.of(testNote));
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        List<NoteDTO> results = noteService.searchNotes(1L, "Test");

        assertNotNull(results);
        assertEquals(1, results.size());
    }

    @Test
    void createNote_withTags_shouldSaveTags() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Tagged Note");
        inputDto.setContent("Content");

        NoteDTO.TagDTO tagDto = new NoteDTO.TagDTO();
        tagDto.setName("important");
        tagDto.setColor("#FF0000");
        inputDto.setTags(List.of(tagDto));

        when(userMapper.findById(1L)).thenReturn(testUser);
        when(noteMapper.insert(any(Note.class))).thenAnswer(invocation -> {
            Note n = invocation.getArgument(0);
            n.setId(2L);
            return 1;
        });
        when(tagMapper.findByNameAndUserId("important", 1L)).thenReturn(null);
        when(tagMapper.insert(any(Tag.class))).thenAnswer(invocation -> {
            Tag t = invocation.getArgument(0);
            t.setId(1L);
            return 1;
        });
        when(noteMapper.findById(2L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO result = noteService.createNote(1L, inputDto);

        assertNotNull(result);
        verify(noteMapper).insertNoteTag(eq(2L), eq(1L));
    }

    @Test
    void updateNote_viewCollaborator_shouldThrowForbidden() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Changed by VIEW");
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("VIEW");

        AppException ex = assertThrows(AppException.class, () -> noteService.updateNote(1L, 2L, inputDto));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(noteMapper, never()).update(any(Note.class));
    }

    @Test
    void updateNote_editCollaborator_shouldSucceed() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Changed by EDIT");
        inputDto.setContent("Content");
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("EDIT");
        when(noteMapper.isCollaborator(1L, 2L)).thenReturn(1);
        when(noteMapper.update(any(Note.class))).thenReturn(1);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO result = noteService.updateNote(1L, 2L, inputDto);
        assertNotNull(result);
        verify(noteMapper).update(any(Note.class));
    }

    @Test
    void addCollaborator_withViewPermission_shouldInsertView() {
        User target = User.builder().id(3L).email("viewer@example.com").build();
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(userMapper.findByEmail("viewer@example.com")).thenReturn(target);
        when(noteMapper.isCollaborator(1L, 3L)).thenReturn(0);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.addCollaborator(1L, "viewer@example.com", "view", 1L);

        verify(noteMapper).insertCollaborator(1L, 3L, "VIEW");
    }

    @Test
    void updateCollaboratorPermission_ownerDowngradeToView_shouldCloseConnections() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("EDIT");

        noteService.updateCollaboratorPermission(1L, 2L, "VIEW", 1L);

        verify(noteMapper).updateCollaboratorPermission(1L, 2L, "VIEW");
        verify(collabNotifier).closeNoteConnections(1L);
    }

    @Test
    void updateCollaboratorPermission_editRoleCannotManage_shouldThrowForbidden() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("EDIT");

        AppException ex = assertThrows(AppException.class,
                () -> noteService.updateCollaboratorPermission(1L, 3L, "VIEW", 2L));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(noteMapper, never()).updateCollaboratorPermission(anyLong(), anyLong(), anyString());
    }

    @Test
    void updateCollaboratorPermission_adminCannotGrantAdmin_shouldThrowForbidden() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("ADMIN");
        when(noteMapper.findCollaboratorPermission(1L, 3L)).thenReturn("EDIT");

        AppException ex = assertThrows(AppException.class,
                () -> noteService.updateCollaboratorPermission(1L, 3L, "ADMIN", 2L));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
    }

    @Test
    void addCollaborator_adminManagerCanAddViewCollaborator() {
        User target = User.builder().id(4L).email("newviewer@example.com").build();
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("ADMIN");
        when(userMapper.findByEmail("newviewer@example.com")).thenReturn(target);
        when(noteMapper.isCollaborator(1L, 4L)).thenReturn(0);
        when(noteMapper.isCollaborator(1L, 2L)).thenReturn(1);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.addCollaborator(1L, "newviewer@example.com", "VIEW", 2L);

        verify(noteMapper).insertCollaborator(1L, 4L, "VIEW");
    }
}
