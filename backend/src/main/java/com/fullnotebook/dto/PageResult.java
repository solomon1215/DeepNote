package com.fullnotebook.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "分页结果")
public class PageResult<T> {

    @Schema(description = "当前页数据列表")
    private List<T> items;

    @Schema(description = "满足条件的总记录数")
    private long total;

    @Schema(description = "当前页码（从 1 开始）")
    private int page;

    @Schema(description = "每页条数")
    private int size;

    @Schema(description = "总页数")
    private long totalPages;

    public static <T> PageResult<T> of(List<T> items, long total, int page, int size) {
        long totalPages = size > 0 ? (total + size - 1) / size : 0;
        return PageResult.<T>builder()
                .items(items)
                .total(total)
                .page(page)
                .size(size)
                .totalPages(totalPages)
                .build();
    }
}
