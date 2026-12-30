package com.deepnote;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.security.reactive.ReactiveSecurityAutoConfiguration;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication(exclude = {RedisAutoConfiguration.class, ReactiveSecurityAutoConfiguration.class})
@MapperScan("com.deepnote.mapper")
@EnableScheduling
public class DeepNoteApplication {
    public static void main(String[] args) {
        SpringApplication.run(DeepNoteApplication.class, args);
    }
}
