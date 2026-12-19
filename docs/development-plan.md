# 一起阅读 · 开发方案（最小闭环）

依据[产品设计与行为规范](product-design.md)。当前 0.3.0 已把 0.2.0 的搜索、批注、导出、共享进度和视觉读图能力全部收回，只留下最小闭环。本文说明目标架构、接口约定、维护边界和重建／回归方法，供实现与维护者使用；面向用户的使用说明见 [README](../README.md)。

## 目标与原则

最小闭环是：**一个阅读面板、一个模型工具、一份持久化数据（书签）**。

- 阅读面板由浏览器用 PDF.js 渲染并提取原生文字层；插件负责“显示哪份 PDF、第几页”。
- 模型只表达意图（这一页、前一页、后一页、指定页）并阅读 `pages` 返回的一页文字。相对偏移解析与裁剪、绝对页校验、版本和竞态校验都在插件内完成。
- 模型对正文只读；页面文字按需一次一页，最多 20000 字符，不提供图片、整本内容或内部字段。
- 宿主只负责工作区边界、工具注册、系统提示、消息桥和书签文件；浏览器不持久化阅读位置、不保留旧版批注。
- 不引入新的持久化、索引、后台任务或写回 PDF 的能力。

## 目标架构与模块职责

### `index.mjs`：宿主入口

- 导出 `name='dsh-reading'` 与 `inject`（`webServer`、`workspaceFiles`、`fs`、`tools`、`sessions`、`systemPrompt`），在 `apply(ctx)` 中注册全部资源。
- 系统提示：`dsh-reading-guidance`（`systemPrompt.section`，order 630）只保留一句英文简介；动作、参数、返回与 `relative` 裁剪集中在工具 `description`；`dsh-reading-view`（`systemPrompt.context`，order 510，required）调用 `readingContext` 只注入当前路径与页序。
- 工具：`ctx.tools.register(defineTool({ name:'reading_document', host:'independent', ... }))`。`action` 枚举只有 `open`、`pages`、`navigate`、`close`、`bookmark_add`、`bookmark_list`、`bookmark_open`、`bookmark_remove`、`bookmark_update`；参数只有 `action`、`path`、`title`、`note`、`id`、`page`、`relative`。`output.render` 只输出 JSON 文本，不生成图像附件。
- 会话快照：`agent/inbox/claimed` 事件里，若 `message.source.kind === 'user'`，把 `views.get(session.id)` 深拷贝进 `turns`（WeakMap，下一次用户消息覆盖）。上下文取 `readingContext(turns.get(session) ?? views.get(session.id))`。工具执行时取同一个 `turn` 随任务下发给浏览器。
- 成功后的快照更新：`captureActions = open/navigate/bookmark_open/close`，成功且宿主有该会话视图时，用最新 `views` 覆盖 `turns`。委托定位／翻页成功后本轮后续的“这一页”跟随新位置；`pages` 和纯书签查询不改变快照。
- 任务桥：`pending` 按 session 只保留一个任务；重复调用返回“阅读器正在处理请求，请稍后重试”。每次调用生成随机 `id`，带 `args`、发言时 `turn`、45 秒截止时间、`AbortController`；调用方 `signal` 取消时返回“请求已取消”。`dispose` 时结束所有待处理任务。
- HTTP（均由 `ctx.webServer.register` 注册，`auth:'required'`）：
  - `/ka-reading-worker`：返回 `pdf.worker.mjs`，`Content-Type: text/javascript`，缓存 `private, max-age=3600`。
  - `/ka-reading`：只接受带 `x-ka-reading: 1` 的 POST；若有 `sec-fetch-site` 必须为 `same-origin`，若有 `origin` 必须与 Host 同源；正文上限 14,000,000 字节（按 UTF-8 字节累计，多字节字符可跨 chunk）。使用 `sessionId` 取 `ctx.workspaceFiles.scopeOf` 限定工作区。允许的动作只有界面／投递用的 `list`、`view`、`bookmark`、`load` 和 `poll`、`claim`、`ack`、`active`；其它一律返回“未知操作”。
  - `view` 只把 `{path,page,total,version,visible,viewRevision}` 写入 `views`。`poll` 只返回未认领任务（`id,args,turn,deadline`）；`claim` 固化一次性 token；`ack` 只接受同 id、同 token 的结果；`active` 报告某 jobId 是否仍有效；`load` 调 `readPDF` 并以 base64 返回 PDF 和宿主版本。

### `context.mjs`：模型只看当前位置

`readingContext(view)` 只在 `visible` 为真、`path` 为非空字符串、`page` 为正整数时返回一行文本：`Current PDF at user message: ` 加 JSON `{"path":...,"page":...}`。不包含 `total`、`pageLabels`、`outline`、`version`、`viewRevision`、选区、批注、搜索或书签，也不附加调用规则；隐藏或非法时返回空字符串。该函数是模型可见位置的唯一出口，改动时保持白名单。

### `core.mjs`：工作区与 PDF 边界

- `listPDFs(fs, workspaceRoot, currentPath, signal)` 递归工作区；跳过点号开头的项目、`node_modules`、非 `.pdf`、工作区外目标；按修改时间倒序；返回 `{files, skipped}`，每项含 `path`、`size`、`modified`、`tooLarge`、`current`。只供界面选择器使用，不读正文。
- `readPDF(ctx, sessionId, path)` 校验会话工作区、`.pdf` 后缀、路径穿越／控制字符、`ctx.fs.contains`、文件类型与 64 MiB 上限；校验 `%PDF-` 头与读取前后版本一致；返回 `{data: base64, version}`。
- `relativeName(root,target)` 输出工作区相对路径（统一用 `/`）；`writePolicy(ctx,sid)` 取会话的沙箱写入策略，供书签写入使用。

### `bookmarks.mjs`：唯一的持久化

- 文件固定为工作区根目录 `.dsh-reading-bookmarks.json`，沿用旧版的顶层数组格式；条目含 `id`、`path`、`page`、`title`、`note`、`fileVersion`、`createdAt`、`updatedAt`。不修改 PDF。
- `bookmarkAction(ctx,sid,args,view)` 处理 `bookmark_add`、`bookmark_list`、`bookmark_open`、`bookmark_remove`、`bookmark_update`。路径先规范为工作区相对路径并校验归属；同名书签需用 `id` 指定；新增与打开时检查 PDF 版本，版本变化要重新打开；新增只借用与目标 PDF 相同的发言视图中的页码和版本，显式指向另一份 PDF 时必须给出 `page`；标题、备注保留旧语义。
- 写入用 `createIfAbsent`／`replaceIfVersion` 加 `writePolicy`，输出超过 900,000 字节拒绝，读取上限 1 MiB，损坏时提示检查文件。`bookmark_open` 只返回记录与路径，实际定位由浏览器模型完成：同一文档 `locate(page)`，另一文档 `open(path, show, page, {strictPage:true})`。

### `delivery.mjs`：防重投递

`pollReader(call, active, execute)` 的顺序是 `poll` → `claim(token)` → 执行一次 → `ack({id,token,result})`。每次投递尝试只生成一个 token，传输重试沿用同一 token；`claim`／`ack` 最多尝试 3 次（150ms × 尝试次数的退避），执行体只运行一次。`pages` 等动作的异常由调用方转成 `{error}` 结果 ack 回去。

### `client.js`：浏览器入口

- 构建进 `bundle.js`；通过 `window.__ModuleLoader__.load({id:'dsh-reading',factory(require){...}})` 注册。每会话一个模型实例（`models` Map）；`call(action,data)` POST `/ka-reading`，带 `sessionId` 与 `X-KA-Reading: 1`；`load` 通过宿主 `load` 取 base64，再用 `pdfjs.getDocument({data,isEvalSupported:false})` 打开，返回 `{doc,version,path}`。worker 路径为 `/ka-reading-worker`。
- 注册右侧栏阅读标签与 conversation header／hero／document actions 入口；`.pdf` 文件旁有“阅读”按钮。`Entry` 每 650ms 轮询一次，拿到任务后每秒向宿主确认 `active`，用 `j.turn`、`deadline` 作为守卫执行 `m.run`；`close` 成功后关闭该会话所有阅读标签并核对；卸载时停止轮询并取消未完成的打开。
- 把 `createReaderUI(React, model, show, pdfjs.TextLayer)` 挂到右侧栏面板。

### `navigation.mjs`：浏览器会话模型

- 状态只在内存中：当前文档、`path`、`page`、`total`、`version`、`visible`、`zoom`、`fit`、`viewRevision`、`outline`、`pageLabels`、`bookmarks`、`panel`、`loading`、`status` 等。没有进度、草稿、批注或搜索结果状态。
- `sync()` 只把 `{path,page,total,version,visible,viewRevision}` 发给宿主，按 `syncRevision` 串行并跳过排队中的过期视图；已被更新视图取代的在途失败也不再覆盖最新状态，错误显示状态并提供 `retrySync`。`viewRevision` 在 `open`、`locate`、`reveal`、`close` 时递增。
- `open(path,show,page,options)`：加载后校验 `isCurrent`；显式 `page` 时严格校验范围；未给页码时同一路径保持当前页，否则第 1 页。读 `getPageLabels()`、清空 `outline`／`bookmarks`／面板等，提交后才 dispose 旧文档；失败保留旧文档。`strictPage` 只在工具 `open` 时开启。
- `locate(page)`：校验范围、递增 `viewRevision`／`position`、清空状态提示、同步视图；UI、目录、页码输入、书签、工具 `navigate` 都走它。`reveal()`：同会话内有文档且隐藏时恢复 `visible:true` 并同步，回到原页。`close()`：取消未完成打开、递增 `epoch`／`position`，设 `visible:false` 并同步，不销毁内存中的文档。
- `readOutline(doc)` 递归读取内嵌目录并把 destination 解析成文件页序，忽略缺失目标；仅供界面目录跳转，不进入工具。
- `MAX_PAGE_TEXT = 20000`。`readPageText(doc,page)` 只做 PDF.js `getTextContent()`：把 `str` 拼接、`hasEOL` 换行、其余加空格；超过上限先截断并标 `truncated`，再 `trim()`；空文本抛出“当前版本只支持文字型 PDF，这一页没有可提取的文字。”，不渲染、不生成图片、不 OCR。
- `run(a,turn,show,isCurrent,jobId)` 是浏览器端工具分发：
  - 开头 `isCurrent()` 守卫；带 `jobId` 时若 `turn.viewRevision` 与当前不同且动作不在 `pages`／`bookmark_add`／`bookmark_list` 白名单中，抛出“阅读位置已变化，请重新核对。”。
  - `open` 调 `open(...strictPage:true)`，返回 `{path,page}`；`close` 收起并返回 `{visible:false}`。
  - `pages`：要求 `visible` 且有文档；若传了 `path` 必须与当前文档一致，并校验 `turn.path`、`turn.version` 与当前一致；`page` 与 `relative` 只能给一个；基准页为 `turn.page`（同路径时）否则当前 `page`，缺省取基准页；`page` 必须为 `1..total` 的整数，越界报“这一页不存在。”；`relative` 接受任意整数，`base + relative` 裁到 `1..total`；取页前后都 `check()`，返回 `{path,page,text}`，截断时加 `truncated:true`，不调用 `locate`，不改变视图或 `turn`。
  - `navigate`：同样要求可见、若传了 `path` 必须与当前文档一致、校验发言目标与版本、必须给 `page` 或 `relative` 且不能同时给；按同一基准解析：绝对 `page` 越界报错并停在原页，`relative` 接受任意整数并裁到 `1..total`；`check()` 后 `await locate(target)`，校验 `position === at + 1`，返回 `{path,page}`。
  - 五个 `bookmark_*`：以发言时 `turn` 作为请求视图，调宿主 `bookmark`；新增／更新／删除成功后刷新列表，失败保留“书签已保存，列表刷新失败”提示；`bookmark_open` 同文档 `locate`、异文档 `open`，并校验 `position` 未被并发改变。
  - 其它动作一律“未知的阅读操作。”。异步工作以 `epoch` 和 `position` 防止旧加载、旧翻页、旧任务覆盖新视图；`cancelOpen()` 使正在加载的结果失效。

### `ui.mjs`：最小阅读面板

- 工作区 PDF 选择器：按文件名或目录过滤（仅文件名过滤，不是正文搜索）、刷新列表、显示大小和目录、禁用超过 64 MiB 或不可打开项；切换到别的文件即打开，选当前文件只收起面板。
- 工具栏与导航：上一页／下一页、页码输入、缩放（适合宽度／整页／100%／±）、宽窄栏（容器宽度 ≤620px 时侧栏覆盖为对话框）、键盘翻页与缩放；窄栏隐藏缩放。目录和书签面板：内嵌目录跳页、书签新增／编辑／删除／跳转；页脚显示当前页、可选印刷页码和提示，提供重试同步／取消打开／清除提示。
- 页面渲染：PDF.js `getPage` + `render` 到离屏画布，完成后才提交给可见画布；取消或失败保留上一张画面；重绘保留缩放后的滚动锚点。
- 不包含书内搜索、选区、高亮、批注、导出、图片识别或进度恢复入口。

### `page-layer.mjs`：仅原生文字层

- 只保留 `layerCSS` 与 `Layer` 组件：把 PDF.js `TextLayer` 渲染为透明可选文字层，提供原生文本选择和可访问性，不再有标记、浮钮、缩略图或任何工具条。
- `TextLayer` 会创建隐藏测量画布，CSS 用 `canvas.hiddenCanvasElement{display:none!important}` 隐藏；卸载时 `layer.cancel()` 并在微任务里 `TextLayer.cleanup()`，避免上一份文档的隐藏画布残留。

### 构建与依赖

- `build.mjs`：esbuild 把 `client.js` 打成 `bundle.js`（iife、es2022、legalComments eof），复制 `node_modules/pdfjs-dist/build/pdf.worker.min.mjs` 为 `pdf.worker.mjs`，复制 `pdfjs-dist/LICENSE` 为 `PDFJS-LICENSE`。
- `package.json`：0.3.0；运行时依赖只有 `pdfjs-dist@5.4.624`，开发依赖 `esbuild@0.27.2`；`engines.node >=24`、`engines.dsh >=0.3.0-rc.3`；`npm test` 为 `node --test *.test.mjs`。`files` 白名单包含上述运行模块、`bundle.js`、`pdf.worker.mjs`、`PDFJS-LICENSE` 和 `docs`。

## 关键数据与接口约定

### 工具动作与返回值

| 动作 | 参数 | 结果 |
| --- | --- | --- |
| `open` | `path`，可选 `page`（文件页序） | 成功 `{path,page}`；失败保留旧文档并返回错误 |
| `pages` | 可选 `page` 或 `relative`（互斥）；`relative` 接受任意整数并裁剪到文档范围 | `{path,page,text}`，截断时多一个 `truncated:true`；读不到文字返回错误；不返回 total／version／图片 |
| `navigate` | 必给 `page` 或 `relative`（互斥）；`relative` 接受任意整数并裁剪到文档范围 | 成功 `{path,page}` 并更新视图；绝对 `page` 越界报错且停在原页 |
| `close` | 无 | `{visible:false}`；随后客户端关闭阅读标签 |
| `bookmark_add` / `bookmark_list` / `bookmark_open` / `bookmark_remove` / `bookmark_update` | `title`、`note`、`id`、可选 `path`、可选 `page` | 由 `bookmarkAction` 返回路径与书签／列表；写入需用户明确要求 |

任务在浏览器离线或未认领时，宿主工具调用 45 秒后返回“阅读页面未响应，请保持当前会话界面在线后重试”。同一会话同时只允许一个待处理工具任务。

### 快照、页码与过期

- `view` 的 `total` 只用于浏览器内部边界和界面显示；`version` 用于校验文件未被替换；`viewRevision` 用于识别用户是否已改变视图。它们绝不进入 `readingContext` 或 `pages`／`navigate` 结果。
- `turns` 只在用户消息被 `agent/inbox/claimed` 领取时创建，取当时最近的 `views`（可能是 `visible:false`）；没有打开或已收起时上下文为空。
- `pages` 对发言页快照负责：用户发言后亲手翻页不影响本轮取页；`relative` 也相对发言时页。`navigate` 成功后，宿主捕获最新视图并覆盖 `turns`，后续工具调用才能以新页为“这一页”。
- 旧加载被新 `open` 取消时不会替换活动文档并销毁残留 PDF；旧书翻页或旧任务在 `epoch`、`position`、`viewRevision` 或 `turn.version` 不匹配时被拒绝；关闭后 `visible:false`，`pages`／`navigate` 直接报“请先打开 PDF。”。
- 同步视图失败时保留当前本地状态，页脚显示错误和“重试同步”；`retrySync()` 重新 `sync()`，不改变页码或可见性。

### 书签与旧数据

- `.dsh-reading-bookmarks.json` 保持已发布格式，不新增 schemaVersion；`bookmark_list` 只返回当前 PDF 的相对路径记录。书签跨会话可用，是唯一长期数据。
- `notes`／`progress` 等 0.2.0 文件不再有读写代码；保留用户文件即可，不迁移、不删除。旧版批注和高亮不在 0.3.0 显示。
- 旧独立插件 `dsh-pdf-index` 在源码、构建产物和使用流程中都不再被引用、安装或调用；阅读器只用自己的 `pages` 读取 PDF 原生文字层。

## 实现顺序与当前状态（0.3.0 已完成）

1. **锁定契约**：把工具枚举、参数、返回值、上下文和错误文案收敛到最小闭环；旧动作从 schema 和分发中删除。
2. **浏览器模型瘦身**：只保留 `open`／`locate`／`reveal`／`close`／目录／`run`；实现单页 `readPageText`、快照页解析、相对偏移裁剪、`epoch`／`position`／`viewRevision` 守卫和视图同步重试。
3. **书签与持久化**：把 `relativeName`、`writePolicy` 移入 `core.mjs`，`bookmarks.mjs` 复用并保持旧文件格式；删除 `library.mjs`、`marks.mjs`、`export.mjs` 等旧持久化和导出模块。
4. **界面收敛**：保留选择器、翻页、页码、缩放、目录、书签与状态提示；移除选区、批注、搜索、导出入口和 `pdf-lib`；把 `page-layer.mjs` 缩成原生 TextLayer 并清理隐藏测量画布。
5. **清理与构建**：删除旧测试脚本、旧演示文件、旧单测，更新 `package.json`／锁文件，运行构建和测试，随提交保留 `bundle.js`、`pdf.worker.mjs`、`PDFJS-LICENSE`。

当前 0.3.0 状态：8 个 Node 测试文件（`bookmarks.test.mjs`、`context.test.mjs`、`core.test.mjs`、`delivery.test.mjs`、`desktop-http.test.mjs`、`host-tool.test.mjs`、`navigation.test.mjs`、`page-layer.test.mjs`），69 项测试全部通过（本轮测试审计最终结果；共享宿主测试夹具在 `tests/host-fixture.mjs`）；保留 3 个宿主交互场景（P01–P03）和 `reading-demo.pdf`。**证据边界：这些 L3 场景的记录是测试审计前的历史记录；本轮测试审计及 `index.mjs`／`navigation.mjs`／`bookmarks.mjs` 修改后未重跑 try-together L2 或 L3，不能作为当前代码的通过证据。**

## 重建与回归

准备 Node.js 24+，在仓库根目录运行：

```sh
npm ci --ignore-scripts
npm run build
npm test
```

- `npm run build` 会重写 `bundle.js`、`pdf.worker.mjs`、`PDFJS-LICENSE`；修改客户端或 PDF.js 版本后必须重建并提交它们。
- `npm test` 当前覆盖：书签持久化、路径规范化／边界、版本校验、损坏／容量／乐观写入与沙箱策略、上下文只输出 `path`+`page`、工作区边界与 PDF 读取、HTTP 鉴权头／同源头／worker／UTF-8 分块与字节上限、桌面转发与任务投递不重放、请求取消／超时／插件销毁与会话隔离、工具任务和发言快照的捕获规则、视图白名单与同步串行／重试／过期视图、快照页／相对页裁剪／绝对页越界／过期守卫、单页 20000 字符截断与空文字错误、关闭与 `reveal`、文字层渲染与隐藏测量画布清理。
- 改行为时按影响面补充最小的单测或宿主契约测试；不要恢复旧的验收矩阵。真实模型、Desktop、完整宿主交互验收最后另行安排，不在开发文档里预称通过。

## 维护约束

- 持久化只保留书签；不得顺手增加阅读进度文件、草稿或缓存文件。
- `pages`、`navigate` 不带 `path`，只作用于当前打开的 PDF；不恢复跨书后台取页。
- `readingContext` 和工具结果保持白名单；`total`、`version`、`viewRevision` 等内部值不得出现在模型可见文本或工具返回里。
- 正文只读；不添加图片附件、区域裁剪、OCR 或视觉模型调用。
- 相对偏移由插件计算并裁剪到首／尾页；绝对 `page` 越界报错并停在原页，不泄露总页数。
- 新能力若需要新的持久化、写操作、图像处理或后台索引，先更新[产品设计与行为规范](product-design.md)并单独立项，不塞进最小闭环。
