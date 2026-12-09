// 桌面壳的公共件：前端产物（embed）、应用图标、数据目录、静态资源包装。
//
// 不加构建标签：只服务 Windows 桌面（手机壳已于 2026-12-09 移除）。
package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"

	"github.com/bbqisbbq/clipnest/internal/clip"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

// frontend 取出内嵌的前端产物（vite build 的结果）。
func frontend() fs.FS {
	dist, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		log.Fatalf("前端产物缺失: %v", err)
	}
	return dist
}

func defaultDataDir() string {
	if dir, err := os.UserConfigDir(); err == nil {
		return filepath.Join(dir, "ClipNest")
	}
	return filepath.Join(os.Getenv("APPDATA"), "ClipNest")
}

// shotAwareAssets 在静态资源前面插一条 /shot/current：截图遮罩窗用
// `<img src="/shot/current">` 拿"按下快捷键时拍到的那一帧"。
// 除截图遮罩窗以外的窗口没有待裁的帧，这条路径返回 404 —— 前端本来也不会请求它。
//
// 为什么不走绑定方法：一张 4K 截图 base64 之后有好几 MB，塞进 JSON 传一次
// 要几十毫秒，而且这段字符串会一直留在 JS 堆里；图片本来就应该由 <img> 从 HTTP 拿。
func shotAwareAssets(base http.Handler, svc *clip.ClipService) http.Handler {
	return http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/shot/current" {
			png := svc.CurrentShotPNG()
			if len(png) == 0 {
				http.NotFound(rw, r)
				return
			}
			rw.Header().Set("Content-Type", "image/png")
			rw.Header().Set("Content-Length", strconv.Itoa(len(png)))
			rw.Header().Set("Cache-Control", "no-store")
			_, _ = rw.Write(png)
			return
		}
		base.ServeHTTP(rw, r)
	})
}
