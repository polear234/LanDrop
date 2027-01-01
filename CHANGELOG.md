# Changelog

## 0.9.0

- **单文件上限提升到 2 GB**：`MAX_FILE_SIZE = 2147483648`；默认分片改为 1 MB（`MAX_CHUNK_SIZE = 1048576`），最多 32768 片；`/api/health` 新增 `max_chunks`，前端提示与 `fmtBytes` 增加 GB 显示。
- **服务端流式 SHA-256**：Chronospp 三端新增 `crypto.sha256File(path)`，LanDrop 最终校验改为流式读取暂存文件，不再把整个 2 GB 文件读入内存；上传请求体上限在解释器/AOT/CBE server 模块中提升到 4 MB，容纳 1 MB 分片的 base64 JSON。
- **UI 与校验**：分片大小文案、上限错误提示、帮助文案改为 2 GB / 1 MB；大小显示支持 GB。
- **测试**：smoke 新增 2 GB 初始化与 2 GB + 1 拒绝、1 MB 分片边界与 32768 片上限、实际 1 MB + 37 字节分片上传（服务端流式哈希）、UI 2 GB 标记断言；CBE 与解释器两种模式通过；UI 体检 100/100。
- **实测**：独立 CBE 探针实际上传 2 GB 文件（2048 × 1 MB 分片），`verified: true`，落盘文件 SHA-256 与客户端一致（本机约 197 秒）。
- **已知边界**：下载响应仍整文件读入服务端内存；上传/下载均按单连接串行处理；2 GB 上限下的实际大文件传输需要足够磁盘空间与时间。
- 版本号提升到 0.9.0；README、ROADMAP 与根文档同步。

## 0.8.1

- **修复 Android 选择文件后没有反应 / 无法上传**：`onActivityResult` 先读取 `Intent.getClipData()` 中的 URI，再回退 `Intent.getData()` 与 `FileChooserParams.parseResult()`，兼容三星“我的文件”等把单选/多选结果放在 `clipData` 的文档选择器；此前直接使用 `parseResult` 会得到 `null`，页面收不到 `change` 事件。
- 增加文件选择结果与 WebView JS 控制台的 Logcat 日志（TAG `LanDrop`），便于后续排查；保留 `ACTION_OPEN_DOCUMENT`、多选与取消处理。
- 版本号提升到 `0.8.1`；README / ROADMAP 同步。

## 0.8.0

- **Android APK（arm64）**：新增 `android/` 原生 WebView 壳与 Gradle-less 构建脚本；用 Chronospp AOT 把同一份 `landrop.chpp` 交叉编译为 `lib/arm64-v8a/liblandrop.so`，Activity 把 UI 资源提取到应用私有目录，启动本机服务（自动探测 Wi-Fi IPv4、随机确认码）并在 `/api/health` 通过后加载 LanDrop UI；支持 WebView 文件选择（`ACTION_OPEN_DOCUMENT`）、下载到系统下载目录、返回键处理与退出清理。
- **Windows 桌面与开始菜单快捷方式**：新增 GUI 子系统启动器 `landrop-launcher.exe`（`-H=windowsgui`，不显示命令行窗口）；快捷方式启动同目录 `landrop.exe`（隐藏窗口），等待健康检查后打开默认浏览器进入 UI；MSI 在桌面和开始菜单创建 LanDrop 快捷方式，便携 ZIP 也包含启动器；同时修复 MSI 漏装 `ui/qrcode.js`。
- **Linux 桌面与开始菜单快捷方式**：deb 安装 `/usr/share/applications/landrop.desktop`（`Terminal=false`）、`/usr/local/bin/landrop-launch`（后台启动服务并 `xdg-open`，不弹终端），`postinst` 为安装用户在桌面创建 `LanDrop.desktop` 并写入 `/etc/skel/Desktop`；tar.gz 也带启动脚本。
- 发布流水线新增 `android` job（JDK 17 + Android SDK build-tools 34.0.0 / platform 34；验证 APK 包名、arm64 原生库、签名和 zipalign）并把 APK 纳入 Release 资产；Windows/Linux 安装包同步包含启动器与快捷方式。
- 版本号提升到 `0.8.0`；README、ROADMAP 同步。

## 0.7.0

- 新增浏览器端流式 SHA-256：小文件（≤ 2 MB）走 WebCrypto，大文件按 1 MB 分块读取并用增量 `createSha256()` 计算，不再调用 `file.arrayBuffer()` 读取整个文件；无 WebCrypto（局域网 http）时所有文件都走流式增量哈希。
- `sha256Bytes` 改为复用增量实现；`uploadOne` 改用 `sha256File(file)`。
- 服务端仍按 256 KB 分片追加到 `.parts`，校验完成后整文件读取一次做 SHA-256 并重命名；单文件上限保持 64 MB。
- smoke 新增流式哈希 UI 标记断言；CBE 与解释器两种模式通过，UI 体检 100/100。
- 无头 Edge 探针：0 到 8 MB 共 15 个边界尺寸（含 55/56/63/64/65 字节、1 MB±1、2 MB±1、8 MB）的 `sha256File` 与增量手动分块哈希均与 Node `crypto` 一致；16 MB 文件上传只出现 16 次 1 MB `arrayBuffer` 读取（最大 1 MB），无整文件读取，服务端校验通过。
- 版本号提升到 `0.7.0`；README、ROADMAP 同步。

## 0.6.0

- 新增并发上传队列：可选择同时上传 1–3 个文件（默认 2 个，保存在 `localStorage` 的 `landrop-concurrency`）；每个队列项显示排队中、计算 SHA-256、准备上传、上传中百分比与分片数、已完成或失败原因，并带独立进度条。
- 整体进度改为按文件大小加权汇总，文案显示并发数、进行中数量与总进度；上传开始后禁用并发数选择与队列移除，结束后恢复。
- 单个文件失败不再中断其他文件；失败条目保留在队列中，可点击“继续上传”重试或移除（移除时调用 `/api/upload/abort` 并清理对应续传会话）。
- 多会话续传：`landrop-resume` 改为保存会话数组，同时兼容旧版单对象格式；重新选择相同文件时跳过当前正在上传的会话，避免两个队列项共用同一上传会话。
- smoke 新增并发控件/逐文件进度 UI 标记断言；CBE 与解释器两种模式通过，UI 体检 100/100。
- 另用无头 Edge 实测 3 个 8 MB 文件：默认并发 2 时观察到 2 个条目同时上传、逐文件进度条和整体进度正常，3 个文件全部接收并写入历史；并发选择从 2 切到 3 后 `localStorage` 正确保存。
- 版本号提升到 `0.6.0`；README、ROADMAP 同步。

## 0.5.0

- 新增上传历史：`STATE.history` 持久化到 `received/.landrop-history.json`，记录完成、SHA-256 校验失败、取消和 TTL 过期四类结果，包含原始名、保存名、大小、分片数、分片大小、SHA-256、状态、错误与完成时间；最多保留最近 200 条。
- 新增 `GET /api/history`（新到旧返回）；`/api/health` 新增 `history_count`。
- 上传完成、`/api/upload/abort`、校验失败和过期清理都会写入历史；服务重启自动加载历史，启动时清理过期会话也会记录。
- UI 新增“上传历史”卡片，显示状态徽标、文件信息、错误原因或 SHA-256 摘要；上传完成、失败、取消队列项、刷新列表、健康检查时自动刷新。
- smoke 测试新增历史初始为空、完成/取消/失败/过期记录、重启持久化与 TTL 场景历史断言；CBE 与解释器两种模式通过，UI 体检 100/100。
- 版本号提升到 `0.5.0`；README、ROADMAP 同步。

## 0.4.0

- 新增确认码与二维码分享：启动时生成 6 位十六进制确认码（`LANDROP_CODE` 可固定，非法空值回退随机），自动探测局域网 IPv4（`LANDROP_HOST` 可覆盖），`/api/health` 新增 `share_code`、`lan_ip`、`share_url`、`code_required` 字段。
- 上传、分片、中止、状态查询、下载和删除接口统一校验确认码：POST 从请求体 `code` 读取，GET 从查询参数 `code` 读取，缺失或错误返回 `403 确认码错误或缺失`；`/api/health` 与 `/api/files` 保持开放。
- UI 新增分享卡片：展示确认码、局域网分享地址与本地生成的二维码，支持复制确认码/地址；可手动输入确认码，页面会提示与接收端不一致的情况；所有 API 请求自动携带当前确认码，下载链接与详情里的复制链接同步带 `?code=`。
- UI 内嵌 `ui/qrcode.js`（qrcode-generator，MIT），二维码离线生成，不依赖外部网络。
- 局域网 IP 探测：Windows 解析 `ipconfig` 的 IPv4 行，Linux/macOS 使用 `hostname -I` / `ipconfig getifaddr en0`；优先私有地址（192.168/10/172.16-31），跳过回环与链路本地地址，失败回退 `127.0.0.1`。
- smoke 测试新增确认码健康字段、二维码脚本、缺失/错误确认码拒绝、上传/分片/删除/下载/状态保护；CBE 与解释器两种模式通过，UI 体检 100/100。
- 版本号提升到 `0.4.0`；README、ROADMAP 同步，补充二维码生成器 MIT 许可说明。

## 0.3.0

- 发布流水线：新增 GitHub Actions Release 工作流，tag 推送时构建 Windows amd64 可执行文件与 MSI（自动写 PATH）、Linux amd64/arm64 二进制、deb（wrapper 安装到 `/usr/local/bin/landrop`，UI 在 `/usr/share/landrop/ui`）与 tar.gz；Windows/Linux 均运行 CBE 与解释器 smoke。
- 新增未完成上传会话 TTL 清理：`LANDROP_UPLOAD_TTL` 配置闲置超时秒数，默认 3600；最小 1，非法或小于 1 回退默认值。
- 会话记录 `updated_at`，每次成功写入分片时刷新；启动时、`/api/health` 及上传相关请求都会清理过期会话，删除 `.parts` 暂存文件并从 `.landrop-uploads.json` 移除登记。
- 健康检查新增 `upload_ttl_seconds` 与累计 `expired_uploads`；`/api/upload/init` 返回 `ttl_seconds`。
- smoke 测试新增独立 TTL 服务场景：分片续期、闲置过期清理暂存/登记、过期后状态查询 404、服务重启后启动清理；CBE 与解释器两种模式通过，UI 体检保持 100/100。
- 版本号提升到 `0.3.0`；README、ROADMAP 同步。

## 0.2.0

- 上传会话持久化：会话元数据写入 `received/.landrop-uploads.json`，已收分片保留在 `received/.parts/`；服务重启后未完成上传仍可继续。
- 新增 `GET /api/upload/status/:id` 查询未完成上传的 `next_index`、`received_bytes`、总分片数、文件名、大小与 SHA-256；完成后会话返回 404。
- 健康检查新增 `active_uploads` 计数（只统计未完成会话）。
- UI 支持断点续传：上传失败保留队列与会话，按钮变为“继续上传”；刷新页面后重新选择同名同大小同哈希文件会自动匹配并续传。
- UI 分片自动重试（最多 3 次）；响应丢失但服务端已收片时通过状态查询跳过已收 index。
- 队列项可移除；移除时同时中止对应的未完成上传。
- smoke 测试新增：上传状态查询、服务重启后会话恢复、从已收分片继续上传、完成状态失效、活动上传计数；CBE 与解释器双模式通过，UI 体检保持 100/100。

## 0.1.0

- 首个里程碑：同一局域网浏览器互传文件。
- 新增 `GET /api/health`、`GET /api/files`、`POST /api/upload/init`、`POST /api/upload/chunk`、`POST /api/upload/abort`、`GET /api/download/:name`、`POST /api/delete`。
- 分片上传：按顺序提交 base64 分片，校验序号、分片长度（按 base64 编码长度校验原始字节数）、文件大小上限与分片数量；最后一片收齐后合并。
- SHA-256 校验：客户端计算并提交哈希，服务端在合并时重新计算；不一致删除暂存并返回 `SHA-256 校验失败`，不落盘。
- 接收文件与元数据落盘到 `received/` 与 `received/.landrop-index.json`；原始文件名保留，落盘名 ASCII 清洗并处理重名。
- 新增 App Craft Pro V3.0 工作台 UI：拖拽/选择文件、分片进度、SHA-256 状态、接收列表、下载/详情/删除、双主题、原位缩放详情、飞珠与完成礼；体检 100/100。
- 纯 JS SHA-256 回退（局域网 HTTP 下 `crypto.subtle` 不可用），与 Node `crypto` 对照通过。
- 新增 `tests/smoke.mjs`：CBE 与解释器两种模式均通过，覆盖二进制分片、校验、下载、错误路径、零字节文件、重名与删除。
