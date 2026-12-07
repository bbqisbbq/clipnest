import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import browserslist from "browserslist";
import { browserslistToTargets } from "lightningcss";

// 构建目标：**桌面是 WebView2（万年最新），手机是系统 WebView**。
// 这台安卓机（MI 8 / Android 10 / MIUI）的 WebView 是 83 —— 出厂预装、没有 GMS 更新通道。
// 两件事必须按它来，否则手机上的表现是"白屏"或"颜色全丢"：
//
//   1. JS：Vite 默认目标（baseline-widely-available，约 Chrome 107）会吐出 `??=`、
//      类字段之类的新语法，WebView 83 直接 `SyntaxError: Unexpected token '='`，页面一片黑。
//      → build.target 压到 chrome83，由 esbuild 降级。
//   2. CSS：设计系统里用了 `color-mix()`（Chrome 111）、`inset:`（87）、
//      `:focus-visible`（86）、`aspect-ratio`（88）。WebView 83 上这些声明会被整条丢弃
//      （不是"效果差一点"，是背景色没了）。
//      → 用 lightningcss 在构建期把它们降级成静态值（color-mix 直接算出颜色）。
//
// 副作用：桌面也会拿到降级后的 CSS。取舍是有意的 —— 一份产物两个平台都能看，
// 比"桌面用新语法、手机另发一份"简单；真要恢复，改 BROWSERS 一处即可。
const BROWSERS = ["chrome >= 83"];

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WAILS_VITE_PORT) || 9245,
    strictPort: true,
  },
  plugins: [react()],
  build: {
    target: "chrome83",
    cssTarget: "chrome83",
  },
  css: {
    transformer: "lightningcss",
    lightningcss: {
      targets: browserslistToTargets(browserslist(BROWSERS)),
    },
  },
});
