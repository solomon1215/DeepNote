package com.fullnotebook.service;

import com.fullnotebook.dto.AuthDTO;
import com.fullnotebook.mapper.UserMapper;
import com.fullnotebook.model.User;
import com.fullnotebook.security.JwtProvider;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;
    private final JwtProvider jwtProvider;

    public AuthDTO.AuthResponse login(AuthDTO.LoginRequest request) {
        User user = userMapper.findByEmail(request.getEmail());
        if (user == null) {
            throw new RuntimeException("Invalid email or password");
        }
        if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            throw new RuntimeException("Invalid email or password");
        }

        String token = jwtProvider.generateToken(user.getId(), user.getEmail());
        return new AuthDTO.AuthResponse(token, toUserDTO(user));
    }

    public AuthDTO.AuthResponse register(AuthDTO.RegisterRequest request) {
        if (userMapper.countByEmail(request.getEmail()) > 0) {
            throw new RuntimeException("Email already exists");
        }
        if (userMapper.countByUsername(request.getUsername()) > 0) {
            throw new RuntimeException("Username already exists");
        }

        User user = User.builder()
                .username(request.getUsername())
                .email(request.getEmail())
                .password(passwordEncoder.encode(request.getPassword()))
                .build();

        userMapper.insert(user);
        String token = jwtProvider.generateToken(user.getId(), user.getEmail());
        return new AuthDTO.AuthResponse(token, toUserDTO(user));
    }

    private AuthDTO.UserDTO toUserDTO(User user) {
        return new AuthDTO.UserDTO(user.getId(), user.getUsername(), user.getEmail(), user.getAvatar());
    }
}
