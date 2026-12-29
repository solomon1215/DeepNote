package com.fullnotebook.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;

/**
 * 通知 Node.js 协同服务断开指定笔记的在线连接（协作者权限被撤销时调用）。
 * 内部令牌默认由 JWT_SECRET 派生，与 collab-server 的 config.js 保持一致。
 */
@Slf4j
@Component
public class CollabNotifier {

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(2))
            .build();

    @Value("${app.collab.admin-url:http://127.0.0.1:1235}")
    private String adminUrl;

    @Value("${app.collab.internal-token:}")
    private String internalToken;

    @Value("${jwt.secret}")
    private String jwtSecret;

    public void closeNoteConnections(Long noteId) {
        String token = internalToken.isBlank() ? deriveToken(jwtSecret) : internalToken;
        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(adminUrl + "/close/" + noteId))
                    .header("x-internal-token", token)
                    .POST(HttpRequest.BodyPublishers.noBody())
                    .timeout(Duration.ofSeconds(3))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                log.warn("通知协同服务断开笔记 {} 失败: HTTP {}", noteId, response.statusCode());
            }
        } catch (Exception e) {
            log.warn("无法通知协同服务断开笔记 {}: {}", noteId, e.getMessage());
        }
    }

    private String deriveToken(String secret) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(("collab-admin:" + secret).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 不可用", e);
        }
    }
}
