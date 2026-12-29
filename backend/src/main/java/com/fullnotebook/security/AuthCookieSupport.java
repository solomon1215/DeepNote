package com.fullnotebook.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * 登录态 HttpOnly Cookie 支持：供浏览器原生 <img> 等无法携带 Authorization 请求头的同源 GET 请求鉴权。
 * Cookie 设置 HttpOnly + SameSite=Lax，防止 JS 读取和跨站请求自动携带。
 */
@Component
public class AuthCookieSupport {

    public static final String COOKIE_NAME = "notebook_token";

    private final long expirationMs;
    private final boolean cookieSecure;

    public AuthCookieSupport(
            @org.springframework.beans.factory.annotation.Value("${jwt.expiration:86400000}") long expirationMs,
            @org.springframework.beans.factory.annotation.Value("${app.cookie-secure:false}") boolean cookieSecure) {
        this.expirationMs = expirationMs;
        this.cookieSecure = cookieSecure;
    }

    public String buildLoginCookie(String token) {
        return ResponseCookie.from(COOKIE_NAME, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ofMillis(expirationMs))
                .build()
                .toString();
    }

    public String buildClearCookie() {
        return ResponseCookie.from(COOKIE_NAME, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ZERO)
                .build()
                .toString();
    }

    public String extractTokenFromRequest(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return null;
        for (Cookie cookie : cookies) {
            if (COOKIE_NAME.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isEmpty()) {
                return cookie.getValue();
            }
        }
        return null;
    }
}
