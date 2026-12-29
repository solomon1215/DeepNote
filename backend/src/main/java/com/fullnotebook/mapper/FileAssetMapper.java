package com.fullnotebook.mapper;

import com.fullnotebook.model.FileAsset;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface FileAssetMapper {

    @Insert("INSERT INTO file_assets (file_name, note_id, uploader_id, mime_type, file_size, created_at) " +
            "VALUES (#{fileName}, #{noteId}, #{uploaderId}, #{mimeType}, #{fileSize}, NOW())")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(FileAsset asset);

    @Select("SELECT id, file_name, note_id, uploader_id, mime_type, file_size, created_at " +
            "FROM file_assets WHERE file_name = #{fileName}")
    FileAsset findByFileName(@Param("fileName") String fileName);

    @Select("SELECT id, file_name, note_id, uploader_id, mime_type, file_size, created_at " +
            "FROM file_assets WHERE note_id IS NULL AND uploader_id = #{uploaderId} ORDER BY id DESC LIMIT 200")
    List<FileAsset> findUnboundByUploader(@Param("uploaderId") Long uploaderId);

    @Update("<script>" +
            "UPDATE file_assets SET note_id = #{noteId} " +
            "WHERE note_id IS NULL AND uploader_id = #{uploaderId} AND id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int bindNoteIds(@Param("noteId") Long noteId, @Param("uploaderId") Long uploaderId, @Param("ids") List<Long> ids);
}
