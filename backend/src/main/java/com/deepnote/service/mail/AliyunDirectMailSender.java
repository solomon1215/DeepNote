package com.deepnote.service.mail;

import com.aliyuncs.DefaultAcsClient;
import com.aliyuncs.IAcsClient;
import com.aliyuncs.dm.model.v20151123.SingleSendMailRequest;
import com.aliyuncs.dm.model.v20151123.SingleSendMailResponse;
import com.aliyuncs.profile.DefaultProfile;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import jakarta.annotation.PostConstruct;

/**
 * 阿里云邮件推送（DirectMail）实现。
 * 激活方式：app.mail.provider=aliyun（默认为 logging，未配置密钥时不会误发真实邮件）。
 * 以后更换邮件服务商：新增一个 MailSender 实现类并调整该条件注解即可，业务代码无需改动。
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.mail.provider", havingValue = "aliyun")
public class AliyunDirectMailSender implements MailSender {

    @Value("${app.mail.aliyun.region:cn-hangzhou}")
    private String region;

    @Value("${app.mail.aliyun.access-key-id}")
    private String accessKeyId;

    @Value("${app.mail.aliyun.access-key-secret}")
    private String accessKeySecret;

    @Value("${app.mail.from}")
    private String fromAddress;

    @Value("${app.mail.from-alias:DeepNote}")
    private String fromAlias;

    private IAcsClient client;

    @PostConstruct
    void initClient() {
        DefaultProfile profile = DefaultProfile.getProfile(region, accessKeyId, accessKeySecret);
        client = new DefaultAcsClient(profile);
        log.info("阿里云邮件推送客户端已初始化（region={}，发信地址={}）", region, fromAddress);
    }

    @Override
    public void sendHtml(String to, String subject, String htmlContent) {
        try {
            SingleSendMailRequest request = new SingleSendMailRequest();
            request.setAccountName(fromAddress);
            request.setFromAlias(fromAlias);
            request.setAddressType(1);
            request.setReplyToAddress(true);
            request.setToAddress(to);
            request.setSubject(subject);
            request.setHtmlBody(htmlContent);

            SingleSendMailResponse response = client.getAcsResponse(request);
            log.info("阿里云邮件发送成功：to={}，requestId={}", to, response.getRequestId());
        } catch (Exception e) {
            log.error("阿里云邮件发送失败：to={}，subject={}", to, subject, e);
            throw new MailSendException("邮件发送失败，请稍后重试", e);
        }
    }
}
