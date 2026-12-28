package com.fullnotebook.service;

import com.fullnotebook.common.AppException;
import com.fullnotebook.dto.AuthDTO;
import com.fullnotebook.mapper.UserMapper;
import com.fullnotebook.model.User;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;

    public AuthDTO.UserDTO getProfile(Long userId) {
        User user = userMapper.findById(userId);
        if (user == null) {
            throw AppException.notFound("用户不存在");
        }
        return toDTO(user);
    }

    @Transactional
    public AuthDTO.UserDTO updateProfile(Long userId, AuthDTO.UserDTO dto) {
        User user = userMapper.findById(userId);
        if (user == null) {
            throw AppException.notFound("用户不存在");
        }

        if (dto.getUsername() != null && !dto.getUsername().equals(user.getUsername())) {
            if (userMapper.countByUsername(dto.getUsername()) > 0) {
                throw AppException.badRequest("用户名已被占用");
            }
            user.setUsername(dto.getUsername());
        }

        if (dto.getEmail() != null && !dto.getEmail().equals(user.getEmail())) {
            if (userMapper.countByEmail(dto.getEmail()) > 0) {
                throw AppException.badRequest("邮箱已被注册");
            }
            user.setEmail(dto.getEmail());
        }

        if (dto.getAvatar() != null) {
            user.setAvatar(dto.getAvatar());
        }

        userMapper.update(user);
        return toDTO(user);
    }

    @Transactional
    public void changePassword(Long userId, String oldPassword, String newPassword) {
        User user = userMapper.findById(userId);
        if (user == null) {
            throw AppException.notFound("用户不存在");
        }

        if (!passwordEncoder.matches(oldPassword, user.getPassword())) {
            throw AppException.badRequest("原密码不正确");
        }

        userMapper.updatePassword(userId, passwordEncoder.encode(newPassword));
    }

    private AuthDTO.UserDTO toDTO(User user) {
        return new AuthDTO.UserDTO(user.getId(), user.getUsername(), user.getEmail(), user.getAvatar());
    }
}
