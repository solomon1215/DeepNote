package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.mapper.TagMapper;
import com.fullnotebook.model.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TagServiceTest {

    @Mock
    private TagMapper tagMapper;

    @InjectMocks
    private TagService tagService;

    @Test
    void createTag_concurrentDuplicateKey_returnsExistingTag() {
        Tag input = Tag.builder().name("重要").color("#FF0000").build();
        Tag concurrent = Tag.builder().id(9L).name("重要").color("#1E3A5F").userId(1L).build();
        when(tagMapper.findByNameAndUserId("重要", 1L)).thenReturn(null, concurrent);
        when(tagMapper.insert(any(Tag.class))).thenThrow(new DuplicateKeyException("uk_user_tag"));

        Tag result = tagService.createTag(1L, input);

        assertSame(concurrent, result);
        verify(tagMapper, times(2)).findByNameAndUserId("重要", 1L);
    }

    @Test
    void updateTag_renameToExistingName_returnsBadRequest() {
        Tag existing = Tag.builder().id(1L).name("旧名").color("#FF0000").userId(1L).build();
        Tag input = Tag.builder().name("新名").color("#FF0000").build();
        when(tagMapper.findById(1L)).thenReturn(existing);
        when(tagMapper.update(any(Tag.class))).thenThrow(new DuplicateKeyException("uk_user_tag"));

        AppException ex = assertThrows(AppException.class, () -> tagService.updateTag(1L, 1L, input));

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
    }
}
