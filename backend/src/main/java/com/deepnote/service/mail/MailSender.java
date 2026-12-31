package com.deepnote.service.mail;

/**
 * 邮件发送抽象层：业务代码只依赖本接口，
 * 具体实现（阿里云邮件推送 / 其他服务商 / 开发环境日志输出）通过配置 app.mail.provider 切换。
 */
public interface MailSender {

    /**
     * 发送 HTML 邮件
     *
     * @param to          收件人邮箱
     * @param subject     邮件主题
     * @param htmlContent HTML 正文
     */
    void sendHtml(String to, String subject, String htmlContent);
}
