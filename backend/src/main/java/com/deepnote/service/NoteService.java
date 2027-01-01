package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.dto.NoteDTO;
import com.deepnote.dto.PageResult;
import com.deepnote.dto.PublicNoteDTO;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.mapper.TagMapper;
import com.deepnote.mapper.UserMapper;
import com.deepnote.model.Note;
import com.deepnote.model.NotePermissionRow;
import com.deepnote.model.NoteTagRow;
import com.deepnote.model.Notification;
import com.deepnote.model.Tag;
import com.deepnote.model.User;
import com.deepnote.util.PlainTextExtractor;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class NoteService {

    private static final Logger log = LoggerFactory.getLogger(NoteService.class);

    private static final String[] DEFAULT_TAG_COLORS =
            {"#1E3A5F", "#FF6B35", "#4CAF50", "#2196F3", "#9C27B0", "#E53E3E", "#00BCD4", "#FF9800"};
    private static final int SEARCH_LIMIT = 50;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 100;
    private static final int MAX_KEYWORD_LENGTH = 100;
    private static final int MAX_MATCH_TERMS = 12;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final NoteMapper noteMapper;
    private final TagMapper tagMapper;
    private final UserMapper userMapper;
    private final CollabNotifier collabNotifier;
    private final FileAssetService fileAssetService;
    private final NotificationService notificationService;
    private final FolderService folderService;
    private final NoteLinkService noteLinkService;

    private volatile int ngramTokenSize = -1;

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

    /** AI 工具等需要自定义拒绝文案的场景：单次查库 + 权限校验，不存在或无权返回 null */
    public NoteDTO findReadableNote(Long noteId, Long userId) {
        Note note = noteMapper.findById(noteId);
        if (note == null) {
            return null;
        }
        String role = resolveRole(note, userId);
        return role == null ? null : toDTO(note, userId, role);
    }

    /** 轻量读权限判定，只查笔记与角色，不查标签/正文 */
    public boolean canRead(Long noteId, Long userId) {
        Note note = noteMapper.findById(noteId);
        return note != null && resolveRole(note, userId) != null;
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

    public PageResult<NoteDTO> getNotesPage(Long userId, int page, int size) {
        return getNotesPage(userId, page, size, "updated");
    }

    /** sort=created 按创建时间倒序（全部笔记），其余默认按最近编辑倒序 */
    public PageResult<NoteDTO> getNotesPage(Long userId, int page, int size, String sort) {
        boolean byCreated = "created".equalsIgnoreCase(sort);
        return queryPage(userId, page, size,
                () -> noteMapper.countByUserId(userId),
                (offset, limit) -> byCreated
                        ? noteMapper.findByUserIdPageByCreated(userId, offset, limit)
                        : noteMapper.findByUserIdPage(userId, offset, limit));
    }

    /** 文件夹视图：仅作者本人在该文件夹（直接归属）的笔记 */
    public PageResult<NoteDTO> getFolderNotesPage(Long userId, Long folderId, int page, int size) {
        return queryPage(userId, page, size,
                () -> noteMapper.countByFolder(userId, folderId),
                (offset, limit) -> noteMapper.findByFolderPage(userId, folderId, offset, limit));
    }

    /** 移动笔记到指定文件夹（null 移回根目录）；仅笔记作者可移动 */
    public void moveNoteToFolder(Long userId, Long noteId, Long folderId) {
        Note note = noteMapper.findById(noteId);
        if (note == null || Boolean.TRUE.equals(note.getIsDeleted())) {
            throw AppException.notFound("笔记不存在");
        }
        if (!note.getAuthorId().equals(userId)) {
            throw AppException.forbidden("只有笔记作者可以移动笔记");
        }
        folderService.moveNoteToFolder(userId, noteId, folderId);
    }

    public PageResult<NoteDTO> getFavoriteNotesPage(Long userId, int page, int size) {
        return queryPage(userId, page, size,
                () -> noteMapper.countFavoritesByUserId(userId),
                (offset, limit) -> noteMapper.findFavoritesByUserIdPage(userId, offset, limit));
    }

    public PageResult<NoteDTO> getCollaboratedNotesPage(Long userId, int page, int size) {
        return queryPage(userId, page, size,
                () -> noteMapper.countCollaboratedByUserId(userId),
                (offset, limit) -> noteMapper.findCollaboratedByUserIdPage(userId, offset, limit));
    }

    public PageResult<NoteDTO> getArchivedNotesPage(Long userId, int page, int size) {
        return queryPage(userId, page, size,
                () -> noteMapper.countArchivedByUserId(userId),
                (offset, limit) -> noteMapper.findArchivedByUserIdPage(userId, offset, limit));
    }

    public PageResult<NoteDTO> getTrashNotesPage(Long userId, int page, int size) {
        return queryPage(userId, page, size,
                () -> noteMapper.countDeletedByUserId(userId),
                (offset, limit) -> noteMapper.findDeletedByUserIdPage(userId, offset, limit));
    }

    private PageResult<NoteDTO> queryPage(Long userId, int page, int size,
                                          java.util.function.LongSupplier countSupplier,
                                          java.util.function.BiFunction<Integer, Integer, List<Note>> pageQuery) {
        int safePage = Math.max(1, page);
        int safeSize = size < 1 ? DEFAULT_PAGE_SIZE : Math.min(size, MAX_PAGE_SIZE);
        long total = countSupplier.getAsLong();
        long offset = (long) (safePage - 1) * safeSize;
        // 空结果或页码超出范围时直接返回，省掉详情与标签/权限查询
        if (total == 0 || offset >= total) {
            return PageResult.of(List.of(), total, safePage, safeSize);
        }
        List<Note> notes = pageQuery.apply((int) offset, safeSize);
        return PageResult.of(toDTOList(notes, userId), total, safePage, safeSize);
    }

    public NoteDTO getNote(Long noteId, Long userId) {
        return toDTO(requireReadableNote(noteId, userId), userId);
    }

    @Transactional
    /** 反向链接：有读权限即可查看，来源笔记限定与目标同作者（防跨用户标题泄露） */
    public List<com.deepnote.dto.BacklinkDTO> getBacklinks(Long noteId, Long userId) {
        Note note = requireReadableNote(noteId, userId);
        return noteLinkService.getBacklinks(noteId, note.getAuthorId());
    }

    @Transactional
    public NoteDTO createNote(Long userId, NoteDTO dto) {
        User user = userMapper.findById(userId);
        if (user == null) {
            throw AppException.notFound("用户不存在");
        }

        String noteType = dto.getNoteType() != null ? dto.getNoteType() : "richtext";
        // 建到文件夹里：校验目标文件夹属于当前用户（null 表示根目录，不校验）
        if (dto.getFolderId() != null) {
            folderService.assertOwnedFolder(userId, dto.getFolderId());
        }
        Note note = Note.builder()
                .title(dto.getTitle())
                .noteType(noteType)
                .content(dto.getContent())
                .contentText(PlainTextExtractor.extract(noteType, dto.getContent()))
                .authorId(userId)
                .folderId(dto.getFolderId())
                .build();

        noteMapper.insert(note);
        fileAssetService.claimUnboundImages(userId, note.getId(), note.getContent());
        noteLinkService.syncNoteLinks(note.getId(), userId, noteType, note.getContent());

        attachTags(note.getId(), userId, dto.getTags());

        return getNote(note.getId(), userId);
    }

    @Transactional
    public NoteDTO updateNote(Long noteId, Long userId, NoteDTO dto) {
        Note note = requireWritableNote(noteId, userId);

        note.setTitle(dto.getTitle());
        note.setNoteType(dto.getNoteType() != null ? dto.getNoteType() : note.getNoteType());
        note.setContent(dto.getContent());
        note.setContentText(PlainTextExtractor.extract(note.getNoteType(), note.getContent()));
        noteMapper.update(note);
        fileAssetService.claimUnboundImages(userId, noteId, note.getContent());
        noteLinkService.syncNoteLinks(noteId, note.getAuthorId(), note.getNoteType(), note.getContent());

        if (dto.getTags() != null) {
            syncNoteTags(noteId, userId, dto.getTags());
        }

        return getNote(noteId, userId);
    }

    @Transactional
    public void deleteNote(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.softDeleteById(noteId);
    }

    public NoteDTO restoreNote(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.restoreNote(noteId);
        return getNote(noteId, userId);
    }

    @Transactional
    public void permanentDeleteNote(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        fileAssetService.deleteImagesForNote(noteId);
        noteMapper.deleteNoteTags(noteId);
        noteMapper.permanentDeleteById(noteId);
    }

    public NoteDTO toggleFavorite(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.toggleFavorite(noteId);
        return getNote(noteId, userId);
    }

    /** 置顶切换不改 updated_at，因此直接返回切换后的最新详情 */
    public NoteDTO togglePinned(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.togglePinned(noteId);
        return getNote(noteId, userId);
    }

    /** 开启/关闭公开分享链接；仅所有者与管理员可操作。开启时令牌不变，关闭后令牌清空（旧链接立即失效） */
    @Transactional
    public NoteDTO setShareEnabled(Long noteId, Long userId, boolean enabled) {
        Note note = requireCollaboratorManager(noteId, userId);
        String token = null;
        if (enabled) {
            token = (Boolean.TRUE.equals(note.getShareEnabled()) && note.getShareToken() != null)
                    ? note.getShareToken()
                    : generateShareToken();
        }
        noteMapper.updateShareState(noteId, token, enabled);
        return getNote(noteId, userId);
    }

    /** 免登录读取公开分享的笔记；令牌走唯一索引点查 */
    public PublicNoteDTO getSharedNote(String token) {
        if (token == null || token.isBlank() || token.length() > 64) {
            throw AppException.notFound("分享链接不存在或已关闭");
        }
        Note note = noteMapper.findShareableByToken(token);
        if (note == null) {
            throw AppException.notFound("分享链接不存在或已关闭");
        }
        PublicNoteDTO dto = new PublicNoteDTO();
        dto.setTitle(note.getTitle());
        dto.setNoteType(note.getNoteType());
        dto.setContent(note.getContent());
        dto.setAuthorName(note.getAuthorName());
        dto.setUpdatedAt(note.getUpdatedAt());
        return dto;
    }

    private String generateShareToken() {
        byte[] bytes = new byte[24];
        SECURE_RANDOM.nextBytes(bytes);
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
        }
        return sb.toString();
    }

    public NoteDTO toggleArchive(Long noteId, Long userId) {
        assertIsOwner(noteId, userId);
        noteMapper.toggleArchive(noteId);
        return getNote(noteId, userId);
    }

    public PageResult<NoteDTO> searchNotes(Long userId, String keyword, int page, int size) {
        if (keyword == null || keyword.isBlank()) {
            return PageResult.of(List.of(), 0, Math.max(1, page), normalizeSize(size));
        }
        String trimmed = keyword.trim();
        if (trimmed.length() > MAX_KEYWORD_LENGTH) {
            trimmed = trimmed.substring(0, MAX_KEYWORD_LENGTH);
        }

        final String queryKeyword = trimmed;
        int safePage = Math.max(1, page);
        int safeSize = normalizeSize(size);
        long offset = (long) (safePage - 1) * safeSize;

        List<String> terms = extractSearchTerms(trimmed, resolveNgramTokenSize());
        List<Note> notes;
        long total;
        if (!terms.isEmpty()) {
            String matchQuery = terms.stream().map(t -> "+" + t).collect(Collectors.joining(" "));
            try {
                total = noteMapper.countFulltextByUserId(userId, matchQuery);
                notes = fetchSearchPage(offset,
                        () -> noteMapper.searchByFulltextPage(userId, matchQuery, (int) offset, safeSize), total);
            } catch (DataAccessException ex) {
                log.warn("ngram 全文检索失败，降级为 LIKE 搜索: {}", ex.getMessage());
                total = noteMapper.countKeywordByUserId(userId, queryKeyword);
                notes = fetchSearchPage(offset,
                        () -> noteMapper.searchByKeywordPage(userId, queryKeyword, (int) offset, safeSize), total);
            }
        } else {
            total = noteMapper.countKeywordByUserId(userId, queryKeyword);
            notes = fetchSearchPage(offset,
                    () -> noteMapper.searchByKeywordPage(userId, queryKeyword, (int) offset, safeSize), total);
        }

        List<NoteDTO> result = toDTOList(notes, userId);
        for (int i = 0; i < notes.size(); i++) {
            Note note = notes.get(i);
            String plainSource = note.getContentText() != null
                    ? note.getContentText()
                    : PlainTextExtractor.extract(note.getNoteType(), note.getContent());
            result.get(i).setSnippet(buildSnippet(plainSource, terms, trimmed));
            result.get(i).setRelevanceScore(note.getRelevanceScore());
        }
        return PageResult.of(result, total, safePage, safeSize);
    }

    private int normalizeSize(int size) {
        return size < 1 ? DEFAULT_PAGE_SIZE : Math.min(size, MAX_PAGE_SIZE);
    }

    private List<Note> fetchSearchPage(long offset,
                                       java.util.function.Supplier<List<Note>> pageQuery, long total) {
        if (total == 0 || offset >= total) {
            return List.of();
        }
        return pageQuery.get();
    }

    private int resolveNgramTokenSize() {
        if (ngramTokenSize < 1) {
            try {
                Integer size = noteMapper.getNgramTokenSize();
                ngramTokenSize = (size == null || size < 1) ? 2 : size;
            } catch (DataAccessException ex) {
                ngramTokenSize = 2;
            }
        }
        return ngramTokenSize;
    }

    /** 拆分并剔除布尔运算符等特殊字符，仅保留长度达到 ngram_token_size 的词元（小写、去重、最多 12 个） */
    static List<String> extractSearchTerms(String keyword, int tokenSize) {
        String[] parts = keyword.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+");
        List<String> terms = new ArrayList<>();
        for (String part : parts) {
            if (part.isEmpty() || part.codePointCount(0, part.length()) < tokenSize) {
                continue;
            }
            if (!terms.contains(part)) {
                terms.add(part);
            }
            if (terms.size() >= MAX_MATCH_TERMS) {
                break;
            }
        }
        return terms;
    }

    /** 剥离 HTML 标签与常见实体后，围绕首个命中词截取摘要窗口 */
    static String buildSnippet(String html, List<String> terms, String fallbackKeyword) {
        if (html == null || html.isBlank()) {
            return "";
        }
        String text = html
                .replaceAll("(?is)<(script|style)[^>]*>.*?</\\1>", " ")
                .replaceAll("(?i)</?(?:p|div|br|li|ul|ol|h[1-6]|tr|pre|blockquote)[^>]*>", " ")
                .replaceAll("(?i)</?[a-zA-Z][^>]*>", "")
                .replace("&nbsp;", " ")
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replaceAll("\\s+", " ")
                .trim();
        if (text.isEmpty()) {
            return "";
        }

        String lower = text.toLowerCase(Locale.ROOT);
        int matchPos = -1;
        for (String term : terms) {
            int idx = lower.indexOf(term);
            if (idx >= 0 && (matchPos < 0 || idx < matchPos)) {
                matchPos = idx;
            }
        }
        if (matchPos < 0 && fallbackKeyword != null && !fallbackKeyword.isBlank()) {
            matchPos = lower.indexOf(fallbackKeyword.toLowerCase(Locale.ROOT));
        }

        if (matchPos < 0 || text.length() <= 100) {
            return text.length() <= 100 ? text : text.substring(0, 100) + "…";
        }
        int start = Math.max(0, matchPos - 30);
        int end = Math.min(text.length(), start + 100);
        start = Math.max(0, end - 100);
        return (start > 0 ? "…" : "") + text.substring(start, end) + (end < text.length() ? "…" : "");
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
        notificationService.create(user.getId(), requesterId, Notification.TYPE_COLLAB_INVITE, noteId, note.getTitle());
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

    /**
     * 差量同步笔记标签：仅删除移除的关联、插入新增的关联，
     * 标签不变时零关联写 SQL（原先每次保存都全删全插）。
     */
    private void syncNoteTags(Long noteId, Long userId, List<NoteDTO.TagDTO> tagDtos) {
        List<Long> current = noteMapper.findTagIdsByNoteId(noteId);
        List<Long> desired = resolveTagIds(userId, tagDtos);
        Set<Long> currentSet = current == null ? Set.of() : new HashSet<>(current);
        Set<Long> desiredSet = new HashSet<>(desired);

        List<Long> toRemove = currentSet.stream()
                .filter(id -> !desiredSet.contains(id))
                .collect(Collectors.toList());
        List<Long> toAdd = desired.stream()
                .filter(id -> !currentSet.contains(id))
                .distinct()
                .collect(Collectors.toList());

        if (!toRemove.isEmpty()) {
            noteMapper.deleteNoteTagsByIds(noteId, toRemove);
        }
        if (!toAdd.isEmpty()) {
            noteMapper.insertNoteTags(noteId, toAdd);
        }
    }

    /**
     * 批量处理标签：无论传入多少个标签，最多 4 条 SQL（批量查重 → 批量建标签 → 回查 ID → 批量关联），
     * 替代原先逐标签 2~3 条 SQL；配合 tags(user_id,name) 唯一索引并发安全。
     */
    private void attachTags(Long noteId, Long userId, List<NoteDTO.TagDTO> tagDtos) {
        List<Long> tagIds = resolveTagIds(userId, tagDtos);
        if (!tagIds.isEmpty()) {
            noteMapper.insertNoteTags(noteId, tagIds);
        }
    }

    private List<Long> resolveTagIds(Long userId, List<NoteDTO.TagDTO> tagDtos) {
        if (tagDtos == null || tagDtos.isEmpty()) {
            return List.of();
        }
        // 按名称去重，保留首次出现的颜色
        Map<String, String> colorsByName = new LinkedHashMap<>();
        for (NoteDTO.TagDTO tagDto : tagDtos) {
            if (tagDto == null || tagDto.getName() == null || tagDto.getName().isBlank()) {
                throw AppException.badRequest("标签名不能为空");
            }
            colorsByName.putIfAbsent(tagDto.getName(), tagDto.getColor());
        }
        List<String> names = new ArrayList<>(colorsByName.keySet());

        Map<String, Tag> existing = new HashMap<>();
        for (Tag tag : tagMapper.findByUserAndNames(userId, names)) {
            existing.put(tag.getName(), tag);
        }

        List<Tag> missing = new ArrayList<>();
        for (Map.Entry<String, String> entry : colorsByName.entrySet()) {
            if (existing.containsKey(entry.getKey())) {
                continue;
            }
            String color = entry.getValue();
            if (color == null || color.isBlank()) {
                color = DEFAULT_TAG_COLORS[Math.floorMod(entry.getKey().hashCode(), DEFAULT_TAG_COLORS.length)];
            }
            missing.add(Tag.builder().name(entry.getKey()).color(color).userId(userId).build());
        }
        if (!missing.isEmpty()) {
            // 并发下另一请求可能已插入同名标签，ON DUPLICATE KEY UPDATE 保证幂等不抛异常
            tagMapper.insertBatch(missing);
            // 并发下其他事务可能刚插入同名标签，必须用当前读拿 ID（快照读看不到）
            for (Tag tag : tagMapper.findByUserAndNamesForUpdate(userId, names)) {
                existing.put(tag.getName(), tag);
            }
        }

        return names.stream()
                .map(name -> existing.get(name) == null ? null : existing.get(name).getId())
                .filter(Objects::nonNull)
                .collect(Collectors.toList());
    }

    private NoteDTO baseDto(Note note) {
        NoteDTO dto = new NoteDTO();
        dto.setId(note.getId());
        dto.setTitle(note.getTitle());
        dto.setNoteType(note.getNoteType());
        dto.setContent(note.getContent());
        dto.setAuthorId(note.getAuthorId());
        dto.setAuthorName(note.getAuthorName());
        dto.setIsFavorite(Boolean.TRUE.equals(note.getIsFavorite()));
        dto.setIsPinned(Boolean.TRUE.equals(note.getIsPinned()));
        dto.setIsArchived(Boolean.TRUE.equals(note.getIsArchived()));
        dto.setFolderId(note.getFolderId());
        dto.setCreatedAt(note.getCreatedAt());
        dto.setUpdatedAt(note.getUpdatedAt());
        dto.setDeletedAt(note.getDeletedAt());
        return dto;
    }

    private NoteDTO toDTO(Note note, Long viewerId) {
        return toDTO(note, viewerId, resolveRole(note, viewerId));
    }

    private NoteDTO toDTO(Note note, Long viewerId, String role) {
        NoteDTO dto = baseDto(note);
        dto.setMyPermission(role);
        applyShareVisibility(dto, note, role);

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

    /**
     * 列表批量组装：无论多少篇笔记，固定只查 1 次标签 + 1 次协作权限（所有者角色直接内存判定），
     * 消除逐篇查标签和逐篇查权限的 N+1 SQL。
     */
    List<NoteDTO> toDTOList(List<Note> notes, Long viewerId) {
        List<NoteDTO> empty = new ArrayList<>();
        if (notes == null || notes.isEmpty()) {
            return empty;
        }
        List<Long> noteIds = notes.stream().map(Note::getId).distinct().collect(Collectors.toList());

        List<NoteTagRow> tagRows = tagMapper.findByNoteIds(noteIds);
        Map<Long, List<NoteDTO.TagDTO>> tagsByNoteId = new HashMap<>();
        if (tagRows != null) {
            for (NoteTagRow row : tagRows) {
                NoteDTO.TagDTO tagDto = new NoteDTO.TagDTO();
                tagDto.setId(row.getId());
                tagDto.setName(row.getName());
                tagDto.setColor(row.getColor());
                tagsByNoteId.computeIfAbsent(row.getNoteId(), k -> new ArrayList<>()).add(tagDto);
            }
        }

        Map<Long, String> permissionByNoteId = new HashMap<>();
        if (viewerId != null) {
            List<NotePermissionRow> permRows = noteMapper.findCollaboratorPermissions(viewerId, noteIds);
            if (permRows != null) {
                for (NotePermissionRow row : permRows) {
                    String perm = row.getPermission();
                    permissionByNoteId.put(row.getNoteId(), perm == null || perm.isBlank() ? "EDIT" : perm.toUpperCase(Locale.ROOT));
                }
            }
        }

        List<NoteDTO> result = new ArrayList<>(notes.size());
        for (Note note : notes) {
            NoteDTO dto = baseDto(note);
            if (viewerId != null && viewerId.equals(note.getAuthorId())) {
                dto.setMyPermission("OWNER");
            } else {
                dto.setMyPermission(permissionByNoteId.getOrDefault(note.getId(), null));
            }
            applyShareVisibility(dto, note, dto.getMyPermission());
            dto.setTags(tagsByNoteId.getOrDefault(note.getId(), new ArrayList<>()));
            result.add(dto);
        }
        return result;
    }

    /** 分享令牌仅对所有者/管理员可见；协作者与访客请求中该字段为 null（NOT_NULL 序列化时省略） */
    private void applyShareVisibility(NoteDTO dto, Note note, String role) {
        if (!"OWNER".equals(role) && !"ADMIN".equals(role)) {
            return;
        }
        dto.setShareEnabled(Boolean.TRUE.equals(note.getShareEnabled()));
        if (Boolean.TRUE.equals(note.getShareEnabled())) {
            dto.setShareToken(note.getShareToken());
        }
    }
}
