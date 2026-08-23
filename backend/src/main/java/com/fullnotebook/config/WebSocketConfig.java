package com.fullnotebook.config;

import com.fullnotebook.security.JwtProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.server.HandshakeHandler;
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

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        config.enableSimpleBroker("/topic");
        config.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws")
                .setAllowedOriginPatterns("*")
                .setHandshakeHandler(new TokenHandshakeHandler(jwtProvider))
                .setAllowedOrigins("*");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
                if (accessor != null && accessor.getCommand() != null && accessor.getSessionAttributes() != null) {
                    String token = (String) accessor.getSessionAttributes().get("token");
                    if (token == null || token.isEmpty()) {
                        var authHeaders = accessor.getNativeHeader("Authorization");
                        if (authHeaders != null && !authHeaders.isEmpty()) {
                            token = authHeaders.get(0).replace("Bearer ", "");
                        }
                    }
                    if (token == null || token.isEmpty()) {
                        String stompToken = accessor.getFirstNativeHeader("Authorization");
                        if (stompToken != null && !stompToken.isEmpty()) {
                            token = stompToken.replace("Bearer ", "");
                        }
                    }

                    if (token != null && !token.isEmpty() && jwtProvider.validateToken(token)) {
                        Long userId = jwtProvider.getUserIdFromToken(token);
                        accessor.getSessionAttributes().put("token", token);
                        accessor.getSessionAttributes().put("userId", userId);
                        log.debug("STOMP auth successful: userId={}", userId);
                    }
                }
                return message;
            }
        });
    }

    private static class TokenHandshakeHandler extends DefaultHandshakeHandler {
        private final JwtProvider jwtProvider;

        TokenHandshakeHandler(JwtProvider jwtProvider) {
            this.jwtProvider = jwtProvider;
        }

        @Override
        protected Principal determineUser(
                ServerHttpRequest request,
                WebSocketHandler wsHandler,
                Map<String, Object> attributes) {

            // Try query parameter ?token=xxx
            URI uri = request.getURI();
            String query = uri.getQuery();
            if (query != null) {
                String[] params = query.split("&");
                for (String param : params) {
                    String[] kv = param.split("=", 2);
                    if (kv.length == 2 && "token".equals(kv[0])) {
                        String token = kv[1];
                        if (jwtProvider.validateToken(token)) {
                            Long userId = jwtProvider.getUserIdFromToken(token);
                            attributes.put("token", token);
                            attributes.put("userId", userId);
                            log.debug("WS handshake via query param: userId={}", userId);
                            return () -> String.valueOf(userId);
                        }
                    }
                }
            }

            // Try Authorization header
            String authHeader = request.getHeaders().getFirst("Authorization");
            if (authHeader != null && authHeader.startsWith("Bearer ")) {
                String token = authHeader.substring(7);
                if (jwtProvider.validateToken(token)) {
                    Long userId = jwtProvider.getUserIdFromToken(token);
                    attributes.put("token", token);
                    attributes.put("userId", userId);
                    log.debug("WS handshake via header: userId={}", userId);
                    return () -> String.valueOf(userId);
                }
            }

            log.warn("WS handshake: no valid token found");
            return super.determineUser(request, wsHandler, attributes);
        }
    }
}
