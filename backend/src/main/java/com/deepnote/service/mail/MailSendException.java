package com.deepnote.service.mail;

/**
 * 邮件发送失败异常：由 MailSender 实现抛出，业务层决定是否吞掉（如密码重置不暴露邮箱存在性）。
 */
public class MailSendException extends RuntimeException {

    public MailSendException(String message) {
        super(message);
    }

    public MailSendException(String message, Throwable cause) {
        super(message, cause);
    }
}
