# Changelog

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
