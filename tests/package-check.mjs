// 打包结构静态检查：APK 工程、Windows GUI 启动器、Linux desktop/启动脚本与发布流水线。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
let checks = 0;
function ok(cond, message) {
  checks++;
  if (!cond) {
    console.error("FAIL:", message);
    process.exit(1);
  }
}
function includes(rel, needles) {
  const text = read(rel);
  for (const needle of needles) {
    ok(text.includes(needle), `${rel} 缺少 ${needle}`);
  }
}

const required = [
  "android/build.sh",
  "android/app/src/main/AndroidManifest.xml",
  "android/app/src/main/java/com/landrop/app/MainActivity.java",
  "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
  "packaging/windows/launcher/main.go",
  "packaging/windows/launcher/go.mod",
  "packaging/windows/app.wxs",
  "packaging/linux/landrop-launch.sh",
  "packaging/linux/landrop.desktop",
  "packaging/linux/landrop.png",
  "packaging/linux/postinst",
];
for (const rel of required) {
  ok(fs.existsSync(path.join(root, rel)), `缺少文件 ${rel}`);
  ok(fs.statSync(path.join(root, rel)).size > 0, `文件为空 ${rel}`);
}

includes("android/app/src/main/AndroidManifest.xml", [
  'package="com.landrop.app"',
  'android:extractNativeLibs="true"',
  'android:usesCleartextTraffic="true"',
  'android.permission.INTERNET',
  "com.landrop.app.MainActivity",
]);
includes("android/app/src/main/java/com/landrop/app/MainActivity.java", [
  "nativeLibraryDir",
  "liblandrop.so",
  'env.put("LANDROP_UI"',
  'env.put("LANDROP_DIR"',
  'env.put("LANDROP_PORT"',
  "api/health",
  "onShowFileChooser",
  "ACTION_OPEN_DOCUMENT",
  "getClipData",
  "extractPickedUris",
  "DownloadManager",
]);
includes("android/build.sh", [
  "--target android arm64",
  "lib/arm64-v8a/liblandrop.so",
  "uf0",
  "-f -p 4",
  "apksigner",
]);
includes("packaging/windows/launcher/main.go", [
  "HideWindow: true",
  "CreationFlags: createNoWindow",
  "url.dll,FileProtocolHandler",
  "api/health",
  "LANDROP_LAUNCHER_NO_OPEN",
]);
includes("packaging/windows/app.wxs", [
  "$(var.launcher)",
  "landrop-launcher.exe",
  "DesktopShortcut",
  "StartMenuShortcut",
  "ProgramMenuFolder",
  "ApplicationProgramsFolder",
  "qrcode.js",
]);
includes("packaging/linux/landrop.desktop", [
  "Exec=/usr/local/bin/landrop-launch",
  "Terminal=false",
  "Icon=landrop",
]);
includes("packaging/linux/landrop-launch.sh", [
  "setsid",
  "xdg-open",
  "api/health",
  "LANDROP_UI",
]);
includes("packaging/linux/postinst", [
  "SUDO_USER",
  "LanDrop.desktop",
  "/etc/skel/Desktop",
]);
includes(".github/workflows/release.yml", [
  "android:",
  "Build Windows GUI launcher",
  "landrop-launcher.exe",
  "-dlauncher=$launcher",
  "packaging/linux/landrop-launch.sh",
  "packaging/linux/postinst",
  "Setup Android SDK",
  "Verify APK",
]);
includes("README.md", ["Android APK", "landrop-launcher.exe", "Terminal=false"]);

console.log(`PASS landrop packaging checks (${checks} assertions)`);
