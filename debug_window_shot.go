//go:build windows

package main

import (
	"os"
	"time"

	"github.com/egoist/mygo"

	"github.com/bbqisbbq/clipnest/internal/clip"
)

// debugShootWindows 把三个小窗各抓一帧（换壳/重构期的自检）：
//
//	CLIPNEST_SHOOT_PICKER=<png>   CLIPNEST_SHOOT_CAPTURE=<png>   CLIPNEST_SHOOT_SHOT=<png>
//
// 三个弹窗是"用到才建"的，所以这里必须走各自的 show 路径把窗口造出来，
// 抓完再藏起来。为什么不从外面截：无边框窗口抢不到前台时 CopyFromScreen 抓到的是
// 底下别的程序，而 PrintWindow 对 WebView2 常常是黑的 —— MyGo 的 CapturePage
// 才是"页面到底画了什么"。
func debugShootWindows(w *wiring, dataDir string) {
	type target struct {
		env  string
		show func() *mygo.Window
	}
	targets := []target{
		{"CLIPNEST_SHOOT_PICKER", func() *mygo.Window {
			w.showPickerAt(700, 320)
			return w.picker
		}},
		{"CLIPNEST_SHOOT_CAPTURE", func() *mygo.Window {
			w.showCaptureAt(700, 320)
			return w.capture
		}},
		{"CLIPNEST_SHOOT_SHOT", func() *mygo.Window {
			w.showShotWindow()
			return w.shot
		}},
	}
	any := false
	for _, t := range targets {
		if os.Getenv(t.env) != "" {
			any = true
		}
	}
	if !any {
		return
	}

	go func() {
		time.Sleep(3 * time.Second)
		for _, t := range targets {
			path := os.Getenv(t.env)
			if path == "" {
				continue
			}
			win := t.show()
			if win == nil {
				clip.Logf(dataDir, "debug: 小窗没建起来 %s", path)
				continue
			}
			time.Sleep(1400 * time.Millisecond)
			// 可选：抓帧前先在这个窗口里跑一段 JS 并把结果写进日志（排查布局用）
			if code := os.Getenv("CLIPNEST_EVAL_CAPTURE"); code != "" {
				if pg := win.Page(); pg != nil {
					if v, err := pg.Eval(code); err != nil {
						clip.Logf(dataDir, "debug: capture eval 失败: %v", err)
					} else {
						clip.Logf(dataDir, "debug: capture eval => %v", v)
					}
				}
			}
			png, err := win.CapturePage()
			if err != nil || len(png) == 0 {
				clip.Logf(dataDir, "debug: 小窗截图失败 %s: %v", path, err)
				win.Hide()
				continue
			}
			if err := os.WriteFile(path, png, 0o644); err != nil {
				clip.Logf(dataDir, "debug: 写 %s 失败: %v", path, err)
			} else {
				clip.Logf(dataDir, "debug: 小窗截图 %s (%d KB)", path, len(png)/1024)
			}
			win.Hide()
			time.Sleep(400 * time.Millisecond)
		}
	}()
}
