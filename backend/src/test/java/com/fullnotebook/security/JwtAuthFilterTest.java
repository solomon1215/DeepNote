package com.fullnotebook.security;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class JwtAuthFilterTest {

    @Mock
    private JwtProvider jwtProvider;

    @Mock
    private FilterChain filterChain;

    private JwtAuthFilter filter;

    @BeforeEach
    void setUp() {
        filter = new JwtAuthFilter(jwtProvider, new AuthCookieSupport(86400000L, false));
        SecurityContextHolder.clearContext();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void doFilter_cookieFallback_authenticatesUserForImageRequest() throws Exception {
        when(jwtProvider.validateToken("cookie-jwt")).thenReturn(true);
        when(jwtProvider.getUserIdFromToken("cookie-jwt")).thenReturn(42L);

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/files/images/abc.png");
        request.setCookies(new jakarta.servlet.http.Cookie(AuthCookieSupport.COOKIE_NAME, "cookie-jwt"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertEquals(42L, request.getAttribute("userId"));
        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void doFilter_invalidCookie_doesNotAuthenticate() throws Exception {
        when(jwtProvider.validateToken("bad-jwt")).thenReturn(false);

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/files/images/abc.png");
        request.setCookies(new jakarta.servlet.http.Cookie(AuthCookieSupport.COOKIE_NAME, "bad-jwt"));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, filterChain);

        assertNull(request.getAttribute("userId"));
        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    void buildLoginCookie_hasHttpOnlyAndSameSiteLax() {
        String cookie = new AuthCookieSupport(3600000L, false).buildLoginCookie("tok123");
        assertTrue(cookie.startsWith("notebook_token=tok123"));
        assertTrue(cookie.contains("HttpOnly"));
        assertTrue(cookie.contains("SameSite=Lax"));
        assertTrue(cookie.contains("Path=/"));
        assertTrue(cookie.contains("Max-Age=3600"));
    }
}
