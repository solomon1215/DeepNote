package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.NoteVersionDTO;
import com.fullnotebook.mapper.NoteVersionMapper;
import com.fullnotebook.mapper.UserMapper;
import com.fullnotebook.model.NoteVersion;
import com.fullnotebook.model.User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;

@Service
public class NoteVersionService {

    private static final Set<String> CLIENT_SOURCES = Set.of("MANUAL", "AUTO");
    private static final long AUTO_COOLDOWN_MINUTES = 5;
    private static final int MAX_AUTO_VERSIONS_PER_NOTE = 50;
    private static final int MAX_MANUAL_VERSIONS_PER_NOTE = 100;

    private final NoteVersionMapper versionMapper;
    private final NoteService noteService;
    private final UserMapper userMapper;

    public NoteVersionService(NoteVersionMapper versionMapper, NoteService noteService, UserMapper userMapper) {
        this.versionMapper = versionMapper;
        this.noteService = noteService;
        this.userMapper = userMapper;
    }

    public List<NoteVersionDTO> listVersions(Long noteId, Long userId) {
        noteService.assertCanRead(noteId, userId);
        return versionMapper.findListByNoteId(noteId).stream().map(v -> toDTO(v, false)).toList();
    }

    public NoteVersionDTO getVersion(Long noteId, Long versionId, Long userId) {
        noteService.assertCanRead(noteId, userId);
        NoteVersion version = requireBelongingVersion(noteId, versionId);
        return toDTO(version, true);
    }

    @Transactional
    public NoteVersionDTO.CreateResult createVersion(Long noteId, Long userId, String title, String content,
                                                     String source, String summary) {
        noteService.requireWritableNote(noteId, userId);
        String normalizedSource = (source == null || !CLIENT_SOURCES.contains(source)) ? "MANUAL" : source;
        String safeContent = content == null ? "" : content;
        String safeTitle = title == null ? "" : title;
        String hash = contentHash(safeTitle, safeContent);

        NoteVersion latest = versionMapper.findLatestByNoteId(noteId);
        if (latest != null && hash.equals(latest.getContentHash())) {
            return NoteVersionDTO.CreateResult.builder()
                .created(false)
                .message("内容与最新版本一致，无需重复存档")
                .build();
        }

        if ("AUTO".equals(normalizedSource) && latest != null && latest.getCreatedAt() != null) {
            if (latest.getCreatedAt().plusMinutes(AUTO_COOLDOWN_MINUTES).isAfter(LocalDateTime.now())) {
                return NoteVersionDTO.CreateResult.builder()
                    .created(false)
                    .message("距离上次存档不足 5 分钟，已跳过自动存档")
                    .build();
            }
        }

        User creator = userMapper.findById(userId);
        String creatorName = creator != null && creator.getUsername() != null ? creator.getUsername() : "未知用户";
        String defaultSummary = "AUTO".equals(normalizedSource) ? "定时自动存档" : "手动保存版本";
        NoteVersion saved = insertNewVersion(noteId, safeTitle, safeContent, normalizedSource,
            (summary == null || summary.isBlank()) ? defaultSummary : summary.trim(),
            creatorName, hash);
        versionMapper.pruneAutoVersions(noteId, MAX_AUTO_VERSIONS_PER_NOTE);
        versionMapper.pruneManualVersions(noteId, MAX_MANUAL_VERSIONS_PER_NOTE);

        return NoteVersionDTO.CreateResult.builder()
            .created(true)
            .message("已保存版本 #" + saved.getVersionNumber())
            .version(toDTO(saved, true))
            .build();
    }

    /**
     * 回滚前置校验 + 自动备份当前版本，返回目标版本快照。
     * 前端拿到快照后写入 Y.Doc 通过 CRDT 广播给所有在线协作者，保证双表与内存状态一致收敛。
     */
    @Transactional
    public NoteVersionDTO restoreVersion(Long noteId, Long versionId, Long userId,
                                         String currentTitle, String currentContent) {
        noteService.requireWritableNote(noteId, userId);
        NoteVersion target = requireBelongingVersion(noteId, versionId);

        String safeCurrentContent = currentContent == null ? "" : currentContent;
        User operator = userMapper.findById(userId);
        String operatorName = operator != null && operator.getUsername() != null ? operator.getUsername() : "未知用户";

        String targetHash = contentHash(target.getTitle() == null ? "" : target.getTitle(), target.getContent());
        String currentHash = contentHash(currentTitle == null ? "" : currentTitle, safeCurrentContent);
        if (!currentHash.equals(targetHash)) {
            insertNewVersion(noteId, currentTitle == null ? "" : currentTitle, safeCurrentContent,
                "PRE_RESTORE", "回滚到 #" + target.getVersionNumber() + " 前的自动备份", operatorName, currentHash);
        }

        return toDTO(target, true);
    }

    @Transactional
    public void deleteVersion(Long noteId, Long versionId, Long userId) {
        noteService.assertIsOwner(noteId, userId);
        NoteVersion version = requireBelongingVersion(noteId, versionId);
        versionMapper.deleteById(version.getId());
    }

    private NoteVersion insertNewVersion(Long noteId, String title, String content, String source,
                                         String summary, String creatorName, String hash) {
        int nextNumber = versionMapper.maxVersionNumber(noteId) + 1;
        NoteVersion version = NoteVersion.builder()
            .noteId(noteId)
            .versionNumber(nextNumber)
            .title(title)
            .content(content)
            .source(source)
            .summary(summary)
            .creatorName(creatorName)
            .charCount(countPlainChars(content))
            .contentHash(hash)
            .build();
        versionMapper.insertVersion(version);
        if (version.getCreatedAt() == null) {
            version.setCreatedAt(LocalDateTime.now());
        }
        return version;
    }

    private NoteVersion requireBelongingVersion(Long noteId, Long versionId) {
        NoteVersion version = versionMapper.findById(versionId);
        if (version == null || !noteId.equals(version.getNoteId())) {
            throw AppException.notFound("版本不存在或不属于该笔记");
        }
        return version;
    }

    private String contentHash(String title, String content) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest((title + "\n" + content).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private int countPlainChars(String html) {
        if (html == null || html.isEmpty()) return 0;
        String plain = html.replaceAll("<[^>]+>", "").replaceAll("\\s+", " ").trim();
        return plain.length();
    }

    private NoteVersionDTO toDTO(NoteVersion v, boolean includeContent) {
        return NoteVersionDTO.builder()
            .id(v.getId())
            .noteId(v.getNoteId())
            .versionNumber(v.getVersionNumber())
            .title(v.getTitle())
            .content(includeContent ? v.getContent() : null)
            .source(v.getSource())
            .summary(v.getSummary())
            .creatorName(v.getCreatorName())
            .charCount(v.getCharCount())
            .createdAt(v.getCreatedAt())
            .build();
    }

}
