package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AvatarServiceTest {

    @Mock private UserMapper userMapper;
    @Mock private FileStorageService fileStorageService;

    private AvatarService service;

    private static final byte[] PNG_MAGIC = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};

    @BeforeEach
    void setUp() {
        service = new AvatarService(userMapper, fileStorageService);
    }

    private User user(Long id, String avatar) {
        return User.builder().id(id).username("u").email("u@t.com").avatar(avatar).build();
    }

    @Test
    void uploadValidPngStoresUpdatesAndReturnsUrl() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "me.png", "image/png", PNG_MAGIC);
        when(userMapper.findById(7L)).thenReturn(user(7L, null));

        String url = service.uploadAvatar(7L, file);

        assertThat(url).startsWith(AvatarService.URL_PREFIX).endsWith(".png");
        @SuppressWarnings("unchecked")
        ArgumentCaptor<String> pathCaptor = ArgumentCaptor.forClass(String.class);
        verify(fileStorageService).store(pathCaptor.capture(), any(InputStream.class), eq("image/png"));
        assertThat(pathCaptor.getValue()).startsWith("avatars/");
        verify(userMapper).updateAvatar(7L, url);
    }

    @Test
    void uploadReplacesOldAvatarAndDeletesOldFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "me.png", "image/png", PNG_MAGIC);
        String oldUrl = AvatarService.URL_PREFIX + "11111111111111111111111111111111.png";
        when(userMapper.findById(7L)).thenReturn(user(7L, oldUrl));

        String url = service.uploadAvatar(7L, file);

        verify(userMapper).updateAvatar(7L, url);
        // 旧头像物理文件被删除（按月份目录尝试）
        verify(fileStorageService, atLeastOnce()).delete(contains("11111111111111111111111111111111.png"));
    }

    @Test
    void oversizeFileRejected() {
        byte[] big = new byte[(int) (2L * 1024 * 1024 + 1)];
        MockMultipartFile file = new MockMultipartFile("file", "me.png", "image/png", big);
        assertThatThrownBy(() -> service.uploadAvatar(7L, file))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("2MB");
        verifyNoInteractions(fileStorageService);
    }

    @Test
    void unsupportedExtensionRejected() {
        MockMultipartFile file = new MockMultipartFile("file", "me.svg", "image/svg+xml", "<svg/>".getBytes(StandardCharsets.UTF_8));
        assertThatThrownBy(() -> service.uploadAvatar(7L, file))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("仅支持");
        verifyNoInteractions(fileStorageService);
    }

    @Test
    void magicMismatchRejected() {
        MockMultipartFile file = new MockMultipartFile("file", "me.png", "image/png", "not a png".getBytes(StandardCharsets.UTF_8));
        assertThatThrownBy(() -> service.uploadAvatar(7L, file))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("格式不符");
        verifyNoInteractions(fileStorageService);
    }

    @Test
    void storeFailureRollsBackWithoutDbUpdate() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "me.png", "image/png", PNG_MAGIC);
        doThrow(new IOException("disk full")).when(fileStorageService)
                .store(anyString(), any(InputStream.class), anyString());

        assertThatThrownBy(() -> service.uploadAvatar(7L, file))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("保存失败");
        verify(userMapper, never()).updateAvatar(anyLong(), anyString());
    }

    @Test
    void removeAvatarClearsFieldAndDeletesFile() throws Exception {
        String oldUrl = AvatarService.URL_PREFIX + "22222222222222222222222222222222.png";
        when(userMapper.findById(7L)).thenReturn(user(7L, oldUrl));

        service.removeAvatar(7L);

        verify(userMapper).updateAvatar(7L, null);
        verify(fileStorageService, atLeastOnce()).delete(contains("22222222222222222222222222222222.png"));
    }

    @Test
    void openAvatarRejectsUnsafeFileName() {
        assertThatThrownBy(() -> service.openAvatar("../../etc/passwd"))
                .isInstanceOf(AppException.class)
                .hasMessageContaining("头像不存在");
    }

    @Test
    void openAvatarReturnsResourceForValidName() throws Exception {
        when(fileStorageService.open(contains("33333333333333333333333333333333.png")))
                .thenReturn(new ByteArrayInputStream(PNG_MAGIC));

        AvatarService.AvatarResource res = service.openAvatar("33333333333333333333333333333333.png");

        assertThat(res.mimeType()).isEqualTo("image/png");
    }
}
