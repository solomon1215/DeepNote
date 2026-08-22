package com.fullnotebook.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class JwtProviderTest {

    private static final String SECRET = "FullNotebookSecretKey2024!@#$%^&*()_+AbCdEfGhIjKlMnOpQrStUvWxYz";
    private static final long EXPIRATION = 86400000;

    private final JwtProvider jwtProvider = new JwtProvider(SECRET, EXPIRATION);

    @Test
    void generateToken_shouldReturnNonEmptyToken() {
        String token = jwtProvider.generateToken(1L, "test@example.com");
        assertNotNull(token);
        assertFalse(token.isEmpty());
    }

    @Test
    void getUserIdFromToken_shouldReturnCorrectUserId() {
        String token = jwtProvider.generateToken(42L, "user@example.com");
        Long userId = jwtProvider.getUserIdFromToken(token);
        assertEquals(42L, userId);
    }

    @Test
    void validateToken_validToken_shouldReturnTrue() {
        String token = jwtProvider.generateToken(1L, "test@example.com");
        assertTrue(jwtProvider.validateToken(token));
    }

    @Test
    void validateToken_invalidToken_shouldReturnFalse() {
        assertFalse(jwtProvider.validateToken("invalid.token.here"));
    }

    @Test
    void validateToken_emptyToken_shouldReturnFalse() {
        assertFalse(jwtProvider.validateToken(""));
    }

    @Test
    void validateToken_nullToken_shouldReturnFalse() {
        assertFalse(jwtProvider.validateToken(null));
    }
}
