package com.fullnotebook.mapper;

import com.fullnotebook.model.FileAsset;
import org.apache.ibatis.annotations.*;

import java.util.List;
import java.util.Map;

@Mapper
public interface FileCleanupMapper {

    String COLUMNS = "id, file_name, storage_path, note_id, uploader_id, mime_type, file_size, unreferenced_since, created_at";

    /** 游标分页拉取正文包含图片前缀的笔记（含回收站笔记），只查主键范围，不拉无关大字段 */
    @Select("SELECT id, content FROM notes WHERE id > #{lastId} " +
            "AND content LIKE CONCAT('%', #{urlPrefix}, '%') ORDER BY id ASC LIMIT #{limit}")
    @Options(fetchSize = 50)
    List<Map<String, Object>> scanNoteImageContents(@Param("lastId") Long lastId,
                                                    @Param("urlPrefix") String urlPrefix,
                                                    @Param("limit") int limit);

    /** 游标分页拉取历史版本中包含图片前缀的快照（含 note_id 便于排除本笔记自身的版本），保证时光机引用的图不被误删 */
    @Select("SELECT id, note_id, content FROM note_versions WHERE id > #{lastId} " +
            "AND content LIKE CONCAT('%', #{urlPrefix}, '%') ORDER BY id ASC LIMIT #{limit}")
    @Options(fetchSize = 50)
    List<Map<String, Object>> scanVersionImageContents(@Param("lastId") Long lastId,
                                                       @Param("urlPrefix") String urlPrefix,
                                                       @Param("limit") int limit);

    /** 未打标候选分页：命中 idx_unref_since_id(unreferenced_since, id) 或主键有序范围 */
    @Select("SELECT " + COLUMNS + " FROM file_assets " +
            "WHERE unreferenced_since IS NULL AND id > #{lastId} ORDER BY id ASC LIMIT #{limit}")
    List<FileAsset> findUnmarkedPage(@Param("lastId") Long lastId, @Param("limit") int limit);

    /** 已打标候选分页：在内存里一次完成“重新引用撤标”和“到期删除”两类判断 */
    @Select("SELECT " + COLUMNS + " FROM file_assets " +
            "WHERE unreferenced_since IS NOT NULL AND id > #{lastId} ORDER BY id ASC LIMIT #{limit}")
    List<FileAsset> findMarkedPage(@Param("lastId") Long lastId, @Param("limit") int limit);

    @Update("<script>" +
            "UPDATE file_assets SET unreferenced_since = NOW() " +
            "WHERE unreferenced_since IS NULL AND id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int markUnreferenced(@Param("ids") List<Long> ids);

    @Update("<script>" +
            "UPDATE file_assets SET unreferenced_since = NULL " +
            "WHERE unreferenced_since IS NOT NULL AND id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int clearUnreferencedMarks(@Param("ids") List<Long> ids);

    @Select("<script>" +
            "SELECT file_name FROM file_assets WHERE file_name IN " +
            "<foreach collection='fileNames' item='fn' open='(' separator=',' close=')'>#{fn}</foreach>" +
            "</script>")
    List<String> findExistingFileNames(@Param("fileNames") List<String> fileNames);

    @Delete("<script>" +
            "DELETE FROM file_assets WHERE id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int deleteByIds(@Param("ids") List<Long> ids);
}
