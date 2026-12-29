package com.fullnotebook.util;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 将富文本 HTML 或表格工作簿 JSON 提取为干净的可检索纯文本，
 * 避免全文索引命中标签 class 名或 cellData 等 JSON 结构字段。
 */
public final class PlainTextExtractor {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final int MAX_TEXT_LENGTH = 1_000_000;

    private static final Pattern SCRIPT_STYLE = Pattern.compile("(?is)<(script|style)[^>]*>.*?</\\1>");
    /** 块级标签替换为空格，避免相邻段落粘连 */
    private static final Pattern BLOCK_TAGS = Pattern.compile(
            "(?i)</?(?:p|div|br|li|ul|ol|h[1-6]|tr|td|th|pre|blockquote|section|article|hr)[^>]*>");
    /** 行内标签直接去掉，保证被 <b> 等包裹的词内部字序连续（如 量<b>子计</b>算 → 量子计算） */
    private static final Pattern INLINE_TAGS = Pattern.compile("(?i)</?[a-zA-Z][^>]*>");
    private static final Pattern NUMERIC_ENTITY = Pattern.compile("&#(\\d+);");
    private static final Pattern WHITESPACE = Pattern.compile("\\s+");

    private PlainTextExtractor() {
    }

    public static String extract(String noteType, String content) {
        if (content == null || content.isEmpty()) {
            return "";
        }
        String text = "spreadsheet".equalsIgnoreCase(noteType)
                ? fromSpreadsheetJson(content)
                : fromHtml(content);
        return text.length() > MAX_TEXT_LENGTH ? text.substring(0, MAX_TEXT_LENGTH) : text;
    }

    public static String fromHtml(String html) {
        if (html == null || html.isEmpty()) {
            return "";
        }
        String s = SCRIPT_STYLE.matcher(html).replaceAll(" ");
        s = BLOCK_TAGS.matcher(s).replaceAll(" ");
        s = INLINE_TAGS.matcher(s).replaceAll("");
        s = decodeEntities(s);
        return WHITESPACE.matcher(s).replaceAll(" ").trim();
    }

    public static String fromSpreadsheetJson(String json) {
        if (json == null || json.isBlank()) {
            return "";
        }
        try {
            JsonNode root = MAPPER.readTree(json);
            JsonNode sheets = root.get("sheets");
            List<String> tokens = new ArrayList<>();
            if (sheets != null && sheets.isObject()) {
                Iterator<Map.Entry<String, JsonNode>> sheetIt = sheets.fields();
                while (sheetIt.hasNext()) {
                    JsonNode sheet = sheetIt.next().getValue();
                    JsonNode name = sheet.get("name");
                    if (name != null && name.isTextual() && !name.asText().isBlank()) {
                        tokens.add(name.asText());
                    }
                    JsonNode cellData = sheet.get("cellData");
                    if (cellData == null || !cellData.isObject()) {
                        continue;
                    }
                    Iterator<Map.Entry<String, JsonNode>> rowIt = cellData.fields();
                    while (rowIt.hasNext()) {
                        JsonNode row = rowIt.next().getValue();
                        if (row == null || !row.isObject()) {
                            continue;
                        }
                        Iterator<Map.Entry<String, JsonNode>> cellIt = row.fields();
                        while (cellIt.hasNext()) {
                            JsonNode cell = cellIt.next().getValue();
                            if (cell == null || !cell.isObject()) {
                                continue;
                            }
                            appendScalar(tokens, cell.get("v"));
                            JsonNode f = cell.get("f");
                            if (f != null && f.isTextual() && !f.asText().isBlank()) {
                                tokens.add(f.asText());
                            }
                        }
                    }
                }
            }
            return WHITESPACE.matcher(String.join(" ", tokens)).replaceAll(" ").trim();
        } catch (Exception e) {
            return "";
        }
    }

    private static void appendScalar(List<String> tokens, JsonNode v) {
        if (v == null || v.isNull()) {
            return;
        }
        if (v.isTextual() || v.isNumber() || v.isBoolean()) {
            String text = v.asText();
            if (text != null && !text.isBlank()) {
                tokens.add(text);
            }
        }
    }

    private static String decodeEntities(String s) {
        String out = s.replace("&nbsp;", " ")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&apos;", "'");
        Matcher m = NUMERIC_ENTITY.matcher(out);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            int code = Integer.parseInt(m.group(1));
            String replacement = code >= 0 && code <= Character.MAX_CODE_POINT
                    ? new String(Character.toChars(code)) : m.group(0);
            m.appendReplacement(sb, Matcher.quoteReplacement(replacement));
        }
        m.appendTail(sb);
        return sb.toString().replace("&amp;", "&");
    }
}
