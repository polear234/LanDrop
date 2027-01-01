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

上传按 1 MB 分片发送，浏览器流式计算整个文件的 SHA-256，服务端收齐全部分片后用 `crypto.sha256File` 流式重新计算并比对，一致才保存；不一致会删除暂存并返回错误。单文件上限 2 GB。

## Features

- **分片上传** — `POST /api/upload/init` 建立上传会话，`POST /api/upload/chunk` 按顺序提交 base64 分片；分片大小、序号、长度都做校验；单文件上限 2 GB，分片默认 1 MB，最多 32768 片。
- **断点续传** — 上传会话与已收分片落盘到 `received/.landrop-uploads.json` 与 `received/.parts/`，服务重启后仍可继续；`GET /api/upload/status/:id` 查询已收分片数与下一个 index。UI 中断后点击“继续上传”即可续传，刷新页面后重新选择同名文件也会自动匹配会话。
- **上传会话 TTL 清理** — 未完成上传默认闲置 3600 秒后自动清理（`LANDROP_UPLOAD_TTL` 可改）；每次收到分片会刷新 `updated_at`，启动服务、健康检查和上传相关请求都会触发清理，过期会话的暂存分片与登记项会被移除。
- **分片重试** — UI 每个分片最多自动重试 3 次；若响应丢失但服务端已收到该分片，会查询状态并按最新 `next_index` 继续，不重复写入。
- **SHA-256 校验** — 浏览器端（WebCrypto，局域网 HTTP 下自动回退纯 JS 实现）流式计算哈希；服务端在最后一片到达后用 `crypto.sha256File` 分块读取暂存文件校验，通过才落盘，不再把整文件读入内存。
- **接收列表与下载** — `GET /api/files` 列出已接收文件；`GET /api/download/:name` 返回原始字节流；`POST /api/delete` 删除文件。
- **本机元数据** — 接收记录保存在 `received/.landrop-index.json`，服务重启后仍能看到已接收文件；上传会话与暂存分片落盘在 `received/.landrop-uploads.json` 与 `received/.parts/`，服务重启后也能继续。
- **确认码与二维码分享** — 启动时自动探测局域网 IPv4 并生成 6 位十六进制确认码（可用 `LANDROP_CODE` 固定、`LANDROP_HOST` 覆盖 IP）；页面展示确认码、分享地址与本地生成的二维码，同一 Wi-Fi 的设备扫码即可打开。上传、分片、状态查询、下载和删除接口都校验确认码，缺失或错误返回 `403 确认码错误或缺失`。
- **上传历史** — 服务端把完成、失败、取消和过期的上传记录保存到 `received/.landrop-history.json`，最多保留最近 200 条；`GET /api/history` 按新到旧返回名称、保存名、大小、分片、SHA-256、状态、错误与完成时间，UI 的“上传历史”卡片同步展示并随刷新/上传/取消更新。
- **并发上传队列** — 可选择同时上传 1–3 个文件（默认 2 个，选择保存在本机 `localStorage`）；队列按文件显示状态、分片进度条与失败原因，整体进度按文件大小加权汇总；单个文件失败不会中断其他文件，失败条目保留在队列中可重试或移除；多个未完成会话会一起记录到 `landrop-resume`，重新选择相同文件后自动续传。
- **流式哈希** — 小文件（≤ 2 MB）优先使用 WebCrypto，大文件按 1 MB 分块读取并用纯 JS 增量 SHA-256 计算校验值，不再把整个文件读进浏览器内存；上传按 1 MB 分片发送，服务端逐片追加到 `.parts`，最终校验用流式文件哈希。
- **安全文件名** — 原始文件名保留在元数据中；实际落盘名会去除路径分隔符并替换非 ASCII/特殊字符，避免目录穿越与 CBE Windows 窄字符问题。
- **App Craft Pro V3.0 工作台 UI** — 扫码分享卡片、确认码输入、拖拽上传、分片进度、SHA-256 状态、文件卡片、双主题、原位缩放详情、飞珠与星花完成礼；体检 100/100。
- **Android APK（arm64）** — 原生 WebView 壳内置同一份 LanDrop 引擎与 UI，打开后自动启动本机服务并进入工作台；支持系统文件选择与下载到手机下载目录；兼容通过 `ClipData` 返回选中文件的文档选择器（如三星“我的文件”）。
- **Windows / Linux 桌面快捷方式与开始菜单** — MSI 和 deb 安装后在桌面、开始菜单（Linux 为应用菜单）创建 LanDrop 入口；启动器自动启动服务并打开 UI，不显示命令行或终端窗口。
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

本机打开 <http://localhost:8792>，页面上的分享卡片会显示确认码、局域网地址与二维码。同一 Wi-Fi 下的设备扫描二维码，或打开 `http://<这台电脑的局域网 IP>:8792`（例如 `http://192.168.1.20:8792`）并输入确认码。启动日志也会打印局域网地址与确认码。若 Windows 防火墙弹窗，请允许专用网络访问。

### 桌面与开始菜单启动

- **Windows**：运行 `landrop-launcher.exe`（MSI 安装后桌面/开始菜单快捷方式指向它）。它以 GUI 子系统启动，不显示 cmd 窗口；若本机服务尚未运行，会隐藏启动 `landrop.exe`，等待健康检查后打开默认浏览器进入 UI。快捷方式启动时接收目录默认在 `%LOCALAPPDATA%\LanDrop\received`，日志在 `%LOCALAPPDATA%\LanDrop\landrop.log`（不可写时回退到 `%TEMP%\LanDrop`）。
- **Linux**：运行 `/usr/local/bin/landrop-launch`（deb 安装后的应用菜单与桌面快捷方式指向它）。它以 `Terminal=false` 后台启动服务，等待健康检查后调用 `xdg-open`/`gio open` 打开浏览器。日志在 `${XDG_STATE_HOME:-$HOME/.local/state}/landrop/landrop.log`。

### Android APK

APK 只支持 arm64（`arm64-v8a`）。打开应用后会自动把内置 UI 提取到应用私有目录、启动本机服务并加载 `http://127.0.0.1:8792/`；接收文件保存在应用私有目录，下载按钮会把文件存到系统下载目录。构建需要 Android SDK（build-tools 34.0.0、platform android-34）、JDK 17 和能交叉编译 Android 的 Chronospp `chpp`：

```bash
export ANDROID_HOME=/path/to/android-sdk
export JAVA_HOME=/path/to/jdk-17
export CHPP=/path/to/chpp
sh android/build.sh
# 产物：dist/landrop-<version>-android-arm64.apk
```

APK 的原生引擎由 `chpp aot landrop.chpp --target android arm64` 生成，打包为 `lib/arm64-v8a/liblandrop.so`；安装时需要允许未知来源。

环境变量：

| 变量 | 默认值 | 作用 |
|---|---|---|
| `LANDROP_PORT` | `8792` | 本地 HTTP 服务端口 |
| `LANDROP_UI` | `ui` | 静态 UI 目录 |
| `LANDROP_DIR` | `received` | 接收文件目录与索引位置 |
| `LANDROP_NAME` | `LanDrop` | 页面显示的本机名称 |
| `LANDROP_UPLOAD_TTL` | `3600` | 未完成上传会话的闲置超时秒数（最小 1；非法或小于 1 回退默认值） |
| `LANDROP_CODE` | 随机 6 位十六进制 | 固定确认码（会转为大写）；不设置时每次启动随机生成 |
| `LANDROP_HOST` | 自动探测 | 覆盖局域网 IPv4（例如 `192.168.1.20`）；多网卡或虚拟网卡选错时使用 |

### 安装包（Releases）

- Windows：`landrop-<版本>-windows-amd64.msi`（安装到 `Program Files\LanDrop`，自动把安装目录加入系统 PATH）、portable `.zip` 与独立 `landrop.exe`。
- Linux：`landrop_<版本>_amd64.deb` / `_arm64.deb`（wrapper 安装到 `/usr/local/bin/landrop`，二进制在 `/usr/local/lib/landrop`，UI 在 `/usr/share/landrop/ui`）与 linux `.tar.gz`；`landrop` 命令直接在 PATH 中。
- Windows MSI 安装后会在桌面和开始菜单创建 `LanDrop` 快捷方式；Linux deb 安装后会提供 `/usr/share/applications/landrop.desktop`（应用菜单）并为安装用户创建桌面快捷方式（`SUDO_USER` 对应用户的桌面目录，找不到时使用 `~/Desktop` 或 `~/桌面`）。便携包也包含 `landrop-launcher.exe` / `landrop-launch`。
- Android：`landrop-<版本>-android-arm64.apk`（arm64，内置引擎与 UI）。
- 发布由 GitHub Actions 在 tag 推送时构建，并在 Windows/Linux 上分别跑 CBE 与解释器 smoke。

## API

| 方法 | 路径 | 请求体 | 说明 |
|---|---|---|---|
| GET | `/api/health` | — | 健康检查、版本、接收目录、文件数与总字节数、`upload_ttl_seconds`、`expired_uploads`、`share_code`、`lan_ip`、`share_url`、`code_required`、`history_count`、`max_file_size`、`max_chunk_size`、`max_chunks` |
| GET | `/api/files` | — | 已接收文件列表（新到旧） |
| GET | `/api/history` | — | 上传历史（新到旧）：状态 `completed`/`failed`/`aborted`/`expired`、错误信息、大小、分片与完成时间 |
| POST | `/api/upload/init` | `{"name":"a.bin","size":1234,"sha256":"<64 hex>","chunk_size":1048576,"code":"<确认码>"}` | 建立上传会话；返回 `id`、`stored_name`、`total_chunks`、`ttl_seconds` |
| POST | `/api/upload/chunk` | `{"id":"...","index":0,"data":"<base64>","code":"<确认码>"}` | 提交一个分片；必须按顺序；最后一片返回 `verified` 与 `file` |
| POST | `/api/upload/abort` | `{"id":"...","code":"<确认码>"}` | 放弃上传并删除暂存 |
| GET | `/api/upload/status/:id?code=<确认码>` | — | 查询未完成上传：`next_index`、`received_bytes`、`total_chunks`、文件名、大小与哈希 |
| GET | `/api/download/:name?code=<确认码>` | — | 下载已接收文件（`name` 为 `stored_name`） |
| POST | `/api/delete` | `{"file":"stored_name","code":"<确认码>"}` | 删除已接收文件 |

约束：单文件上限 2 GB（2147483648 字节），分片 1 B–1 MB，最多 32768 片；零字节文件也可上传（1 个空分片）。`sha256` 为 64 位十六进制。上传、分片、中止、状态、下载、删除均需确认码（POST 放请求体 `code`，GET 放查询参数 `code`；`/api/health` 与 `/api/files` 不需要）。接收文件名会做 ASCII 清洗（保留字母、数字、`. _ -`），重复时自动追加 `-2`、`-3`。

## Tests

```bash
# CBE 原生可执行文件（默认）
node tests/smoke.mjs

# 解释器路径
LANDROP_MODE=interpreter node tests/smoke.mjs
```

smoke 测试会启动临时服务并覆盖：健康检查（含 `share_code`/`lan_ip`/`share_url` 与上传限制字段）、UI 静态页与二维码脚本、确认码缺失/错误拒绝、初始化参数校验、含 NUL/0xFF 的二进制多分片上传、SHA-256 校验、下载逐字节比对、分片乱序/长度错误/中止、零字节文件、哈希不匹配拒绝、重复文件名、列表顺序、删除、服务重启持久化、上传会话重启后续传、状态查询、404 与畸形 JSON，2 GB 上限与 1 MB 分片边界（含 1 MB + 37 字节实际分片上传），上传历史（完成/取消/失败/过期、重启持久化），以及上传会话 TTL 清理（分片续期、过期删除暂存、重启清理）。
UI 并发队列另用无头 Edge 探针实测：选择 3 个 8 MB 文件、默认并发 2 时观察到 2 个条目同时上传、逐文件进度条与整体进度文案正常，最终 3 个文件全部接收并写入历史。
流式哈希另用无头 Edge 探针实测：0 到 8 MB 共 15 个边界尺寸的增量哈希与 Node `crypto` 完全一致；16 MB 文件上传时浏览器只发起 16 次 1 MB 的 `arrayBuffer` 读取（最大 1 MB，无整文件读取），服务端校验通过并落盘。
2 GB 上限另用独立 CBE 探针实测：生成 2147483648 字节文件，按 2048 × 1 MB 分片上传并最终校验，返回 `verified: true`，服务端暂存文件改名后磁盘 SHA-256 与客户端一致（本机约 197 秒）。

UI 体检：

```bash
node "$HOME/.dsh/skills/app-craft-pro/scripts/audit.mjs" ui/index.html
```

当前结果：**100 / 100，0 FAIL，0 WARN**。UI 内的纯 JS SHA-256 回退实现也用 Node 与 `crypto.createHash` 做过空串、`abc`、长文本、中文等样本对照。

## Known boundaries

- 上传会话会落盘，服务重启后保留未完成上传；闲置超过 `LANDROP_UPLOAD_TTL`（默认 3600 秒）会被自动清理。TTL 按最后一次分片写入时间计算，`status` 查询和健康检查不会延长会话。
- 分片必须按顺序提交；暂不支持乱序补片或跨设备共享同一会话。服务端按请求顺序处理上传，浏览器端可以同时排队上传多个文件。
- 已接收文件和元数据落盘，重启后保留。
- 上传历史保存在 `.landrop-history.json`，最多保留最近 200 条；删除已接收文件不会删除历史记录。
- 并发上传只发生在浏览器到本服务的多个上传会话之间，服务端按请求顺序处理；并发数修改只影响下一次开始上传。
- 单文件上限 2 GB（`MAX_FILE_SIZE`），分片 1 B–1 MB，最多 32768 片；服务端串行处理请求。
- 服务端最终校验通过 `crypto.sha256File` 流式读取暂存文件；浏览器上传与下载仍按单连接串行处理。下载响应目前仍会整文件读入服务端内存（2 GB 下载需视可用内存而定），后续可改为流式响应。
- 构建与运行需要包含 `crypto.sha256File` 的 Chronospp（解释器/AOT/CBE 三端均已实现）；旧版 chpp 无法校验大文件，请使用本工作区的 chronos 构建。
- 确认码用于避免连错接收端，**不是身份认证**：`/api/health` 会向同一局域网返回确认码，且无 TLS，设计用于可信局域网；不要把端口暴露到公网。
- 局域网 IP 自动探测在 Windows 上读取 `ipconfig` 的 IPv4 行，在 Linux/macOS 上使用 `hostname -I`（macOS 另试 `ipconfig getifaddr en0`）；多网卡或虚拟网卡可能选到非期望地址，可用 `LANDROP_HOST` 覆盖。
- 实际落盘文件名清洗为 ASCII，原始文件名保存在列表元数据中；下载的 `Content-Disposition` 使用落盘名。
- 浏览器在 `http://` 局域网地址下通常没有 `crypto.subtle`，因此 UI 自带纯 JS SHA-256 回退；本机 `http://localhost` 可直接使用 WebCrypto。
- Android APK 仅提供 arm64；服务随 Activity 生命周期运行（退出应用会停止服务），未实现前台服务/开机自启。接收文件在应用私有目录，卸载应用会一并删除。当前开发机没有 Android 设备/模拟器，APK 已完成签名与结构校验，真机 WebView 文件选择、下载和 Wi-Fi IP 探测流程仍需设备验证。
- Android 0.8.1 修复了部分文件管理器（如三星“我的文件”）把选中文件放在 `ClipData` 时页面收不到选择结果的问题；如仍遇到无法选择或上传，请用 `adb logcat -s LanDrop` 查看文件选择结果与 JS 控制台日志。
- Windows 启动器默认把接收目录放在 `%LOCALAPPDATA%\LanDrop\received`；如果手动运行 `landrop.exe`，仍按 `LANDROP_DIR` 或当前目录的 `received/` 存放。

## License

[MIT](LICENSE) — 你可以使用、修改和分发这个项目，保留版权与许可声明即可。

UI 内嵌的二维码生成器来自 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)（MIT，Copyright © 2009 Kazuhiko Arase），位于 `ui/qrcode.js`。

---

<p align="center">
  Built by <a href="https://github.com/polear234">@polear234</a>
</p>
