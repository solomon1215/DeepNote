# MySQL ngram 全文搜索说明

## 1. 索引与自动迁移
- 索引：`ft_notes_search`（`FULLTEXT`），列为 `(title, content)`，`WITH PARSER ngram`。
- 新建库：`schema.sql` 建 `notes` 表时直接创建该全文索引。
- 已有库：`SchemaMigrationRunner` 启动时检查 `information_schema.statistics` 是否已有该索引，缺失且 `ngram` 插件为 `ACTIVE` 时自动执行 `ALTER TABLE notes ADD FULLTEXT INDEX ... WITH PARSER ngram`；若插件不可用或建索引失败仅记录告警，不影响应用启动。
- 当前实例：`ngram_token_size = 2`，`ngram` 插件内建启用。

## 2. 查询策略与降级
接口保持不变：`GET /api/notes/search?keyword=...`（AI 工具 `searchNotes` 同步受益）。

`NoteService.searchNotes` 规则：
1. 空串 / 纯空白直接返回 `[]`；关键词最长截取 100 字符。
2. 从 `information_schema` / `@@global.ngram_token_size` 读取分词长度（默认 2），按非字母/数字拆词，剔除布尔运算符（`+ - < > ( ) ~ * " @`）等字符，只保留长度 ≥ `ngram_token_size` 的词元（小写去重，最多 12 个）。
3. 有有效词元：构造 `+词1 +词2` 交给 `MATCH(title, content) AGAINST (... IN BOOLEAN MODE)`，按 `relevance_score DESC, updated_at DESC` 排序，最多返回 50 条。
4. 降级为 `LIKE`（使用 `LOCATE(keyword, title) > 0 OR LOCATE(keyword, content) > 0`，避免 `%`/`_` 通配符注入）的场景：
   - 关键词全是单字（如「春」「a」）或纯标点（`ngram` 无法为不足 2 字的分词建索引项）；
   - 全文检索抛出 `DataAccessException`（例如索引尚未建好或不支持 ngram 的环境）。
5. 权限与范围：仅返回当前用户拥有或参与协作、未删除且未归档的笔记；相关度计算在数据库内过滤前完成，结果逐篇填充 `myPermission` 与标签。

## 3. 返回字段与前端展示
- `NoteDTO` 新增 `snippet`（剥离 HTML 标签与常见实体、围绕首个命中词截取的约 100 字摘要，超长带省略号）与 `relevanceScore`。
- `notesApi.ts` 的 `Note` 类型新增 `snippet?`、`relevanceScore?`。
- 复用组件 `frontend/src/components/common/HighlightText.tsx`（纯 React `<mark>` 渲染，无 `dangerouslySetInnerHTML`）：
  - `CollapsibleSidebar`：左侧主导航搜索下拉加宽至 300px，展示高亮标题 + 最多两行摘要；支持 ↑/↓ 选择、Enter 打开（默认第一条）、Esc 关闭；查询词去首尾空格防抖。
  - `EditorSidebar`：编辑器内侧边栏搜索由「仅前端过滤标题」升级为调用后端全文搜索接口，命中正文时展示高亮摘要；暗色主题样式同步适配。

## 4. 测试与已知边界
- 单元测试：`mvn test` 共 46 项全部通过（`NoteServiceTest` 25 项，新增多词布尔拼接、单字降级、特殊字符降级、全文异常兜底、空关键词、摘要窗口截取 6 项搜索用例）。
- 真机验证：MySQL `EXPLAIN` 确认走 `ft_notes_search`（`fulltext`）；中文多字搜索标题相关度高于纯正文命中；单字与特殊字符返回 200；协作者仅能搜到自己有权限的笔记。Playwright 验证下拉双结果高亮/摘要、回车跳转、编辑器侧边栏按「牛奶」命中正文并高亮，测试数据均已清理。
- 已知边界：
  - `content` 存的是富文本 HTML，全文索引建在原始 HTML 上，标签属性中的英文类名（如 `language-js`）可能被搜到；中文内容不受影响。
  - 未归档过滤沿用原搜索行为；回收站笔记不进入搜索结果。
  - 单字查询走 `LOCATE` 扫描，数据量很大时单字查询相对慢，属预期兜底行为。

## 5. 纯文本索引与 N+1 优化（后续增强，替代早期 `ft_notes_search`）
为解决第 4 节提到的「HTML 标签 class 名 / 表格 JSON 键名被全文索引命中」问题，并消除列表页 N+1 查询：

1. **纯文本列 `content_text`**：
   - `notes` 新增 `content_text MEDIUMTEXT`，全文索引改为 `ft_notes_text (title, content_text) WITH PARSER ngram`。
   - 新全文索引就绪后自动 `DROP INDEX ft_notes_search`，迁移过程不留无索引窗口。
2. **统一纯文本提取 `PlainTextExtractor`（Java）与 `plainText.js`（协同服务）**：
   - 富文本：剔除 `script/style`，块级标签转换为空格、行内标签直接移除以保证跨标签词连续（`量<b>子计</b>算` → `量子计算`），解码常见实体与数字实体。
   - 表格 JSON：提取工作表名、各单元格 `v`（值）与 `f`（公式）拼接成文本，不含 `cellData`/`sheet-001` 等结构字段。
3. **写入与回填路径全覆盖**：
   - `SchemaMigrationRunner`：启动自动补列，按 200 篇一批回填 `content_text IS NULL` 存量行（不改 `updated_at`），再建索引、下线旧索引。
   - REST 新建 / 更新（`NoteService`）、模板生成笔记（`TemplateService`）、协同落盘 `storeState`（同事务写 `notes.content` 与 `content_text`）均同步维护。
   - 全文检索（`searchByFulltext`）与兜底字面检索（`searchByKeyword`）均改为查 `title + content_text`，摘要基于纯文本生成。
4. **消除列表 N+1（`toDTOList`）**：
   - `TagMapper.findByNoteIds`（一次 `IN` 查回全部标签）与 `NoteMapper.findCollaboratorPermissions`（一次 `IN` 查回全部协作角色）；所有者角色直接按 `authorId == viewerId` 内存判定为 `OWNER`。
   - 所有列表接口（全部/收藏/协作/归档/回收站/搜索）统一走 `toDTOList`；单条 `getNote` 保留原路径。
   - 效果：32 篇笔记的 `GET /api/notes` 与 `GET /api/notes/search` 固定只产生 **3 条业务 SELECT**（主查询 + 批量标签 + 批量权限），相比原先最多 `1 + 2N`（约 65 条）大幅下降。单测含 `never()).findByNoteId` 回归守卫。
