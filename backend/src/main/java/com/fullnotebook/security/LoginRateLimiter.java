package com.fullnotebook.security;

import com.fullnotebook.common.AppException;
import org.springframework.stereotype.Component;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 基于内存滑动窗口的登录限流（单实例可用；多实例部署时应迁移到 Redis）
 */
@Component
public class LoginRateLimiter {

    private static final int MAX_ATTEMPTS = 10;
    private static final long WINDOW_MS = 60_000L;

    private final Map<String, Deque<Long>> attempts = new ConcurrentHashMap<>();

    public void check(String key) {
        long now = System.currentTimeMillis();
        Deque<Long> times = attempts.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (times) {
            while (!times.isEmpty() && now - times.peekFirst() > WINDOW_MS) {
                times.pollFirst();
            }
            if (times.size() >= MAX_ATTEMPTS) {
                throw AppException.tooManyRequests("登录尝试过于频繁，请稍后再试");
            }
            times.addLast(now);
        }
        if (attempts.size() > 10_000) {
            attempts.entrySet().removeIf(entry -> {
                Deque<Long> queue = entry.getValue();
                synchronized (queue) {
                    while (!queue.isEmpty() && now - queue.peekFirst() > WINDOW_MS) {
                        queue.pollFirst();
                    }
                    return queue.isEmpty();
                }
            });
        }
    }
}
