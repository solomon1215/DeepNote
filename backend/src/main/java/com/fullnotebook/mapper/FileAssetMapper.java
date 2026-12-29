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

    @Select("SELECT " + COLUMNS + " FROM file_assets WHERE note_id IS NULL AND uploader_id = #{uploaderId} ORDER BY id DESC LIMIT 200")
    List<FileAsset> findUnboundByUploader(@Param("uploaderId") Long uploaderId);

    @Update("<script>" +
            "UPDATE file_assets SET note_id = #{noteId} " +
            "WHERE note_id IS NULL AND uploader_id = #{uploaderId} AND id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach>" +
            "</script>")
    int bindNoteIds(@Param("noteId") Long noteId, @Param("uploaderId") Long uploaderId, @Param("ids") List<Long> ids);

    @Update("UPDATE file_assets SET note_id = NULL, unreferenced_since = NULL WHERE id = #{id}")
    int unbindNote(@Param("id") Long id);

    @Select("SELECT EXISTS(SELECT 1 FROM notes WHERE id != #{excludeNoteId} AND LOCATE(#{url}, content) > 0) AS flag")
    boolean existsOtherNoteWithUrl(@Param("excludeNoteId") Long excludeNoteId, @Param("url") String url);

    @Select("SELECT EXISTS(SELECT 1 FROM note_versions WHERE note_id != #{excludeNoteId} AND LOCATE(#{url}, content) > 0) AS flag")
    boolean existsVersionWithUrl(@Param("excludeNoteId") Long excludeNoteId, @Param("url") String url);

    @Delete("DELETE FROM file_assets WHERE id = #{id}")
    int deleteById(@Param("id") Long id);
}
