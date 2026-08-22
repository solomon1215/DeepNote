package com.fullnotebook.service;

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
        when(noteMapper.softDeleteById(1L)).thenReturn(1);

        noteService.deleteNote(1L);

        verify(noteMapper).softDeleteById(1L);
    }

    @Test
    void searchNotes_shouldReturnMatchingNotes() {
        when(noteMapper.findByUserId(1L)).thenReturn(List.of(testNote));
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
}
