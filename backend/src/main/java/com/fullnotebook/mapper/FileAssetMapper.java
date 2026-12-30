package com.fullnotebook.mapper;

import com.fullnotebook.model.FileAsset;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface FileAssetMapper {

    String COLUMNS = "id, file_name, storage_path, note_id, uploader_id, mime_type, file_size, unreferenced_since, created_at";

    @Insert("INSERT INTO file_assets (file_name, storage_path, note_id, uploader_id, mime_type, file_size, created_at) " +
            "VALUES (#{fileName}, #{storagePath}, #{noteId}, #{uploaderId}, #{mimeType}, #{fileSize}, NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(FileAsset asset);

    @Select("SELECT " + COLUMNS + " FROM file_assets WHERE file_name = #{fileName}")
    FileAsset findByFileName(@Param("fileName") String fileName);

    @Select("SELECT " + COLUMNS + " FROM file_assets WHERE note_id = #{noteId} ORDER BY id")
    List<FileAsset> findByNoteId(@Param("noteId") Long noteId);

    /** 按正文提取出的文件名走 uk_file_name 精确点查未绑定图，避免全平台未绑定图扫描（FORCE 防止 note_id 大量 NULL 导致基数失真误选 idx_note_id） */
    @Select("<script>" +
            "SELECT id FROM file_assets FORCE INDEX (uk_file_name) " +
            "WHERE note_id IS NULL AND uploader_id = #{uploaderId} AND file_name IN " +
            "<foreach collection='fileNames' item='fn' open='(' separator=',' close=')'>#{fn}</foreach>" +
            "</script>")
    List<Long> findUnboundIdsByFileNames(@Param("uploaderId") Long uploaderId,
                                         @Param("fileNames") List<String> fileNames);

    @Update("<script>" +
            "UPDATE file_assets SET note_id = #{noteId} " +
            "WHERE note_id IS NULL AND uploader_id = #{uploaderId} AND id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int bindNoteIds(@Param("noteId") Long noteId, @Param("uploaderId") Long uploaderId, @Param("ids") List<Long> ids);

    @Update("<script>" +
            "UPDATE file_assets SET note_id = NULL, unreferenced_since = NULL WHERE id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int unbindNotes(@Param("ids") List<Long> ids);

    @Delete("<script>" +
            "DELETE FROM file_assets WHERE id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int deleteByIds(@Param("ids") List<Long> ids);
}
