import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// 构建目标：**只服务桌面 WebView2**（实测运行时装的是 158）。
//
// 手机端已于 2026-12-09 下线，原先为 MI 8（Android 10 / WebView 83）压到 chrome83
// 的那套降级整段删掉了 —— 那是 Tailwind v4 唯一的硬门禁（要 Chromium 111+），
// 也是 color-mix / inset / :focus-visible 必须构建期降级的原因。现在两件事都不需要：
//
//   · JS/CSS 目标 chrome130 —— 新语法直接用，产物更小；
//   · Tailwind v4 由 @tailwindcss/vite 接管样式管线（它内部就是 lightningcss）。
//
// 真要再降级（比如将来兼容某个老环境），只改这里的 target 一处。
export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WAILS_VITE_PORT) || 9245,
    strictPort: true,
  },
  plugins: [react(), tailwindcss()],
  build: {
    target: "chrome130",
    cssTarget: "chrome130",
    // 四个窗口各一个入口：picker/capture/shot 是独立小窗，走主 SPA 会白吃
    // 40–60ms 冷启动（验牌实测）。多入口之后各自只装自己用得到的那部分。
    rollupOptions: {
      input: {
        main: "index.html",
        picker: "picker.html",
        capture: "capture.html",
        shot: "shot.html",
      },
    },
  },
});
