package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.mapper.TagMapper;
import com.fullnotebook.model.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class TagService {

    private final TagMapper tagMapper;

    public List<Tag> getUserTags(Long userId) {
        return tagMapper.findAllByUserId(userId);
    }

    @Transactional
    public Tag createTag(Long userId, Tag tag) {
        Tag existing = tagMapper.findByNameAndUserId(tag.getName(), userId);
        if (existing != null) {
            return existing;
        }
        tag.setUserId(userId);
        tagMapper.insert(tag);
        return tag;
    }

    @Transactional
    public Tag updateTag(Long userId, Long tagId, Tag tag) {
        Tag existing = tagMapper.findById(tagId);
        if (existing == null || !existing.getUserId().equals(userId)) {
            throw AppException.notFound("标签不存在");
        }
        tag.setId(tagId);
        tag.setUserId(userId);
        tagMapper.update(tag);
        return tagMapper.findById(tagId);
    }

    @Transactional
    public void deleteTag(Long userId, Long tagId) {
        Tag existing = tagMapper.findById(tagId);
        if (existing == null || !existing.getUserId().equals(userId)) {
            throw AppException.notFound("标签不存在");
        }
        tagMapper.deleteById(tagId, userId);
    }
}
