package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.NoteDTO;
import com.deepnote.mapper.CommentMapper;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.Note;
import com.deepnote.model.NoteComment;
import com.deepnote.model.Notification;
import com.deepnote.model.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CommentServiceTest {

    @Mock
    private CommentMapper commentMapper;

    @Mock
    private NoteService noteService;

    @Mock
    private NoteMapper noteMapper;

    @Mock
    private UserMapper userMapper;

    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private CommentService commentService;

    private NoteDTO editableNote;

    @BeforeEach
    void setUp() {
        editableNote = new NoteDTO();
        editableNote.setId(10L);
        editableNote.setAuthorId(1L);
        editableNote.setMyPermission("OWNER");
    }

    private void stubReadable(String permission, Long authorId) {
        NoteDTO dto = new NoteDTO();
        dto.setId(10L);
        dto.setAuthorId(authorId);
        dto.setMyPermission(permission);
        when(noteService.getNote(10L, 1L)).thenReturn(dto);
    }

    @Test
    void addComment_owner_insertsAndNoSelfNotification() {
        stubReadable("OWNER", 1L);
        when(commentMapper.insert(any(NoteComment.class))).thenAnswer(inv -> {
            inv.getArgument(0, NoteComment.class).setId(100L);
            return 1;
        });
        NoteComment saved = NoteComment.builder().id(100L).content("hello").userId(1L).build();
        when(commentMapper.findById(100L)).thenReturn(saved);
        when(noteMapper.findCollaboratorsByNoteId(10L)).thenReturn(List.of());
        when(noteMapper.findById(10L)).thenReturn(Note.builder().id(10L).authorId(1L).build());
        when(userMapper.findById(1L)).thenReturn(User.builder().id(1L).username("author").build());

        NoteComment result = commentService.addComment(10L, 1L, "hello", null);

        assertEquals(100L, result.getId());
        verify(commentMapper).insert(any(NoteComment.class));
        // 自己评论自己的笔记：作者也是自己，不应产生任何通知
        verify(notificationService, never()).create(anyLong(), anyLong(), anyString(), anyLong(), anyString());
    }

    @Test
    void addComment_viewer_forbidden() {
        stubReadable("VIEW", 1L);
        AppException ex = assertThrows(AppException.class,
                () -> commentService.addComment(10L, 1L, "hi", null));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(commentMapper, never()).insert(any());
    }

    @Test
    void addComment_blankContent_badRequest() {
        stubReadable("OWNER", 1L);
        AppException ex = assertThrows(AppException.class,
                () -> commentService.addComment(10L, 1L, "   ", null));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
    }

    @Test
    void addComment_mentionParticipant_createsMentionNotification() {
        stubReadable("OWNER", 1L);
        when(commentMapper.insert(any(NoteComment.class))).thenAnswer(inv -> {
            inv.getArgument(0, NoteComment.class).setId(101L);
            return 1;
        });
        when(commentMapper.findById(101L)).thenReturn(NoteComment.builder().id(101L).build());
        User collaborator = User.builder().id(2L).username("xiaoming").build();
        when(noteMapper.findCollaboratorsByNoteId(10L)).thenReturn(List.of(collaborator));
        when(noteMapper.findById(10L)).thenReturn(Note.builder().id(10L).authorId(1L).build());
        when(userMapper.findById(1L)).thenReturn(User.builder().id(1L).username("author").build());

        commentService.addComment(10L, 1L, "请 @xiaoming 看一下，@ outsider 无效", null);

        ArgumentCaptor<Long> recipient = ArgumentCaptor.forClass(Long.class);
        ArgumentCaptor<String> type = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(1)).create(recipient.capture(), eq(1L), type.capture(), eq(10L), anyString());
        assertEquals(2L, recipient.getValue());
        assertEquals(Notification.TYPE_MENTION, type.getValue());
    }

    @Test
    void addComment_mentionAuthor_dedupesSingleNotification() {
        stubReadable("OWNER", 1L);
        when(commentMapper.insert(any(NoteComment.class))).thenAnswer(inv -> {
            inv.getArgument(0, NoteComment.class).setId(102L);
            return 1;
        });
        when(commentMapper.findById(102L)).thenReturn(NoteComment.builder().id(102L).build());
        // 作者也是协作者场景不存在，这里作者被 @ 且是接收者：仅 MENTION，不再发 COMMENT
        when(noteMapper.findCollaboratorsByNoteId(10L)).thenReturn(List.of());
        when(noteMapper.findById(10L)).thenReturn(Note.builder().id(10L).authorId(1L).build());
        when(userMapper.findById(1L)).thenReturn(User.builder().id(1L).username("author").build());

        commentService.addComment(10L, 1L, "@author 检查下", null);

        verify(notificationService, never()).create(anyLong(), anyLong(), anyString(), anyLong(), anyString());
    }

    @Test
    void addComment_replyToOtherNoteComment_badRequest() {
        stubReadable("OWNER", 1L);
        NoteComment parent = NoteComment.builder().id(200L).noteId(999L).userId(2L).build();
        when(commentMapper.findById(200L)).thenReturn(parent);

        AppException ex = assertThrows(AppException.class,
                () -> commentService.addComment(10L, 1L, "reply", 200L));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
    }

    @Test
    void addComment_reply_createsReplyAndCommentNotifications() {
        stubReadable("OWNER", 1L);
        NoteComment parent = NoteComment.builder().id(200L).noteId(10L).userId(3L).build();
        when(commentMapper.findById(200L)).thenReturn(parent);
        when(commentMapper.insert(any(NoteComment.class))).thenAnswer(inv -> {
            inv.getArgument(0, NoteComment.class).setId(103L);
            return 1;
        });
        when(commentMapper.findById(103L)).thenReturn(NoteComment.builder().id(103L).build());
        when(noteMapper.findCollaboratorsByNoteId(10L)).thenReturn(List.of());
        when(noteMapper.findById(10L)).thenReturn(Note.builder().id(10L).authorId(1L).build());
        when(userMapper.findById(1L)).thenReturn(User.builder().id(1L).username("author").build());

        commentService.addComment(10L, 1L, "收到", 200L);

        // 操作者 1L 就是作者本人，COMMENT 通知自通知跳过，只剩 REPLY 给 3L
        ArgumentCaptor<Long> recipient = ArgumentCaptor.forClass(Long.class);
        ArgumentCaptor<String> type = ArgumentCaptor.forClass(String.class);
        verify(notificationService, times(1)).create(recipient.capture(), eq(1L), type.capture(), eq(10L), anyString());
        assertEquals(3L, recipient.getValue());
        assertEquals(Notification.TYPE_REPLY, type.getValue());
    }

    @Test
    void deleteComment_thirdParty_forbidden() {
        // 调用者 1L 对笔记只有 EDIT 权限，既不是评论作者(5L)也不是笔记所有者(9L)
        NoteDTO dto = new NoteDTO();
        dto.setId(10L);
        dto.setAuthorId(9L);
        dto.setMyPermission("EDIT");
        when(noteService.getNote(10L, 1L)).thenReturn(dto);
        NoteComment comment = NoteComment.builder().id(300L).noteId(10L).userId(5L).build();
        when(commentMapper.findById(300L)).thenReturn(comment);

        AppException ex = assertThrows(AppException.class,
                () -> commentService.deleteComment(10L, 300L, 1L));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        verify(commentMapper, never()).softDeleteById(anyLong());
    }

    @Test
    void deleteComment_commentOwner_ok() {
        NoteDTO dto = new NoteDTO();
        dto.setId(10L);
        dto.setAuthorId(9L);
        dto.setMyPermission("EDIT");
        when(noteService.getNote(10L, 1L)).thenReturn(dto);
        NoteComment comment = NoteComment.builder().id(300L).noteId(10L).userId(1L).build();
        when(commentMapper.findById(300L)).thenReturn(comment);

        assertDoesNotThrow(() -> commentService.deleteComment(10L, 300L, 1L));
        verify(commentMapper).softDeleteById(300L);
    }

    @Test
    void deleteComment_noteOwnerCanDeleteOthers() {
        stubReadable("OWNER", 1L);
        NoteComment comment = NoteComment.builder().id(301L).noteId(10L).userId(5L).build();
        when(commentMapper.findById(301L)).thenReturn(comment);

        assertDoesNotThrow(() -> commentService.deleteComment(10L, 301L, 1L));
        verify(commentMapper).softDeleteById(301L);
    }
}
