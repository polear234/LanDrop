#!/bin/sh
# LanDrop Linux 启动器：桌面/应用菜单快捷方式调用它。
# 不打开终端；后台启动服务（若尚未运行），等待本机健康检查通过后打开默认浏览器。
set -u

PORT="${LANDROP_PORT:-8792}"
URL="http://127.0.0.1:$PORT/"
SELF_DIR="$(cd "$(dirname "$0")" && pwd)"

if [ -x /usr/local/lib/landrop/landrop ] && [ -d /usr/share/landrop/ui ]; then
    BIN=/usr/local/lib/landrop/landrop
    UI=/usr/share/landrop/ui
else
    BIN="$SELF_DIR/landrop"
    UI="$SELF_DIR/ui"
fi
if [ -z "${LANDROP_UI:-}" ]; then
    export LANDROP_UI="$UI"
fi

health() {
    if command -v curl >/dev/null 2>&1; then
        curl -fsS --max-time 1 "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q '"version"'
    elif command -v wget >/dev/null 2>&1; then
        wget -q -T 1 -O - "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q '"version"'
    else
        return 1
    fi
}

if ! health; then
    LOG_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/landrop"
    mkdir -p "$LOG_DIR" 2>/dev/null || LOG_DIR="${TMPDIR:-/tmp}"
    if command -v setsid >/dev/null 2>&1; then
        setsid "$BIN" >"$LOG_DIR/landrop.log" 2>&1 </dev/null &
    else
        nohup "$BIN" >"$LOG_DIR/landrop.log" 2>&1 </dev/null &
    fi
    i=0
    while [ "$i" -lt 100 ]; do
        if health; then
            break
        fi
        if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
            sleep 1
            break
        fi
        sleep 0.1
        i=$((i + 1))
    done
fi

if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 &
elif command -v gio >/dev/null 2>&1; then
    gio open "$URL" >/dev/null 2>&1 &
elif command -v sensible-browser >/dev/null 2>&1; then
    sensible-browser "$URL" >/dev/null 2>&1 &
fi
exit 0
