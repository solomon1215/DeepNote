package com.fullnotebook;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;

@SpringBootApplication(exclude = {RedisAutoConfiguration.class})
@MapperScan("com.fullnotebook.mapper")
public class FullNotebookApplication {
    public static void main(String[] args) {
        SpringApplication.run(FullNotebookApplication.class, args);
    }
}
