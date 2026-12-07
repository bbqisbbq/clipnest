//go:build android

// ClipNest 手机壳（Android）：一个窗口、一个页面。
//
// 与桌面壳（main.go）的分工：
//
//	桌面   托盘 + 三个弹窗 + 全局热键 + 剪贴板监听 + 截图遮罩
//	手机   一个窗口跑同一份 React 前端；采集靠"回到前台读一次剪贴板"与分享进来
//
// 手机上没有的东西（系统不允许或有别的解法）：后台监听剪贴板、托盘、全局热键、
// 把内容直接粘进别的 App、截别的 App 的画面。这些在壳里一律不做，
// 业务层（internal/clip）一行没改 —— 平台能力通过 Hooks 与 ClipboardBridge 注入。
package main

import (
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"

	"github.com/bbqisbbq/clipnest/internal/clip"
)

func main() {
	mygo.App.SetName("ClipNest")

	dataDir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil || dataDir == "" {
		dataDir = androidFallbackDataDir()
	}
	clip.TrimLog(dataDir, 2<<20)
	clip.Logf(dataDir, "=== ClipNest %s starting (android) ===", clip.Version)

	// 剪贴板在 Kotlin 那侧（系统的 ClipboardManager），业务层通过这层桥拿。
	clip.SetClipboardBridge(mobileClipboard{})
	clip.SetDeviceName(androidDeviceName())

	w := &mobileShell{dataDir: dataDir}
	svc, err := clip.NewClipService(dataDir, clip.Hooks{
		Emit:          emit,
		Quit:          func() { mygo.App.Quit() },
		OpenURL:       clip.OpenExternal,
		PlatformWorks: true,
		// 手机上热键/托盘都不存在，设置保存后没有副作用要做。
		OnSettings: func(clip.Settings) error { return nil },
	})
	if err != nil {
		log.Fatalf("打开数据目录失败 (%s): %v", dataDir, err)
	}
	w.svc = svc

	dist := frontend()
	mygo.SetFrontend(dist)
	mygo.Protocol.Handle("mygo", shotAwareAssets(mygo.FileServer(dist), svc))

	mygo.App.OnBeforeQuit(func(*mygo.QuitEvent) { svc.Shutdown() })
	mygo.BindAs("ClipService", clipAPI{svc})

	mygo.App.WhenReady(func() {
		w.win = mygo.NewWindow(mygo.WindowOptions{
			Title:  "ClipNest",
			Width:  420,
			Height: 820,
			URL:    "/",
		})
		// 回到前台 = "可能刚在别处复制过东西"：读一次剪贴板。
		// 这是手机上唯一可靠的采集时机（系统不给"剪贴板变了"的回调）。
		w.win.OnFocus(func() { go w.captureOnForeground() })

		// Start 会起后台循环（同步、更新检查）并做一次初始采集。
		// 剪贴板监听在手机上必然失败（系统不允许），那行错误只写日志，不影响其余。
		if err := svc.Start(); err != nil {
			clip.Logf(dataDir, "clipboard watcher unavailable on android: %v", err)
		}
	})

	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}

// mobileShell 是手机壳里跨回调共享的那点状态。
type mobileShell struct {
	svc     *clip.ClipService
	win     *mygo.Window
	dataDir string

	mu          sync.Mutex
	lastCapture time.Time
}

// captureOnForeground 回到前台读一次剪贴板。
//
// 2 秒内只认一次：切前后台、拉起软键盘、从别的 App 回来都会连着来好几下 OnFocus，
// 每次都读一遍剪贴板既没意义也会让日志变噪音。
func (w *mobileShell) captureOnForeground() {
	w.mu.Lock()
	if time.Since(w.lastCapture) < 2*time.Second {
		w.mu.Unlock()
		return
	}
	w.lastCapture = time.Now()
	w.mu.Unlock()
	w.svc.CaptureNow()
}

// mobileClipboard 把宿主的剪贴板接给业务层（见 internal/clip/clipboard_bridge.go）。
type mobileClipboard struct{}

func (mobileClipboard) ReadText() string             { return mygo.Clipboard.ReadText() }
func (mobileClipboard) ReadImage() []byte            { return mygo.Clipboard.ReadImage() }
func (mobileClipboard) WriteText(text string)        { mygo.Clipboard.WriteText(text) }
func (mobileClipboard) WriteImage(data []byte) error { return mygo.Clipboard.WriteImage(data) }

// androidFallbackDataDir 是 App.Path 拿不到时的兜底。
//
// 桌面的 defaultDataDir() 会退到 %APPDATA%，而安卓上没有这个环境变量 —— 那会得到
// 一个相对路径（"ClipNest"），在当前工作目录不可写时直接开库失败、启动即退出。
// 所以手机侧单独兜底：HOME（宿主会设）→ 临时目录。
func androidFallbackDataDir() string {
	if home := os.Getenv("HOME"); home != "" {
		return filepath.Join(home, "ClipNest")
	}
	return filepath.Join(os.TempDir(), "ClipNest")
}

// androidDeviceName 读机型给同步包起名（`<deviceId>-<机型>.zip`）。
// 包名的唯一性来自每台安装随机生成的 deviceId，机型只是给人看的标签。
func androidDeviceName() string {
	if raw, err := os.ReadFile("/system/build.prop"); err == nil {
		for _, line := range strings.Split(string(raw), "\n") {
			if k, v, ok := strings.Cut(strings.TrimSpace(line), "="); ok && k == "ro.product.model" {
				if name := strings.TrimSpace(v); name != "" {
					return name
				}
			}
		}
	}
	return "android"
}
