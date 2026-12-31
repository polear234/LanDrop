package com.landrop.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.ConsoleMessage;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.TimeUnit;

public class MainActivity extends Activity {
    private static final String TAG = "LanDrop";
    private static final int PORT = 8792;
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final String START_URL = "http://127.0.0.1:" + PORT + "/";

    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private WebView webView;
    private TextView statusView;
    private Process serverProcess;
    private ValueCallback<Uri[]> fileCallback;
    private volatile boolean destroyed;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.parseColor("#0b1220"));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0b1220"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0b1220"));
        webView.setVisibility(View.GONE);
        configureWebView();
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        statusView = new TextView(this);
        statusView.setText("正在启动 LanDrop…");
        statusView.setTextColor(Color.parseColor("#e8eefc"));
        statusView.setTextSize(16f);
        statusView.setGravity(Gravity.CENTER);
        statusView.setPadding(32, 32, 32, 32);
        root.addView(statusView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);
        new Thread(new Runnable() {
            @Override
            public void run() {
                startServer();
            }
        }, "landrop-start").start();
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " LanDropAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame() && !destroyed) {
                    showError("页面加载失败：" + error.getDescription());
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, "JS: " + consoleMessage.message() + " ("
                        + consoleMessage.sourceId() + ":" + consoleMessage.lineNumber() + ")");
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                startDownload(url, contentDisposition, mimetype);
            }
        });
    }

    private void startServer() {
        try {
            File filesDir = getFilesDir();
            File uiDir = new File(filesDir, "ui");
            copyAssetTree("ui", uiDir);
            File dataDir = new File(filesDir, "received");
            if (!dataDir.exists() && !dataDir.mkdirs()) {
                throw new IllegalStateException("无法创建接收目录");
            }

            File binary = new File(getApplicationInfo().nativeLibraryDir, "liblandrop.so");
            if (!binary.isFile()) {
                showError("找不到 LanDrop 引擎：" + binary.getAbsolutePath());
                return;
            }

            ProcessBuilder pb = new ProcessBuilder(binary.getAbsolutePath());
            pb.directory(filesDir);
            pb.redirectErrorStream(true);
            pb.redirectOutput(ProcessBuilder.Redirect.appendTo(new File(filesDir, "landrop-server.log")));
            java.util.Map<String, String> env = pb.environment();
            env.put("LANDROP_UI", uiDir.getAbsolutePath());
            env.put("LANDROP_DIR", dataDir.getAbsolutePath());
            env.put("LANDROP_PORT", String.valueOf(PORT));
            env.put("LANDROP_NAME", "LanDrop Android");
            env.put("HOME", filesDir.getAbsolutePath());
            String ip = detectLanIp();
            if (ip != null && !ip.isEmpty()) {
                env.put("LANDROP_HOST", ip);
            }
            serverProcess = pb.start();
            waitForServer();
        } catch (Exception e) {
            Log.e(TAG, "startServer failed", e);
            showError("启动 LanDrop 失败：" + e.getMessage());
        }
    }

    private void waitForServer() {
        for (int i = 0; i < 160; i++) {
            if (destroyed) {
                return;
            }
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(START_URL + "api/health").openConnection();
                conn.setConnectTimeout(300);
                conn.setReadTimeout(300);
                conn.setRequestMethod("GET");
                int code = conn.getResponseCode();
                InputStream in = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
                if (in != null) {
                    byte[] buf = new byte[256];
                    while (in.read(buf) >= 0) {
                    }
                    in.close();
                }
                if (code == 200) {
                    uiHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            if (destroyed) {
                                return;
                            }
                            webView.setVisibility(View.VISIBLE);
                            webView.loadUrl(START_URL);
                            statusView.setVisibility(View.GONE);
                        }
                    });
                    return;
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
            try {
                Thread.sleep(150);
            } catch (InterruptedException e) {
                return;
            }
        }
        showError("LanDrop 服务未能启动，请查看应用日志：\n"
                + new File(getFilesDir(), "landrop-server.log").getAbsolutePath());
    }

    private void copyAssetTree(String assetPath, File targetDir) throws Exception {
        String[] names = getAssets().list(assetPath);
        if (names == null || names.length == 0) {
            copyAssetFile(assetPath, targetDir);
            return;
        }
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new IllegalStateException("无法创建 UI 目录");
        }
        for (String name : names) {
            String child = assetPath + "/" + name;
            String[] sub = getAssets().list(child);
            if (sub != null && sub.length > 0) {
                copyAssetTree(child, new File(targetDir, name));
            } else {
                copyAssetFile(child, new File(targetDir, name));
            }
        }
    }

    private void copyAssetFile(String assetPath, File out) throws Exception {
        File parent = out.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            throw new IllegalStateException("无法创建目录：" + parent);
        }
        try (InputStream in = getAssets().open(assetPath);
             OutputStream os = new FileOutputStream(out)) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                os.write(buf, 0, n);
            }
        }
    }

    private String detectLanIp() {
        String best = "";
        int bestScore = -1;
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface ni = interfaces.nextElement();
                if (!ni.isUp() || ni.isLoopback()) {
                    continue;
                }
                String name = ni.getName() == null ? "" : ni.getName().toLowerCase();
                int nameScore = 0;
                if (name.contains("wlan") || name.contains("wifi") || name.contains("wi-fi")) {
                    nameScore = 2;
                } else if (name.startsWith("eth") || name.startsWith("en") || name.startsWith("rmnet")) {
                    nameScore = 1;
                }
                for (InetAddress address : Collections.list(ni.getInetAddresses())) {
                    if (!(address instanceof Inet4Address) || address.isLoopbackAddress()
                            || address.isLinkLocalAddress()) {
                        continue;
                    }
                    String ip = address.getHostAddress();
                    int score = nameScore * 10 + ipScore(ip);
                    if (score > bestScore) {
                        best = ip;
                        bestScore = score;
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "detectLanIp failed", e);
        }
        return best;
    }

    private static int ipScore(String ip) {
        if (ip.startsWith("192.168.")) {
            return 4;
        }
        if (ip.startsWith("10.")) {
            return 3;
        }
        if (ip.startsWith("172.")) {
            try {
                int second = Integer.parseInt(ip.split("\\.")[1]);
                if (second >= 16 && second <= 31) {
                    return 2;
                }
            } catch (Exception ignored) {
            }
        }
        return 1;
    }

    private void startDownload(String url, String contentDisposition, String mimetype) {
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setMimeType(mimetype);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
            DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            manager.enqueue(request);
            Toast.makeText(this, "开始下载：" + filename, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
                Toast.makeText(this, "下载失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        }
    }

    private void showError(String message) {
        Log.e(TAG, message);
        uiHandler.post(new Runnable() {
            @Override
            public void run() {
                if (destroyed) {
                    return;
                }
                webView.setVisibility(View.GONE);
                statusView.setVisibility(View.VISIBLE);
                statusView.setText(message);
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            ValueCallback<Uri[]> callback = fileCallback;
            fileCallback = null;
            if (callback != null) {
                Uri[] result = extractPickedUris(resultCode, data);
                Log.d(TAG, "file chooser result: "
                        + (result == null ? "cancelled/empty" : result.length + " file(s)"));
                callback.onReceiveValue(result);
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // Some document pickers (for example Samsung My Files) return the selected
    // files only in Intent.getClipData(), with Intent.getData() == null. Read
    // clipData first, then the single data URI, and finally WebView's parser.
    private static Uri[] extractPickedUris(int resultCode, Intent data) {
        if (resultCode != RESULT_OK || data == null) {
            return null;
        }
        ArrayList<Uri> picked = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) {
                    picked.add(uri);
                }
            }
        }
        if (picked.isEmpty()) {
            Uri single = data.getData();
            if (single != null) {
                picked.add(single);
            }
        }
        if (picked.isEmpty()) {
            Uri[] parsed = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            if (parsed != null) {
                for (Uri uri : parsed) {
                    if (uri != null) {
                        picked.add(uri);
                    }
                }
            }
        }
        if (picked.isEmpty()) {
            return null;
        }
        return picked.toArray(new Uri[0]);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        if (fileCallback != null) {
            fileCallback.onReceiveValue(null);
            fileCallback = null;
        }
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        if (serverProcess != null) {
            serverProcess.destroy();
            try {
                if (!serverProcess.waitFor(2, TimeUnit.SECONDS)) {
                    serverProcess.destroyForcibly();
                }
            } catch (InterruptedException ignored) {
                serverProcess.destroyForcibly();
            }
            serverProcess = null;
        }
        super.onDestroy();
    }
}
