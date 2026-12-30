<h1 align="center">LanDrop</h1>

<p align="center">
  <strong>同一 Wi-Fi 下，浏览器打开就能互传文件。</strong>
</p>

<p align="center">
  LanDrop · 局域网文件互传
</p>

---

## What is LanDrop?

LanDrop 是一个运行在本机的局域网文件互传工具。服务用 Chronospp 编写，提供本地 HTTP API 和浏览器工作台；同一 Wi-Fi 下的手机、平板或另一台电脑打开本机局域网地址，就能把文件拖进浏览器，分片上传到这台电脑的接收目录。

上传按 256 KB 分片发送，浏览器先计算整个文件的 SHA-256，服务端收齐全部分片后重新计算并比对，一致才保存；不一致会删除暂存并返回错误。

## Features

- **分片上传** — `POST /api/upload/init` 建立上传会话，`POST /api/upload/chunk` 按顺序提交 base64 分片；分片大小、序号、长度都做校验。
- **断点续传** — 上传会话与已收分片落盘到 `received/.landrop-uploads.json` 与 `received/.parts/`，服务重启后仍可继续；`GET /api/upload/status/:id` 查询已收分片数与下一个 index。UI 中断后点击“继续上传”即可续传，刷新页面后重新选择同名文件也会自动匹配会话。
- **上传会话 TTL 清理** — 未完成上传默认闲置 3600 秒后自动清理（`LANDROP_UPLOAD_TTL` 可改）；每次收到分片会刷新 `updated_at`，启动服务、健康检查和上传相关请求都会触发清理，过期会话的暂存分片与登记项会被移除。
- **分片重试** — UI 每个分片最多自动重试 3 次；若响应丢失但服务端已收到该分片，会查询状态并按最新 `next_index` 继续，不重复写入。
- **SHA-256 校验** — 浏览器端（WebCrypto，局域网 HTTP 下自动回退纯 JS 实现）先算哈希；服务端在最后一片到达后校验，通过才落盘。
- **接收列表与下载** — `GET /api/files` 列出已接收文件；`GET /api/download/:name` 返回原始字节流；`POST /api/delete` 删除文件。
- **本机元数据** — 接收记录保存在 `received/.landrop-index.json`，服务重启后仍能看到已接收文件；上传会话与暂存分片落盘在 `received/.landrop-uploads.json` 与 `received/.parts/`，服务重启后也能继续。
- **安全文件名** — 原始文件名保留在元数据中；实际落盘名会去除路径分隔符并替换非 ASCII/特殊字符，避免目录穿越与 CBE Windows 窄字符问题。
- **App Craft Pro V3.0 工作台 UI** — 拖拽上传、分片进度、SHA-256 状态、文件卡片、双主题、原位缩放详情、飞珠与星花完成礼；体检 100/100。
- **CBE 与解释器双路径** — `chpp run` 与 `chpp cbe` 产物都通过同一份 smoke 测试。

## Run

在 `chronospp-apps/landrop` 目录：

```bash
# 解释器
chpp run landrop.chpp

# 原生可执行文件（Windows 内置 TinyCC，不需要 Go 工具链）
chpp cbe landrop.chpp -o landrop.exe
./landrop.exe
```

本机打开 <http://localhost:8792>。同一 Wi-Fi 下的设备打开 `http://<这台电脑的局域网 IP>:8792`（例如 `http://192.168.1.20:8792`）。若 Windows 防火墙弹窗，请允许专用网络访问。

环境变量：

| 变量 | 默认值 | 作用 |
|---|---|---|
| `LANDROP_PORT` | `8792` | 本地 HTTP 服务端口 |
| `LANDROP_UI` | `ui` | 静态 UI 目录 |
| `LANDROP_DIR` | `received` | 接收文件目录与索引位置 |
| `LANDROP_NAME` | `LanDrop` | 页面显示的本机名称 |
| `LANDROP_UPLOAD_TTL` | `3600` | 未完成上传会话的闲置超时秒数（最小 1；非法或小于 1 回退默认值） |

### 安装包（Releases）

- Windows：`landrop-<版本>-windows-amd64.msi`（安装到 `Program Files\LanDrop`，自动把安装目录加入系统 PATH）、portable `.zip` 与独立 `landrop.exe`。
- Linux：`landrop_<版本>_amd64.deb` / `_arm64.deb`（wrapper 安装到 `/usr/local/bin/landrop`，二进制在 `/usr/local/lib/landrop`，UI 在 `/usr/share/landrop/ui`）与 linux `.tar.gz`；`landrop` 命令直接在 PATH 中。
- 发布由 GitHub Actions 在 tag 推送时构建，并在 Windows/Linux 上分别跑 CBE 与解释器 smoke。

## API

| 方法 | 路径 | 请求体 | 说明 |
|---|---|---|---|
| GET | `/api/health` | — | 健康检查、版本、接收目录、文件数与总字节数、`upload_ttl_seconds`、`expired_uploads` |
| GET | `/api/files` | — | 已接收文件列表（新到旧） |
| POST | `/api/upload/init` | `{"name":"a.bin","size":1234,"sha256":"<64 hex>","chunk_size":262144}` | 建立上传会话；返回 `id`、`stored_name`、`total_chunks`、`ttl_seconds` |
| POST | `/api/upload/chunk` | `{"id":"...","index":0,"data":"<base64>"}` | 提交一个分片；必须按顺序；最后一片返回 `verified` 与 `file` |
| POST | `/api/upload/abort` | `{"id":"..."}` | 放弃上传并删除暂存 |
| GET | `/api/upload/status/:id` | — | 查询未完成上传：`next_index`、`received_bytes`、`total_chunks`、文件名、大小与哈希 |
| GET | `/api/download/:name` | — | 下载已接收文件（`name` 为 `stored_name`） |
| POST | `/api/delete` | `{"file":"stored_name"}` | 删除已接收文件 |

约束：单文件上限 64 MB，分片 1 B–256 KB，最多 8192 片；零字节文件也可上传（1 个空分片）。`sha256` 为 64 位十六进制。接收文件名会做 ASCII 清洗（保留字母、数字、`. _ -`），重复时自动追加 `-2`、`-3`。

## Tests

```bash
# CBE 原生可执行文件（默认）
node tests/smoke.mjs

# 解释器路径
LANDROP_MODE=interpreter node tests/smoke.mjs
```

smoke 测试会启动临时服务并覆盖：健康检查、UI 静态页、初始化参数校验、含 NUL/0xFF 的二进制多分片上传、SHA-256 校验、下载逐字节比对、分片乱序/长度错误/中止、零字节文件、哈希不匹配拒绝、重复文件名、列表顺序、删除、服务重启持久化、上传会话重启后续传、状态查询、404 与畸形 JSON，以及上传会话 TTL 清理（分片续期、过期删除暂存、重启清理）。

UI 体检：

```bash
node "$HOME/.dsh/skills/app-craft-pro/scripts/audit.mjs" ui/index.html
```

当前结果：**100 / 100，0 FAIL，0 WARN**。UI 内的纯 JS SHA-256 回退实现也用 Node 与 `crypto.createHash` 做过空串、`abc`、长文本、中文等样本对照。

## Known boundaries

- 上传会话会落盘，服务重启后保留未完成上传；闲置超过 `LANDROP_UPLOAD_TTL`（默认 3600 秒）会被自动清理。TTL 按最后一次分片写入时间计算，`status` 查询和健康检查不会延长会话。
- 分片必须按顺序提交；暂不支持乱序补片、多文件并发上传或跨设备共享同一会话。
- 已接收文件和元数据落盘，重启后保留。
- 单文件 64 MB、分片 256 KB、最多 8192 片；服务端串行处理请求。
- 无身份认证、无 TLS，设计用于可信局域网；不要把端口暴露到公网。
- 实际落盘文件名清洗为 ASCII，原始文件名保存在列表元数据中；下载的 `Content-Disposition` 使用落盘名。
- 浏览器在 `http://` 局域网地址下通常没有 `crypto.subtle`，因此 UI 自带纯 JS SHA-256 回退；本机 `http://localhost` 可直接使用 WebCrypto。

## License

[MIT](LICENSE) — 你可以使用、修改和分发这个项目，保留版权与许可声明即可。

---

<p align="center">
  Built by <a href="https://github.com/polear234">@polear234</a>
</p>
