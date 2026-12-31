//go:build windows

// LanDrop Windows 启动器：桌面/开始菜单快捷方式指向它。
// 以 GUI 子系统编译（-H=windowsgui），不显示命令行窗口；启动同目录的 landrop.exe（隐藏窗口），
// 等待本机健康检查通过后打开默认浏览器进入 LanDrop UI。
package main

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"
)

const (
	defaultPort       = "8792"
	createNoWindow    = 0x08000000
	mbIconError       = 0x00000010
	serverLogFileName = "landrop.log"
)

func main() {
	exe, err := os.Executable()
	if err != nil {
		messageBox("LanDrop", "无法定位启动器路径："+err.Error())
		return
	}
	dir := filepath.Dir(exe)
	debugf("start exe=%s dir=%s", exe, dir)
	port := os.Getenv("LANDROP_PORT")
	if port == "" {
		port = defaultPort
	}
	url := "http://127.0.0.1:" + port + "/"
	healthURL := url + "api/health"

	if !serverUp(healthURL) {
		if err := startServer(dir, port); err != nil {
			debugf("startServer error: %v", err)
			messageBox("LanDrop", err.Error())
			return
		}
		deadline := time.Now().Add(20 * time.Second)
		for time.Now().Before(deadline) {
			if serverUp(healthURL) {
				break
			}
			time.Sleep(150 * time.Millisecond)
		}
		if !serverUp(healthURL) {
			debugf("health check timed out: %s", healthURL)
			messageBox("LanDrop", "LanDrop 服务未能启动。\n日志："+serverLogPath(dir))
			return
		}
	}
	debugf("server ready: %s", healthURL)
	if os.Getenv("LANDROP_LAUNCHER_NO_OPEN") == "" {
		openBrowser(url)
	}
}

func startServer(dir, port string) error {
	server := filepath.Join(dir, "landrop.exe")
	if st, err := os.Stat(server); err != nil || st.IsDir() {
		return fmt.Errorf("找不到 landrop.exe：%s", server)
	}
	cmd := exec.Command(server)
	cmd.Dir = dir
	env := os.Environ()
	if os.Getenv("LANDROP_UI") == "" {
		env = append(env, "LANDROP_UI="+filepath.Join(dir, "ui"))
	}
	if os.Getenv("LANDROP_DIR") == "" {
		local := os.Getenv("LOCALAPPDATA")
		if local == "" {
			local = os.Getenv("USERPROFILE")
		}
		if local == "" {
			local = os.TempDir()
		}
		env = append(env, "LANDROP_DIR="+filepath.Join(local, "LanDrop", "received"))
	}
	if os.Getenv("LANDROP_PORT") == "" {
		env = append(env, "LANDROP_PORT="+port)
	}
	cmd.Env = env
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	_, logFile := openLog("landrop.log")
	if logFile != nil {
		cmd.Stdout = logFile
		cmd.Stderr = logFile
		defer logFile.Close()
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("启动 landrop.exe 失败：%v", err)
	}
	debugf("started landrop.exe pid=%d", cmd.Process.Pid)
	// 启动器退出后子进程继续运行（不需要等待）。
	return nil
}

func debugf(format string, args ...any) {
	_, f := openLog("launcher.log")
	if f != nil {
		_, _ = fmt.Fprintf(f, "%s "+format+"\n", append([]any{time.Now().Format(time.RFC3339)}, args...)...)
		_ = f.Close()
	}
}

// openLog 依次尝试 %LOCALAPPDATA%\LanDrop 与 %TEMP%\LanDrop；都不可写时返回 nil。
func openLog(name string) (string, *os.File) {
	var dirs []string
	if local := os.Getenv("LOCALAPPDATA"); local != "" {
		dirs = append(dirs, filepath.Join(local, "LanDrop"))
	}
	if tmp := os.TempDir(); tmp != "" {
		dirs = append(dirs, filepath.Join(tmp, "LanDrop"))
	}
	for _, dir := range dirs {
		_ = os.MkdirAll(dir, 0o755)
		path := filepath.Join(dir, name)
		if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644); err == nil {
			return path, f
		}
	}
	return "", nil
}

func serverLogPath(dir string) string {
	if path, f := openLog("landrop.log"); f != nil {
		_ = f.Close()
		return path
	}
	return serverLogFileName
}

func serverUp(healthURL string) bool {
	client := &http.Client{Timeout: 500 * time.Millisecond}
	resp, err := client.Get(healthURL)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	return resp.StatusCode == http.StatusOK && bytes.Contains(body, []byte(`"version"`))
}

func openBrowser(url string) {
	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	_ = cmd.Start()
}

func messageBox(title, text string) {
	if os.Getenv("LANDROP_LAUNCHER_DEBUG") != "" {
		fmt.Fprintf(os.Stderr, "%s: %s\n", title, text)
		return
	}
	user32 := syscall.NewLazyDLL("user32.dll")
	proc := user32.NewProc("MessageBoxW")
	titlePtr, _ := syscall.UTF16PtrFromString(title)
	textPtr, _ := syscall.UTF16PtrFromString(text)
	proc.Call(0,
		uintptr(unsafe.Pointer(textPtr)),
		uintptr(unsafe.Pointer(titlePtr)),
		uintptr(mbIconError))
}
