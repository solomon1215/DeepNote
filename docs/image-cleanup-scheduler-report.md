# 功能报告：孤儿图片定时清理与图片生命周期治理

- **提交**：`90757c8c4b4dfc841e2bf3dfa7f4266d8f4b2a8e`（短哈希 `90757c8`）
- **提交信息**：`feat: 孤儿图片定时清理（打标延迟删除+时光机/回收站引用保护+磁盘兜底与多实例锁），修复图片跨月路径与永久删除漏删文件`
- **所属分支**：`feat/yjs-crdt-collaboration`
- **提交时间**：2026-12-29 23:13:50 +0800
- **变更规模**：17 个文件，新增 954 行、删除 12 行（其中生产代码约 607 行、测试代码 337 行，不含工作日志）
- **当前上线状态**：已部署到本地后端（8080）运行，**默认开启 `dry-run` 演习模式**（只扫描与打日志，不真删数据）

---

## 1. 背景与目标

笔记图片上传（提交 `54d3850`）落地后，图片文件与 `file_assets` 元数据独立存储，笔记正文只保存 `/api/files/images/{fileName}` 短链接。该模式下存在三类垃圾图片无人回收：

1. **传了没用上的图**：上传成功但用户关闭页面、未插入正文，`note_id` 为 `NULL`。
2. **正文里删掉的旧图**：`<img>` 已从正文移除，但 `file_assets.note_id` 非空，文件一直留在磁盘。
3. **永久删除笔记遗留的无头文件**：原 `permanentDeleteNote` 物理删除 `notes` 行，触发 `file_assets` 外键 `ON DELETE CASCADE` 删除元数据行，但**磁盘文件残留**，且数据库里已无任何记录可查。

目标是在**绝不误删仍被引用的图片**（含时光机历史版本、回收站未彻底删除笔记、跨笔记共享引用）的前提下，自动回收上述三类垃圾，并抽离在存储接口层以兼容未来切换 S3 / MinIO。

---

## 2. 技术方案概览

| 维度 | 实现方式 |
|---|---|
| 调度框架 | Spring `@Scheduled` + `@EnableScheduling`（底层 JDK `ScheduledThreadPoolExecutor`），无新增依赖、不引 Quartz |
| 执行频率 | cron 默认 `0 0 4 * * ?`（每天凌晨 4 点），显式指定 `zone = "Asia/Shanghai"` 防容器 UTC 偏移 |
| 调度线程池 | `spring.task.scheduling.pool.size: 2`，避免清理耗时阻塞其他定时任务 |
| 清理算法 | 两阶段 **Mark-and-Sweep**（首次无引用只打标 → 7 天冷静期 → 恢复引用自动撤标 → 到期先删物理文件后删库行） |
| 引用保护范围 | `notes.content`（含回收站笔记）+ `note_versions.content`（时光机历史快照）全量引用扫描 |
| 多实例防并发 | 同一 JDBC 连接内执行 MySQL 命名锁 `GET_LOCK('full_notebook_file_cleanup', 0)` / `RELEASE_LOCK`，抢不到锁直接跳过 |
| 存储抽象兼容 | `FileStorageService` 新增分页 `list(prefix, cursor, limit)` 与 `lastModified` 元数据，本地目录与对象存储均可实现 |
| 安全兜底 | 默认 `dry-run=true` 演习模式；只认 32 位十六进制 UUID 标准图片文件名；无头文件需同时满足“库表无记录 + 修改时间超冷静期” |

### 架构与数据流

```
@Scheduled(cron, zone="Asia/Shanghai")
        │
        ▼
FileCleanupScheduler.runScheduled()
  ├─ enabled=false → 跳过
  ├─ 获取独立 JDBC 连接 → SELECT GET_LOCK('full_notebook_file_cleanup', 0)
  │     └─ 返回 0（他实例正在跑）→ 释放连接并跳过本轮
  └─ FileCleanupService.cleanup(dryRun, graceDays)
        │
        ├─ ① 收集引用集 referencedNames:Set<String>
        │     ├─ 游标扫描 notes（id > lastId 且 content 含图片前缀，含回收站）
        │     └─ 游标扫描 note_versions（同上）→ 正则提取 fileName 汇总
        │
        ├─ ② Mark（刷新打标，分批 batchSize）
        │     ├─ 未打标且不在 referencedNames → unreferenced_since = now()
        │     └─ 已打标但在 referencedNames 中 → unreferenced_since = NULL（撤标）
        │
        ├─ ③ Sweep（到期清除，unreferenced_since < now - graceDays）
        │     ├─ 先 fileStorageService.delete(storagePath)（幂等，文件不存在不报错）
        │     └─ 物理删除成功后再 deleteByIds 删除 file_assets 行
        │        （删除失败保留库行，下轮自动重试，绝不产生新的无头文件）
        │
        └─ ④ 磁盘无头文件兜底清理
              └─ fileStorageService.list("images", cursor, limit)
                  过滤：标准 UUID 文件名 + 库表 IN 查不到 + lastModified 超冷静期
```

---

## 3. 数据库变更与幂等迁移

同步修改了 `schema.sql`（新库建表）与 `SchemaMigrationRunner.ensureFileAssetsTable()`（老库启动幂等迁移，先查 `information_schema` 再执行 DDL）：

| 变更项 | 说明 |
|---|---|
| `storage_path VARCHAR(255)` | 记录文件真实相对存储路径（如 `images/2026/12/xxx.png`） |
| `unreferenced_since DATETIME NULL` | 首次判定无人引用的时间；`NULL` 表示正在引用或未确认 |
| 联合索引 `idx_unref_since_id (unreferenced_since, id)` | 支撑已打标/未打标过滤与游标分页 |
| 存量数据回填 | `storage_path` 为空的行，按 `created_at` 的年月推导回填（避免用当前时间导致跨月错误） |

---

## 4. 顺带修复的两个历史缺陷

### 4.1 图片跨月读取 404 隐患（严重）

- **原因**：原 `openImage` 与上传均用 `LocalDate.now()` 拼接路径 `images/yyyy/MM/{fileName}`，而 `file_assets` 未存路径。**12 月上传的图片进入 1 月后会按 `2027/01` 去找文件，全部 404**；定时清理也会按错路径删不到文件。
- **修复**：`file_assets` 新增 `storage_path` 列持久化真实路径，读取、删除、清理统一走 `resolveStoragePath(asset)`（老数据兜底按 `created_at` 推导）。

### 4.2 永久删除笔记漏删磁盘文件与共享图风险

- **原因**：`ON DELETE CASCADE` 只删库行不删磁盘文件；若粗暴改为直接删文件，又可能误删正文中引用了同一图片的其他笔记。
- **修复**：`NoteService.permanentDeleteNote` 在删除笔记前调用 `fileAssetService.deleteImagesForNote(noteId)`：
  - 若图片 URL 仍出现在**其他笔记正文**或其他笔记的**历史版本**中：只把 `note_id` 解绑为 `NULL`，保留文件与元数据，避免误删共享图。
  - 若无其他引用：删除 `file_assets` 行。
  - **2026-12-30 事务一致性加固**：外部引用检查改为**一次正向游标扫描**（替代逐图 `LOCATE` 全表扫）；元数据解绑/删除在事务内完成（SQL 异常直接向上抛出触发整体回滚，不吞异常）；**物理文件注册到事务 `afterCommit` 提交成功后再删**，彻底杜绝“事务回滚导致笔记还在但图片文件已被删”的数据丢失。若提交后物理删除失败，库行已删，残留文件由无头文件兜底扫描自动回收。

---

## 5. 配置项说明

位于 `backend/src/main/resources/application.yml` 的 `app.file-cleanup` 下，均支持环境变量覆盖：

| 配置项 | 环境变量 | 默认值 | 说明 |
|---|---|---|---|
| `app.file-cleanup.enabled` | `FILE_CLEANUP_ENABLED` | `true` | 总开关，`false` 时定时触发直接跳过 |
| `app.file-cleanup.dry-run` | `FILE_CLEANUP_DRY_RUN` | **`true`** | **演习模式**：只统计和打印抽样文件名，不修改任何打标、不删库行、不删文件 |
| `app.file-cleanup.cron` | `FILE_CLEANUP_CRON` | `0 0 4 * * ?` | 触发表达式（时区固定 `Asia/Shanghai`） |
| `app.file-cleanup.grace-days` | `FILE_CLEANUP_GRACE_DAYS` | `7` | 冷静期天数（代码限制最小 1 天） |
| `app.file-cleanup.batch-size` | `FILE_CLEANUP_BATCH_SIZE` | `500` | 游标分页批大小（代码夹紧在 `[50, 1000]`） |

> 一张废图的实际最长保留时间 ≈ **冷静期 + 一次调度间隔**。默认 7 天冷静期 + 每天跑一次，最多约 **8 天**自动清除，平均约 7.5 天。若希望立即彻底停用调度（而非只演习），设 `FILE_CLEANUP_ENABLED=false`。

**如何正式开启删除**：
确认日志中的候选名单合理后，在根目录 `.env` 增加一行并重启后端：
```bash
FILE_CLEANUP_DRY_RUN=false
```

---

## 6. SQL 与索引命中验证（EXPLAIN）

所有新增 SQL 均在真实 MySQL 容器（`full_notebook-mysql-1`）执行 `EXPLAIN` 验证，基础表**全部命中 `range` / `ref` / `const` / 覆盖索引，无全表 `ALL` 扫描**：

| 查询场景 | 执行计划要点 |
|---|---|
| 引用扫描（`notes` / `note_versions` 按 `id > ?` 且 `LOCATE(前缀, content) > 0` 游标分页） | `type=range`，命中 `PRIMARY`，避免一次性把全部正文读入 JVM 内存 |
| 未打标候选分页（`unreferenced_since IS NULL AND id > ? ORDER BY id`） | `type=range`，优化器选 `PRIMARY` 游标范围扫描（避免跨时间值排序触发 `filesort`） |
| 已打标候选分页（`unreferenced_since IS NOT NULL AND id > ? ORDER BY id`） | 同上，主键有序游标扫描，无 `filesort` |
| 到期清除查询（`unreferenced_since IS NOT NULL AND unreferenced_since < ?`） | 命中 `idx_unref_since_id` 索引范围扫描 |
| 按主键批量打标 / 撤标 / 删除（`WHERE id IN (...)`） | `type=range`，命中 `PRIMARY` |
| 批量按文件名查已存在记录（`WHERE file_name IN (...)`） | 命中唯一索引 `uk_file_name`（小表下走覆盖索引扫描，`Extra=Using index` 不回表） |
| 永久删除前共享引用判断（`SELECT EXISTS(... LOCATE(url, content) > 0)`） | 仅作用于被永久删除的少数图片，相关子查询索引访问，不做全表扫描 |

---

## 7. 测试与真机验证结果

### 7.1 单元测试

- **总计 82 项全部通过**（`mvn test` 退出码 0）。
- 新增 `FileCleanupServiceTest`（8 项核心场景）与 `FileCleanupSchedulerTest`（命名锁获取/释放/异常关闭连接/开关关闭/抢锁失败跳过），扩充 `FileAssetServiceTest`（跨月路径读取与永久删除共享图保护）：
  - 未过冷静期只打标不删；历史版本引用撤标保护；回收站笔记引用保护；正文引用保护；
  - 到期清除遵循「先删文件成功、后删库行」顺序；物理删除失败时保留库行等待重试；
  - 磁盘无头文件仅清理超期且无元数据者；`dry-run=true` 全程零写库、零删文件；
  - `LocalFileStorageService.list` 游标分页与 `..` 路径穿越防护。

### 7.2 真机定时调度端到端验证

临时以 `cron = */15 * * * * ?`（每 15 秒一次）启动后端，让 Spring 调度线程 `[scheduling-1]` 真实自动触发，并预置 6 类测试图片：

| 编号 | 预置场景 | `dry-run=true` 表现 | `dry-run=false` 正式清理结果 |
|---|---|---|---|
| 1 | 已打标 9 天的孤儿图 | 文件保留、标记不变 | **物理文件与库行均删除** |
| 2 | 首次发现的未打标孤儿图 | 不打标、文件保留 | **打上当次时间标记，文件保留进入冷静期** |
| 3 | 正文已删但 `note_versions` 历史快照仍引用（且原已打标） | 不改标记、文件保留 | **自动撤销标记（`unreferenced_since` 清空），文件保留** |
| 4 | 当前笔记正文正在引用（且原已打标） | 不改标记、文件保留 | **自动撤标，文件保留** |
| 5 | 磁盘存在但无库记录、10 天前修改的无头文件 | 不删 | **删除磁盘文件** |
| 6 | 磁盘存在但无库记录、刚写入的新文件 | 不删 | **保留**（防误删正在上传落库的文件） |

- **Dry-run 零写入核验**：演习后逐行比对数据库 `unreferenced_since` 与播种值完全一致，磁盘 6 个文件全部原样保留。
- **永久删除笔记联动清理核验**：通过 `DELETE /api/notes/{id}` + `DELETE /api/notes/{id}/permanent` 真机删除笔记 3、4 后，未被共享的图片物理文件与元数据行同步清零。
- 所有测试笔记、版本快照、`file_assets` 测试行与磁盘 `a*` 测试文件均已清理干净，后端已恢复正式默认配置重新启动并通过健康检查。

---

## 8. 涉及代码文件清单

| 文件 | 变更内容 |
|---|---|
| `config/SchemaMigrationRunner.java`、`resources/schema.sql` | `file_assets` 新增列、索引与存量 `storage_path` 回填 |
| `model/FileAsset.java` | 实体补充 `storagePath`、`unreferencedSince` |
| `mapper/FileAssetMapper.java` | 路径/标记更新、`EXISTS` 共享引用判断、按笔记查图片等 |
| `mapper/FileCleanupMapper.java`（新增） | 引用游标扫描、候选分页、批量打标/撤标/删除、文件名批量查重 SQL |
| `service/FileStorageService.java` | 接口新增 `StoredObject` 记录与分页 `list(prefix, cursor, limit)` |
| `service/LocalFileStorageService.java` | 本地分页遍历实现与 `lastModified` 返回、安全路径约束 |
| `service/FileAssetService.java` | `storage_path` 读写、永久删除联动清理（`deleteImagesForNote`）、跨月路径修复 |
| `service/NoteService.java` | `permanentDeleteNote` 接入图片联动清理 |
| `service/FileCleanupService.java`（新增，313 行） | Mark-and-Sweep 核心算法、`dry-run`、无头文件清理、统计报告输出 |
| `service/FileCleanupScheduler.java`（新增） | `@Scheduled` 排程、`enabled` 开关、MySQL `GET_LOCK` 多实例互斥 |
| `FullNotebookApplication.java`、`resources/application.yml` | `@EnableScheduling`、调度线程池大小与清理配置项 |
| 测试 3 个文件 | `FileCleanupServiceTest`、`FileCleanupSchedulerTest`（新增）、`FileAssetServiceTest`（扩充） |

---

## 9. 运维观察与后续可选改进

- **日常观察日志关键字**：`图片清理完成(dryRun=...)`，一行汇总被引用数、未打标数、本轮新打标数、撤标数、到期可删/已删数、磁盘无头数、预计/实际释放空间（MB）与失败数；`dry-run` 下额外打印无引用未打标文件的抽样文件名（最多前 20 个）便于人工抽查。
- **多实例说明**：单实例下 `GET_LOCK` 保证上一轮未结束时本轮不会重入冲突；多实例部署共享同一 MySQL 时同样互斥。若后端在凌晨 4 点停机，本轮内存排程不补跑，第二天自动恢复，对垃圾清理业务无影响。
- **后续可选增强**（当前未做）：
  1. 连续观察数日后将 `.env` 中 `FILE_CLEANUP_DRY_RUN=false` 正式开启自动删除；
  2. 若未来切换对象存储，新增 `FileStorageService` 的 S3/MinIO 实现即可复用同一套清理逻辑（`list` 对应 `ListObjectsV2` 分页）；
  3. 清理指标（回收字节数、失败数）如需可视化，可后续接入 Micrometer 指标。
