package com.deepnote.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.deepnote.common.Result;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    private final JwtProvider jwtProvider;
    private final AuthCookieSupport authCookieSupport;

    public static void writeErrorResponse(HttpServletResponse response, HttpStatus status, String message)
            throws IOException {
        response.setStatus(status.value());
        response.setContentType("application/json;charset=UTF-8");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(OBJECT_MAPPER.writeValueAsString(Result.fail(status.value(), message)));
    }

    // SSE 完成后容器会做 ASYNC dispatch；STATELESS 下安全上下文不会自动恢复，
    // 必须在异步分发时重新执行本过滤器读取 JWT，否则会被误判为匿名访问
    @Override
    protected boolean shouldNotFilterAsyncDispatch() {
        return false;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String header = request.getHeader("Authorization");

        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            if (jwtProvider.validateToken(token)) {
                authenticate(request, token);
            } else if (isProtectedApi(request)) {
                writeErrorResponse(response, HttpStatus.UNAUTHORIZED, "登录已过期，请重新登录");
                return;
            }
        } else {
            // 浏览器原生 <img> 请求无法携带 Authorization 头，回退读取 HttpOnly Cookie
            String cookieToken = authCookieSupport.extractTokenFromRequest(request);
            if (cookieToken != null && jwtProvider.validateToken(cookieToken)) {
                authenticate(request, cookieToken);
            }
        }

        filterChain.doFilter(request, response);
    }

    private void authenticate(jakarta.servlet.http.HttpServletRequest request, String token) {
        Long userId = jwtProvider.getUserIdFromToken(token);
        request.setAttribute("userId", userId);
        UsernamePasswordAuthenticationToken auth =
                new UsernamePasswordAuthenticationToken(userId, null, Collections.emptyList());
        SecurityContextHolder.getContext().setAuthentication(auth);
    }

    private boolean isProtectedApi(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return uri.startsWith("/api/") && !uri.startsWith("/api/auth/");
    }
}
