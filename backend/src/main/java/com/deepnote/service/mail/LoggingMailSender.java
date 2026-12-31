package com.deepnote.service.mail;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * 开发/未配置环境兜底实现：不真正发信，仅把邮件内容打到日志，
 * 便于本地端到端验证密码重置链接。配置 app.mail.provider=aliyun 后即切换为真实发送。
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.mail.provider", havingValue = "logging", matchIfMissing = true)
public class LoggingMailSender implements MailSender {

    @Override
    public void sendHtml(String to, String subject, String htmlContent) {
        log.info("[LoggingMailSender] 未接入真实邮件服务，邮件仅输出到日志 —— to: {} | subject: {}\n{}", to, subject, htmlContent);
    }
}
