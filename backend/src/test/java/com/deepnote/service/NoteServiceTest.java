package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.NoteDTO;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.mapper.TagMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.Note;
import com.deepnote.model.Tag;
import com.deepnote.model.User;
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

    @Mock
    private FileAssetService fileAssetService;

    @Mock
    private NotificationService notificationService;

    @Mock
    private FolderService folderService;

    @Mock
    private NoteLinkService noteLinkService;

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
    void getNotesPage_shouldReturnPaginatedNotesForUser() {
        when(noteMapper.countByUserId(1L)).thenReturn(1L);
        when(noteMapper.findByUserIdPage(1L, 0, 20)).thenReturn(List.of(testNote));

        com.deepnote.dto.PageResult<NoteDTO> result = noteService.getNotesPage(1L, 1, 20);

        assertNotNull(result);
        assertEquals(1, result.getTotal());
        assertEquals(1, result.getPage());
        assertEquals(20, result.getSize());
        assertEquals(1, result.getTotalPages());
        assertEquals(1, result.getItems().size());
        assertEquals("Test Note", result.getItems().get(0).getTitle());
    }

    @Test
    void getNotesPage_computesOffsetAndClampsMaxSize() {
        when(noteMapper.countByUserId(1L)).thenReturn(500L);
        when(noteMapper.findByUserIdPage(1L, 200, 100)).thenReturn(Collections.emptyList());

        com.deepnote.dto.PageResult<NoteDTO> result = noteService.getNotesPage(1L, 3, 999);

        assertEquals(3, result.getPage());
        assertEquals(100, result.getSize());
        assertEquals(5, result.getTotalPages());
        verify(noteMapper).findByUserIdPage(1L, 200, 100);
    }

    @Test
    void getNotesPage_sortCreated_usesCreatedOrderQuery() {
        when(noteMapper.countByUserId(1L)).thenReturn(1L);
        when(noteMapper.findByUserIdPageByCreated(1L, 0, 20)).thenReturn(List.of(testNote));

        com.deepnote.dto.PageResult<NoteDTO> result = noteService.getNotesPage(1L, 1, 20, "created");

        assertEquals(1, result.getItems().size());
        verify(noteMapper).findByUserIdPageByCreated(1L, 0, 20);
        verify(noteMapper, never()).findByUserIdPage(anyLong(), anyInt(), anyInt());
    }

    @Test
    void getNotesPage_sortUpdatedOrDefault_usesUpdatedOrderQuery() {
        when(noteMapper.countByUserId(1L)).thenReturn(1L);
        when(noteMapper.findByUserIdPage(1L, 0, 20)).thenReturn(List.of(testNote));

        noteService.getNotesPage(1L, 1, 20, "updated");
        noteService.getNotesPage(1L, 1, 20, "unknown");

        verify(noteMapper, times(2)).findByUserIdPage(1L, 0, 20);
        verify(noteMapper, never()).findByUserIdPageByCreated(anyLong(), anyInt(), anyInt());
    }

    @Test
    void getNotesPage_outOfRangePageSkipsItemAndTagQueries() {
        when(noteMapper.countByUserId(1L)).thenReturn(25L);

        com.deepnote.dto.PageResult<NoteDTO> result = noteService.getNotesPage(1L, 99, 20);

        assertEquals(25L, result.getTotal());
        assertEquals(0, result.getItems().size());
        verify(noteMapper, never()).findByUserIdPage(anyLong(), anyInt(), anyInt());
        verify(tagMapper, never()).findByNoteIds(anyList());
        verify(noteMapper, never()).findCollaboratorPermissions(anyLong(), anyList());
    }

    @Test
    void favoritePage_shouldPaginateAndAssembleTagsInSingleBatch() {
        Note n1 = Note.builder().id(10L).title("收藏A").authorId(1L).build();
        Note n2 = Note.builder().id(11L).title("收藏B").authorId(1L).build();
        when(noteMapper.countFavoritesByUserId(1L)).thenReturn(25L);
        when(noteMapper.findFavoritesByUserIdPage(1L, 20, 20)).thenReturn(List.of(n1, n2));
        when(tagMapper.findByNoteIds(List.of(10L, 11L))).thenReturn(Collections.emptyList());
        when(noteMapper.findCollaboratorPermissions(eq(1L), anyList())).thenReturn(Collections.emptyList());

        com.deepnote.dto.PageResult<NoteDTO> result = noteService.getFavoriteNotesPage(1L, 2, 20);

        assertEquals(25L, result.getTotal());
        assertEquals(2, result.getPage());
        assertEquals(2L, result.getTotalPages());
        assertEquals(2, result.getItems().size());
        verify(tagMapper, times(1)).findByNoteIds(anyList());
        verify(tagMapper, never()).findByNoteId(anyLong());
        verify(noteMapper, times(1)).findCollaboratorPermissions(eq(1L), anyList());
    }

    @Test
    void collaboratedPage_shouldClampSizeAndResolveBatchPermission() {
        Note shared = Note.builder().id(30L).title("协作笔记").authorId(99L).build();
        com.deepnote.model.NotePermissionRow perm = new com.deepnote.model.NotePermissionRow();
        perm.setNoteId(30L);
        perm.setPermission("VIEW");
        when(noteMapper.countCollaboratedByUserId(2L)).thenReturn(250L);
        when(noteMapper.findCollaboratedByUserIdPage(2L, 200, 100)).thenReturn(List.of(shared));
        when(tagMapper.findByNoteIds(List.of(30L))).thenReturn(Collections.emptyList());
        when(noteMapper.findCollaboratorPermissions(2L, List.of(30L))).thenReturn(List.of(perm));

        com.deepnote.dto.PageResult<NoteDTO> result = noteService.getCollaboratedNotesPage(2L, 3, 999);

        assertEquals(100, result.getSize());
        assertEquals(3L, result.getTotalPages());
        assertEquals("VIEW", result.getItems().get(0).getMyPermission());
        verify(noteMapper).findCollaboratedByUserIdPage(2L, 200, 100);
        verify(tagMapper, times(1)).findByNoteIds(anyList());
    }

    @Test
    void archivedAndTrashPages_outOfRangeSkipDetailAndTagQueries() {
        when(noteMapper.countArchivedByUserId(1L)).thenReturn(25L);
        when(noteMapper.countDeletedByUserId(1L)).thenReturn(25L);

        com.deepnote.dto.PageResult<NoteDTO> archived = noteService.getArchivedNotesPage(1L, 99, 20);
        com.deepnote.dto.PageResult<NoteDTO> trash = noteService.getTrashNotesPage(1L, 99, 20);

        assertEquals(25L, archived.getTotal());
        assertTrue(archived.getItems().isEmpty());
        assertEquals(25L, trash.getTotal());
        assertTrue(trash.getItems().isEmpty());
        verify(noteMapper, never()).findArchivedByUserIdPage(anyLong(), anyInt(), anyInt());
        verify(noteMapper, never()).findDeletedByUserIdPage(anyLong(), anyInt(), anyInt());
        verify(tagMapper, never()).findByNoteIds(anyList());
        verify(noteMapper, never()).findCollaboratorPermissions(anyLong(), anyList());
    }

    @Test
    void archivedAndTrashPages_normalizeInvalidPageAndSize() {
        Note archivedNote = Note.builder().id(41L).title("归档").authorId(1L).isArchived(true).build();
        when(noteMapper.countArchivedByUserId(1L)).thenReturn(1L);
        when(noteMapper.findArchivedByUserIdPage(1L, 0, 20)).thenReturn(List.of(archivedNote));
        when(noteMapper.countDeletedByUserId(1L)).thenReturn(0L);
        when(tagMapper.findByNoteIds(List.of(41L))).thenReturn(Collections.emptyList());
        when(noteMapper.findCollaboratorPermissions(eq(1L), anyList())).thenReturn(Collections.emptyList());

        com.deepnote.dto.PageResult<NoteDTO> archived = noteService.getArchivedNotesPage(1L, 0, -5);
        com.deepnote.dto.PageResult<NoteDTO> emptyTrash = noteService.getTrashNotesPage(1L, 1, 0);

        assertEquals(1, archived.getPage());
        assertEquals(20, archived.getSize());
        assertEquals(1, archived.getItems().size());
        assertEquals(0L, emptyTrash.getTotal());
        assertEquals(20, emptyTrash.getSize());
        verify(noteMapper, never()).findDeletedByUserIdPage(anyLong(), anyInt(), anyInt());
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
    void updateNote_tagsUnchanged_shouldNotWriteNoteTags() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Updated Title");
        inputDto.setContent("Updated Content");
        NoteDTO.TagDTO t1 = new NoteDTO.TagDTO();
        t1.setId(1L);
        t1.setName("重要");
        NoteDTO.TagDTO t2 = new NoteDTO.TagDTO();
        t2.setId(2L);
        t2.setName("工作");
        inputDto.setTags(List.of(t1, t2));

        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.update(any(Note.class))).thenReturn(1);
        when(noteMapper.findTagIdsByNoteId(1L)).thenReturn(List.of(1L, 2L));
        when(tagMapper.findByUserAndNames(1L, List.of("重要", "工作")))
                .thenReturn(List.of(
                        Tag.builder().id(1L).name("重要").userId(1L).build(),
                        Tag.builder().id(2L).name("工作").userId(1L).build()));
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.updateNote(1L, 1L, inputDto);

        verify(noteMapper, never()).deleteNoteTags(1L);
        verify(noteMapper, never()).deleteNoteTagsByIds(anyLong(), anyList());
        verify(noteMapper, never()).insertNoteTags(anyLong(), anyList());
    }

    @Test
    void updateNote_tagsDelta_shouldOnlyRemoveAndAddChangedTags() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Updated Title");
        inputDto.setContent("Updated Content");
        NoteDTO.TagDTO t2 = new NoteDTO.TagDTO();
        t2.setId(2L);
        t2.setName("工作");
        NoteDTO.TagDTO t3 = new NoteDTO.TagDTO();
        t3.setName("新标签");
        inputDto.setTags(List.of(t2, t3));

        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.update(any(Note.class))).thenReturn(1);
        when(noteMapper.findTagIdsByNoteId(1L)).thenReturn(List.of(1L, 2L));
        when(tagMapper.findByUserAndNames(1L, List.of("工作", "新标签")))
                .thenReturn(List.of(Tag.builder().id(2L).name("工作").userId(1L).build()));
        when(tagMapper.insertBatch(anyList())).thenAnswer(inv -> {
            List<Tag> tags = inv.getArgument(0);
            tags.get(0).setId(3L);
            return 1;
        });
        when(tagMapper.findByUserAndNamesForUpdate(1L, List.of("工作", "新标签")))
                .thenReturn(List.of(
                        Tag.builder().id(2L).name("工作").userId(1L).build(),
                        Tag.builder().id(3L).name("新标签").userId(1L).build()));
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.updateNote(1L, 1L, inputDto);

        verify(noteMapper, never()).deleteNoteTags(1L);
        verify(noteMapper).deleteNoteTagsByIds(1L, List.of(1L));
        verify(noteMapper).insertNoteTags(1L, List.of(3L));
    }

    @Test
    void findReadableNote_singleQueryAndPermissionCheck() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO result = noteService.findReadableNote(1L, 1L);

        assertNotNull(result);
        assertEquals("OWNER", result.getMyPermission());
        verify(noteMapper, times(1)).findById(1L);
        verify(noteMapper, never()).isCollaborator(1L, 1L);
        assertNull(noteService.findReadableNote(1L, 2L));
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
    void togglePinned_owner_shouldToggle() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO note = noteService.togglePinned(1L, 1L);

        verify(noteMapper).togglePinned(1L);
        assertNotNull(note);
    }

    @Test
    void togglePinned_nonOwner_shouldThrowForbidden() {
        when(noteMapper.findById(1L)).thenReturn(testNote);

        AppException ex = assertThrows(AppException.class, () -> noteService.togglePinned(1L, 2L));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(noteMapper, never()).togglePinned(anyLong());
    }

    @Test
    void setShareEnabled_ownerEnable_shouldGenerateToken() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO note = noteService.setShareEnabled(1L, 1L, true);

        org.mockito.ArgumentCaptor<String> tokenCaptor = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(noteMapper).updateShareState(org.mockito.ArgumentMatchers.eq(1L), tokenCaptor.capture(), org.mockito.ArgumentMatchers.eq(true));
        assertEquals(48, tokenCaptor.getValue().length());
    }

    @Test
    void setShareEnabled_keepTokenWhenAlreadyEnabled() {
        Note shared = Note.builder().id(1L).title("t").authorId(1L)
                .shareToken("a".repeat(48)).shareEnabled(true).build();
        when(noteMapper.findById(1L)).thenReturn(shared);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.setShareEnabled(1L, 1L, true);

        verify(noteMapper).updateShareState(org.mockito.ArgumentMatchers.eq(1L),
                org.mockito.ArgumentMatchers.eq("a".repeat(48)), org.mockito.ArgumentMatchers.eq(true));
    }

    @Test
    void setShareEnabled_disable_shouldClearToken() {
        Note shared = Note.builder().id(1L).title("t").authorId(1L)
                .shareToken("a".repeat(48)).shareEnabled(true).build();
        when(noteMapper.findById(1L)).thenReturn(shared);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.setShareEnabled(1L, 1L, false);

        verify(noteMapper).updateShareState(org.mockito.ArgumentMatchers.eq(1L),
                org.mockito.ArgumentMatchers.isNull(), org.mockito.ArgumentMatchers.eq(false));
    }

    @Test
    void setShareEnabled_adminCollaborator_canManage() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.isCollaborator(1L, 2L)).thenReturn(1);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("ADMIN");
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.setShareEnabled(1L, 2L, true);

        verify(noteMapper).updateShareState(org.mockito.ArgumentMatchers.eq(1L), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.eq(true));
    }

    @Test
    void setShareEnabled_viewCollaborator_shouldThrowForbidden() {
        when(noteMapper.findById(1L)).thenReturn(testNote);
        when(noteMapper.findCollaboratorPermission(1L, 2L)).thenReturn("VIEW");

        AppException ex = assertThrows(AppException.class, () -> noteService.setShareEnabled(1L, 2L, true));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(noteMapper, never()).updateShareState(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyBoolean());
    }

    @Test
    void getSharedNote_shouldReturnPublicContent() {
        Note shared = Note.builder().id(5L).title("公开笔记").noteType("richtext")
                .content("<p>hi</p>").authorName("solomon").build();
        when(noteMapper.findShareableByToken("tok")).thenReturn(shared);

        com.deepnote.dto.PublicNoteDTO dto = noteService.getSharedNote("tok");

        assertEquals("公开笔记", dto.getTitle());
        assertEquals("richtext", dto.getNoteType());
        assertEquals("<p>hi</p>", dto.getContent());
        assertEquals("solomon", dto.getAuthorName());
    }

    @Test
    void getSharedNote_invalidOrBlankToken_shouldThrowWithoutQuery() {
        AppException blank = assertThrows(AppException.class, () -> noteService.getSharedNote("  "));
        assertEquals(HttpStatus.NOT_FOUND, blank.getStatus());
        AppException tooLong = assertThrows(AppException.class, () -> noteService.getSharedNote("x".repeat(65)));
        assertEquals(HttpStatus.NOT_FOUND, tooLong.getStatus());
        verify(noteMapper, never()).findShareableByToken(org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void getNotes_batchLoadsTagsAndPermissionsWithoutNPlusOne() {
        Note shared1 = Note.builder().id(2L).title("Shared1").content("c2").authorId(9L).build();
        Note shared2 = Note.builder().id(3L).title("Shared2").content("c3").authorId(9L).build();
        when(noteMapper.countByUserId(1L)).thenReturn(3L);
        when(noteMapper.findByUserIdPage(1L, 0, 20)).thenReturn(List.of(testNote, shared1, shared2));

        com.deepnote.model.NoteTagRow tagRow = new com.deepnote.model.NoteTagRow();
        tagRow.setNoteId(2L);
        tagRow.setId(10L);
        tagRow.setName("协作");
        tagRow.setColor("#123456");
        when(tagMapper.findByNoteIds(List.of(1L, 2L, 3L))).thenReturn(List.of(tagRow));

        com.deepnote.model.NotePermissionRow p1 = new com.deepnote.model.NotePermissionRow();
        p1.setNoteId(2L);
        p1.setPermission("view");
        com.deepnote.model.NotePermissionRow p2 = new com.deepnote.model.NotePermissionRow();
        p2.setNoteId(3L);
        p2.setPermission("EDIT");
        when(noteMapper.findCollaboratorPermissions(eq(1L), eq(List.of(1L, 2L, 3L)))).thenReturn(List.of(p1, p2));

        List<NoteDTO> result = noteService.getNotesPage(1L, 1, 20).getItems();

        assertEquals(3, result.size());
        assertEquals("OWNER", result.get(0).getMyPermission());
        assertEquals("VIEW", result.get(1).getMyPermission());
        assertEquals("EDIT", result.get(2).getMyPermission());
        assertEquals(1, result.get(1).getTags().size());
        assertEquals("协作", result.get(1).getTags().get(0).getName());
        assertTrue(result.get(0).getTags().isEmpty());

        verify(tagMapper, times(1)).findByNoteIds(List.of(1L, 2L, 3L));
        verify(tagMapper, never()).findByNoteId(anyLong());
        verify(noteMapper, times(1)).findCollaboratorPermissions(eq(1L), anyList());
        verify(noteMapper, never()).findCollaboratorPermission(anyLong(), anyLong());
    }

    @Test
    void plainTextExtractor_stripsHtmlAndKeepsInlineWordsTogether() {
        String text = com.deepnote.util.PlainTextExtractor.fromHtml(
                "<style>.a{}</style><p>量<b>子计</b>算&nbsp;基础</p><script>bad()</script><p>a &lt; b &amp; c</p>");
        assertEquals("量子计算 基础 a < b & c", text);
    }

    @Test
    void plainTextExtractor_extractsSpreadsheetValuesWithoutJsonKeys() {
        String json = "{\"sheetOrder\":[\"sheet-001\"],\"sheets\":{\"sheet-001\":{\"name\":\"销售表\",\"cellData\":{\"0\":{\"1\":{\"v\":\"量子营收\"},\"2\":{\"f\":\"=B1*5\",\"v\":50}}}}}}";
        String text = com.deepnote.util.PlainTextExtractor.extract("spreadsheet", json);
        assertTrue(text.contains("量子营收"));
        assertTrue(text.contains("=B1*5"));
        assertFalse(text.contains("cellData"));
        assertFalse(text.contains("sheet-001"));
    }

    @Test
    void searchNotes_shouldReturnMatchingNotes() {
        // 搜索 SQL 不查 content，只查 content_text
        testNote.setContent(null);
        testNote.setContentText("这是一段包含 Test 关键词的正文内容，用于验证摘要生成。");
        when(noteMapper.getNgramTokenSize()).thenReturn(2);
        when(noteMapper.countFulltextByUserId(1L, "+test")).thenReturn(1L);
        when(noteMapper.searchByFulltextPage(1L, "+test", 0, 50)).thenReturn(List.of(testNote));

        com.deepnote.dto.PageResult<NoteDTO> page = noteService.searchNotes(1L, "Test", 1, 50);

        assertEquals(1L, page.getTotal());
        assertEquals(1, page.getItems().size());
        assertTrue(page.getItems().get(0).getSnippet().contains("Test"));
        assertFalse(page.getItems().get(0).getSnippet().contains("<p>"));
        assertNull(page.getItems().get(0).getContent());
        verify(noteMapper, never()).countKeywordByUserId(anyLong(), anyString());
        verify(noteMapper, never()).searchByKeywordPage(anyLong(), anyString(), anyInt(), anyInt());
    }

    @Test
    void searchNotes_multiTermKeyword_buildsBooleanAndQuery() {
        when(noteMapper.getNgramTokenSize()).thenReturn(2);
        when(noteMapper.countFulltextByUserId(eq(1L), anyString())).thenReturn(0L);

        noteService.searchNotes(1L, "人工智能 + Spring \"框架\"", 1, 50);

        verify(noteMapper).countFulltextByUserId(1L, "+人工智能 +spring +框架");
        verify(noteMapper, never()).searchByFulltextPage(anyLong(), anyString(), anyInt(), anyInt());
    }

    @Test
    void searchNotes_singleCharKeyword_fallsBackToLike() {
        when(noteMapper.getNgramTokenSize()).thenReturn(2);
        when(noteMapper.countKeywordByUserId(1L, "春")).thenReturn(1L);
        when(noteMapper.searchByKeywordPage(1L, "春", 0, 50)).thenReturn(List.of(testNote));

        List<NoteDTO> results = noteService.searchNotes(1L, " 春 ", 1, 50).getItems();

        assertEquals(1, results.size());
        verify(noteMapper, never()).countFulltextByUserId(anyLong(), anyString());
        verify(noteMapper, never()).searchByFulltextPage(anyLong(), anyString(), anyInt(), anyInt());
    }

    @Test
    void searchNotes_specialCharsOnly_fallsBackToLikeWithoutThrowing() {
        when(noteMapper.getNgramTokenSize()).thenReturn(2);
        when(noteMapper.countKeywordByUserId(1L, "\"()+-*~")).thenReturn(0L);

        List<NoteDTO> results = noteService.searchNotes(1L, "\"()+-*~", 1, 50).getItems();

        assertTrue(results.isEmpty());
        verify(noteMapper, never()).countFulltextByUserId(anyLong(), anyString());
        verify(noteMapper, never()).searchByKeywordPage(anyLong(), anyString(), anyInt(), anyInt());
    }

    @Test
    void searchNotes_fulltextError_fallsBackToLike() {
        when(noteMapper.getNgramTokenSize()).thenReturn(2);
        when(noteMapper.countFulltextByUserId(1L, "+全文搜索"))
                .thenThrow(new org.springframework.jdbc.BadSqlGrammarException("test", "sql", new java.sql.SQLException("no ft index")));
        when(noteMapper.countKeywordByUserId(1L, "全文搜索")).thenReturn(1L);
        when(noteMapper.searchByKeywordPage(1L, "全文搜索", 0, 50)).thenReturn(List.of(testNote));

        List<NoteDTO> results = noteService.searchNotes(1L, "全文搜索", 1, 50).getItems();

        assertEquals(1, results.size());
        verify(noteMapper).searchByKeywordPage(1L, "全文搜索", 0, 50);
    }

    @Test
    void searchNotes_explicitPagingReturnsPageMetaAndClampsSize() {
        when(noteMapper.getNgramTokenSize()).thenReturn(2);
        when(noteMapper.countFulltextByUserId(1L, "+量子")).thenReturn(25L);
        when(noteMapper.searchByFulltextPage(1L, "+量子", 10, 10)).thenReturn(List.of(testNote));
        when(tagMapper.findByNoteIds(List.of(1L))).thenReturn(Collections.emptyList());
        when(noteMapper.findCollaboratorPermissions(eq(1L), eq(List.of(1L)))).thenReturn(Collections.emptyList());

        com.deepnote.dto.PageResult<NoteDTO> page = noteService.searchNotes(1L, "量子", 2, 10);

        assertEquals(25L, page.getTotal());
        assertEquals(2, page.getPage());
        assertEquals(10, page.getSize());
        assertEquals(3L, page.getTotalPages());
        assertEquals(1, page.getItems().size());
        verify(noteMapper).searchByFulltextPage(1L, "+量子", 10, 10);
    }

    @Test
    void searchNotes_outOfRangePageSkipsDetailAndTagQueries() {
        when(noteMapper.getNgramTokenSize()).thenReturn(2);
        when(noteMapper.countFulltextByUserId(1L, "+量子")).thenReturn(25L);

        com.deepnote.dto.PageResult<NoteDTO> page = noteService.searchNotes(1L, "量子", 99, 10);

        assertEquals(25L, page.getTotal());
        assertTrue(page.getItems().isEmpty());
        verify(noteMapper, never()).searchByFulltextPage(anyLong(), anyString(), anyInt(), anyInt());
        verify(tagMapper, never()).findByNoteIds(anyList());
    }

    @Test
    void searchNotes_blankKeyword_returnsEmptyWithoutQuery() {
        assertTrue(noteService.searchNotes(1L, "   ", 1, 50).getItems().isEmpty());
        assertTrue(noteService.searchNotes(1L, null, 1, 50).getItems().isEmpty());
        verifyNoInteractions(noteMapper);
    }

    @Test
    void buildSnippet_centersWindowOnKeywordAndStripsHtml() {
        String html = "<p>开头</p>" + "<p>这里是中间铺垫文字，用来拉开距离。</p>".repeat(5)
                + "<p>核心关键词量子计算出现在正文深处&nbsp;&amp;带实体</p>" + "<p>后续补充说明文字</p>".repeat(12);

        String snippet = NoteService.buildSnippet(html, List.of("量子计算"), "量子计算");

        assertTrue(snippet.contains("量子计算"));
        assertFalse(snippet.contains("<p>"));
        assertTrue(snippet.contains("&带实体"));
        assertTrue(snippet.startsWith("…") && snippet.endsWith("…"));
        assertTrue(snippet.length() <= 104);
    }

    @Test
    void createNote_withTags_shouldSaveTagsInBatch() {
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
        when(tagMapper.findByUserAndNames(1L, List.of("important"))).thenReturn(Collections.emptyList());
        when(tagMapper.findByUserAndNamesForUpdate(1L, List.of("important")))
                .thenReturn(List.of(Tag.builder().id(1L).name("important").color("#FF0000").userId(1L).build()));
        when(noteMapper.findById(2L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        NoteDTO result = noteService.createNote(1L, inputDto);

        assertNotNull(result);
        verify(tagMapper).insertBatch(argThat(tags ->
                tags.size() == 1 && "important".equals(tags.get(0).getName())));
        verify(noteMapper).insertNoteTags(2L, List.of(1L));
        verify(tagMapper, never()).findByNameAndUserId(anyString(), anyLong());
        verify(tagMapper, never()).insert(any(Tag.class));
        verify(noteMapper, never()).insertNoteTag(anyLong(), anyLong());
    }

    @Test
    void createNote_mixedExistingDuplicateAndNewTags_usesFixedBatchQueries() {
        NoteDTO inputDto = new NoteDTO();
        inputDto.setTitle("Batch Tags");
        inputDto.setContent("Content");
        inputDto.setTags(List.of(tag("已有"), tag("新标签"), tag("已有"), tag("新标签")));

        Tag existing = Tag.builder().id(7L).name("已有").color("#111111").userId(1L).build();
        Tag created = Tag.builder().id(8L).name("新标签").color("#222222").userId(1L).build();

        when(userMapper.findById(1L)).thenReturn(testUser);
        when(noteMapper.insert(any(Note.class))).thenAnswer(invocation -> {
            Note n = invocation.getArgument(0);
            n.setId(2L);
            return 1;
        });
        when(tagMapper.findByUserAndNames(1L, List.of("已有", "新标签"))).thenReturn(List.of(existing));
        when(tagMapper.findByUserAndNamesForUpdate(1L, List.of("已有", "新标签")))
                .thenReturn(List.of(existing, created));
        when(noteMapper.findById(2L)).thenReturn(testNote);
        when(tagMapper.findByNoteId(1L)).thenReturn(Collections.emptyList());

        noteService.createNote(1L, inputDto);

        verify(tagMapper).findByUserAndNames(1L, List.of("已有", "新标签"));
        verify(tagMapper).findByUserAndNamesForUpdate(1L, List.of("已有", "新标签"));
        verify(tagMapper).insertBatch(argThat(tags ->
                tags.size() == 1 && "新标签".equals(tags.get(0).getName())));
        verify(noteMapper).insertNoteTags(2L, List.of(7L, 8L));
        verify(noteMapper, never()).insertNoteTag(anyLong(), anyLong());
    }

    @Test
    void getNotesPage_listDtoOmitsContent() {
        Note listRow = Note.builder().id(5L).title("列表行").authorId(1L).contentText("纯文本摘要").build();
        when(noteMapper.countByUserId(1L)).thenReturn(1L);
        when(noteMapper.findByUserIdPage(1L, 0, 20)).thenReturn(List.of(listRow));
        when(tagMapper.findByNoteIds(List.of(5L))).thenReturn(Collections.emptyList());
        when(noteMapper.findCollaboratorPermissions(eq(1L), anyList())).thenReturn(Collections.emptyList());

        NoteDTO dto = noteService.getNotesPage(1L, 1, 20).getItems().get(0);

        assertEquals("列表行", dto.getTitle());
        assertNull(dto.getContent());
    }

    private NoteDTO.TagDTO tag(String name) {
        NoteDTO.TagDTO tagDto = new NoteDTO.TagDTO();
        tagDto.setName(name);
        return tagDto;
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
