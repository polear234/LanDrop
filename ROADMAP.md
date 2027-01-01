# LanDrop 路线图

## 已完成（0.1.0）

- [x] 分片上传与顺序校验（init / chunk / abort）
- [x] 浏览器端与服务端 SHA-256 双重校验
- [x] 接收列表、二进制下载、删除与落盘元数据
- [x] 安全文件名清洗与重名处理
- [x] App Craft Pro UI（100/100）与 CBE/解释器 smoke

## 已完成（0.2.0）

- [x] 上传会话与暂存分片持久化（服务重启后可继续）
- [x] `GET /api/upload/status/:id` 状态查询
- [x] UI 断点续传、分片自动重试、队列移除/中止
- [x] smoke 覆盖重启续传与状态失效

## 已完成（0.3.0）

- [x] 未完成上传会话 TTL 清理（`LANDROP_UPLOAD_TTL`，默认 3600 秒）
- [x] 分片写入刷新 `updated_at`；启动/健康检查/上传请求触发清理
- [x] 过期会话删除暂存分片与上传登记，health 暴露 `upload_ttl_seconds` / `expired_uploads`
- [x] smoke 覆盖分片续期、过期清理与重启清理

## 已完成（0.4.0）

- [x] 确认码（`LANDROP_CODE` 可固定，默认随机 6 位十六进制）与全部上传/下载/删除/状态接口校验
- [x] 局域网 IP 自动探测（Windows `ipconfig`，Linux/macOS `hostname -I`，`LANDROP_HOST` 覆盖）
- [x] `/api/health` 返回 `share_code`、`lan_ip`、`share_url`、`code_required`
- [x] UI 分享卡片：确认码、局域网分享地址、离线二维码（内嵌 MIT qrcode-generator）、复制按钮与确认码输入
- [x] smoke 覆盖健康字段、二维码脚本、确认码缺失/错误拒绝与受保护接口；CBE/解释器双模式通过，UI 100/100

## 已完成（0.5.0）

- [x] 上传历史持久化（`.landrop-history.json`，最多 200 条）：完成/失败/取消/过期四类状态与错误信息
- [x] `GET /api/history` 与 `/api/health` 的 `history_count`
- [x] UI“上传历史”卡片与刷新联动；smoke 覆盖四类记录与重启持久化

## 已完成（0.6.0）

- [x] 并发上传队列（1–3，可配置并持久化），逐文件状态与进度条、加权总进度
- [x] 单文件失败保留条目可重试/移除，多会话续传与并发冲突规避
- [x] smoke UI 标记断言；无头 Edge 实测并发与进度

## 已完成（0.7.0）

- [x] 浏览器端流式 SHA-256（≤ 2 MB WebCrypto，大文件 1 MB 分块增量哈希），上传不再整文件读入内存
- [x] 15 个哈希边界尺寸与 16 MB 文件无头 Edge 探针；smoke UI 标记断言
- [x] 服务端流式 SHA-256 校验（`crypto.sha256File`）与 2 GB 文件上限（0.9.0 完成）

## 已完成（0.8.0）

- [x] Android arm64 APK：Chronospp AOT 引擎 + 原生 WebView 壳 + 应用私有目录服务，构建脚本与 Release 流水线
- [x] Windows MSI 创建桌面与开始菜单快捷方式，GUI 启动器自动启动服务并打开 UI（无 cmd 窗口）
- [x] Linux deb 提供应用菜单条目与桌面快捷方式，启动器后台启动服务并打开浏览器（Terminal=false）

## 下一步

- [ ] 原生窗口壳与拖拽文件入口
- [ ] Android 真机验证（WebView 文件选择、下载与后台保活）与 x86_64 APK

## 已完成（0.8.1）

- [x] 修复 Android 文件选择器仅通过 `Intent.getClipData()` 返回选中文件时页面收不到 `change` 事件的问题（兼容三星“我的文件”等）；增加选择结果与 JS 控制台日志

## 已完成（0.9.0）

- [x] 单文件上限提升到 2 GB（2147483648 字节），分片默认 1 MB、最大 1 MB、最多 32768 片
- [x] 服务端最终校验改用 `crypto.sha256File` 流式哈希，不再整文件读入内存；浏览器流式哈希与 1 MB 分片配合
- [x] Chronospp 三端（解释器/AOT/CBE）新增 `crypto.sha256File`，服务端请求体上限提升到 4 MB 以容纳 1 MB base64 分片
- [x] smoke 覆盖 2 GB 初始化/越界拒绝、1 MB + 尾部实际分片上传、1 MB 边界与 UI 标记；UI 100/100
