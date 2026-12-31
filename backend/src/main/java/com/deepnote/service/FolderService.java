package com.deepnote.service;

import com.deepnote.common.AppException;
import com.deepnote.mapper.FolderMapper;
import com.deepnote.mapper.NoteMapper;
import com.deepnote.model.Folder;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 文件夹层级服务：
 * - 树形结构以 parent_id 表达，层级上限 10 层防止环路与 UI 爆栈；
 * - 删除文件夹时子文件夹由外键级联删除，其中笔记自动回到根目录（folder_id 置 NULL）；
 * - 移动文件夹时校验目标不是自己的后代，避免成环。
 */
@Service
@RequiredArgsConstructor
public class FolderService {

    private static final int MAX_DEPTH = 10;
    private static final int MAX_NAME_LENGTH = 100;

    private final FolderMapper folderMapper;
    private final NoteMapper noteMapper;

    public List<Folder> listFolders(Long userId) {
        return folderMapper.findByUserId(userId);
    }

    public Folder createFolder(Long userId, String name, Long parentId) {
        validateName(name);
        if (parentId != null) {
            Folder parent = requireOwnedFolder(parentId, userId);
            int depth = folderDepth(parent);
            if (depth >= MAX_DEPTH) {
                throw AppException.badRequest("文件夹层级不能超过 " + MAX_DEPTH + " 层");
            }
        }
        Folder folder = Folder.builder()
                .userId(userId)
                .name(name.trim())
                .parentId(parentId)
                .build();
        folderMapper.insert(folder);
        return folder;
    }

    public Folder renameFolder(Long userId, Long folderId, String name) {
        requireOwnedFolder(folderId, userId);
        validateName(name);
        folderMapper.updateName(folderId, name.trim());
        return folderMapper.findById(folderId);
    }

    public void moveFolder(Long userId, Long folderId, Long newParentId) {
        Folder folder = requireOwnedFolder(folderId, userId);
        if (newParentId == null) {
            folderMapper.updateParent(folderId, null);
            return;
        }
        if (newParentId.equals(folderId)) {
            throw AppException.badRequest("不能把文件夹移动到自己内部");
        }
        Folder parent = requireOwnedFolder(newParentId, userId);
        // 沿父链向上检查，目标不能是 folder 自己的后代
        Long cursor = parent.getParentId();
        int guard = 0;
        while (cursor != null && guard++ < MAX_DEPTH + 2) {
            if (cursor.equals(folderId)) {
                throw AppException.badRequest("不能把文件夹移动到自己的子文件夹内");
            }
            Folder ancestor = folderMapper.findById(cursor);
            cursor = ancestor != null ? ancestor.getParentId() : null;
        }
        if (folderDepth(parent) >= MAX_DEPTH) {
            throw AppException.badRequest("文件夹层级不能超过 " + MAX_DEPTH + " 层");
        }
        folderMapper.updateParent(folderId, newParentId);
    }

    @Transactional
    public void deleteFolder(Long userId, Long folderId) {
        requireOwnedFolder(folderId, userId);
        folderMapper.deleteById(folderId);
    }

    /** 移动笔记到文件夹；folderId 为 NULL 表示移回根目录 */
    public void moveNoteToFolder(Long userId, Long noteId, Long folderId) {
        if (folderId != null) {
            requireOwnedFolder(folderId, userId);
        }
        int updated = noteMapper.updateFolder(noteId, folderId);
        if (updated == 0) {
            throw AppException.notFound("笔记不存在");
        }
    }

    /** 校验文件夹存在且属于该用户（供创建/移动笔记时复用） */
    public void assertOwnedFolder(Long userId, Long folderId) {
        requireOwnedFolder(folderId, userId);
    }

    private Folder requireOwnedFolder(Long folderId, Long userId) {
        Folder folder = folderMapper.findById(folderId);
        if (folder == null) {
            throw AppException.notFound("文件夹不存在");
        }
        if (!folder.getUserId().equals(userId)) {
            throw AppException.forbidden("无权操作该文件夹");
        }
        return folder;
    }

    private int folderDepth(Folder folder) {
        int depth = 1;
        Long cursor = folder.getParentId();
        int guard = 0;
        while (cursor != null && guard++ < MAX_DEPTH + 2) {
            depth++;
            Folder parent = folderMapper.findById(cursor);
            cursor = parent != null ? parent.getParentId() : null;
        }
        return depth;
    }

    private void validateName(String name) {
        if (name == null || name.trim().isEmpty()) {
            throw AppException.badRequest("文件夹名称不能为空");
        }
        if (name.trim().length() > MAX_NAME_LENGTH) {
            throw AppException.badRequest("文件夹名称不能超过 " + MAX_NAME_LENGTH + " 个字符");
        }
    }
}
