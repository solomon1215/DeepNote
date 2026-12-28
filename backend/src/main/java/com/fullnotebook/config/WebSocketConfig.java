package com.fullnotebook.config;

import com.fullnotebook.security.JwtProvider;
import com.fullnotebook.service.NoteService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.server.HandshakeHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

import java.net.URI;
import java.security.Principal;
import java.util.Map;

@Slf4j
@Configuration
@EnableWebSocketMessageBroker
@RequiredArgsConstructor
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private final JwtProvider jwtProvider;
    private final NoteService noteService;

    @Value("${app.allowed-origins}")
    private String[] allowedOrigins;

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        config.enableSimpleBroker("/topic");
        config.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws")
                .setAllowedOrigins(allowedOrigins)
                .addInterceptors(new JwtHandshakeInterceptor(jwtProvider))
                .setHandshakeHandler(new TokenHandshakeHandler());
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
                if (accessor == null || accessor.getCommand() == null || accessor.getSessionAttributes() == null) {
                    return message;
                }

                Map<String, Object> session = accessor.getSessionAttributes();
                Long userId = (Long) session.get("userId");
                if (userId == null) {
                    String token = (String) session.get("token");
                    if (token == null || !jwtProvider.validateToken(token)) {
                        return null;
                    }
                    userId = jwtProvider.getUserIdFromToken(token);
                    session.put("userId", userId);
                }

                if (accessor.getCommand() == StompCommand.SUBSCRIBE) {
                    String destination = accessor.getDestination();
                    if (destination != null && destination.startsWith("/topic/collab/")) {
                        try {
                            Long noteId = Long.parseLong(destination.substring("/topic/collab/".length()));
                            noteService.assertCanRead(noteId, userId);
                        } catch (Exception e) {
                            log.warn("拒绝订阅 {}: 用户 {} 无权限或目的地非法", destination, userId);
                            return null;
                        }
                    }
                }
                return message;
            }
        });
    }

    private static String extractToken(ServerHttpRequest request) {
        URI uri = request.getURI();
        String query = uri.getQuery();
        if (query != null) {
            for (String param : query.split("&")) {
                String[] kv = param.split("=", 2);
                if (kv.length == 2 && "token".equals(kv[0]) && !kv[1].isBlank()) {
                    return kv[1];
                }
            }
        }
        String authHeader = request.getHeaders().getFirst("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            return authHeader.substring(7);
        }
        return null;
    }

    private static class JwtHandshakeInterceptor implements HandshakeInterceptor {

        private final JwtProvider jwtProvider;

        JwtHandshakeInterceptor(JwtProvider jwtProvider) {
            this.jwtProvider = jwtProvider;
        }

        @Override
        public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                       WebSocketHandler wsHandler, Map<String, Object> attributes) {
            String token = extractToken(request);
            if (token == null || !jwtProvider.validateToken(token)) {
                log.warn("WebSocket 握手拒绝: 缺少或无效 JWT token");
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            attributes.put("token", token);
            attributes.put("userId", jwtProvider.getUserIdFromToken(token));
            return true;
        }

        @Override
        public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler, Exception exception) {
        }
    }

    private static class TokenHandshakeHandler extends DefaultHandshakeHandler {

        @Override
        protected Principal determineUser(ServerHttpRequest request, WebSocketHandler wsHandler,
                                          Map<String, Object> attributes) {
            Object userId = attributes.get("userId");
            if (userId != null) {
                return () -> String.valueOf(userId);
            }
            log.warn("WebSocket 握手缺少认证用户");
            return super.determineUser(request, wsHandler, attributes);
        }
    }
}
