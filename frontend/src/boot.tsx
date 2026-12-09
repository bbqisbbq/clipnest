import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-sc";
// 样式入口：Tailwind v4 + token 别名 + 旧样式表（进 legacy 层，见 app.css 顶部）
import "./styles/app.css";
import { applyTheme, storedTheme } from "./lib/themes";
import { ClipService } from "./lib/api";
import { applyToolbarSettings } from "./lib/editorToolbar";
import { watchPrivacyMode } from "./lib/privacyMode";
import { DialogProvider } from "./ui/dialog";

// 各窗口共用的启动流程。**四个入口各是独立 bundle**（验牌实测：拆入口比走主 SPA
// 快 40–60ms 冷启动），所以这里只放"每个窗都要做的事"，不放任何业务：
//   · 尽早把主题铺上（首帧不能是错的颜色）
//   · 等宿主 bridge（window.mygo）就位再挂载
//   · 未捕获错误转发到 Go 日志（否则渲染失败只剩一个空白窗口，外面查不到）

export type Mode = "main" | "picker" | "capture" | "shot";

function report(mode: Mode, source: string, detail: unknown) {
  const text = detail instanceof Error ? `${detail.message}\n${detail.stack ?? ""}` : String(detail);
  console.error(source, detail);
  // 窗口标题外部可读（Win32 能抓），绑定本身坏掉时这是唯一的线索
  const where = mode === "main" ? "" : `[${mode}] `;
  document.title = `ClipNest ⚠ ${source}: ${text}`.slice(0, 120);
  try {
    void ClipService.LogClient(`${where}${source}: ${text}`);
  } catch {
    /* 绑定本身可能就是坏的那一环 */
  }
}

// 等宿主的 bridge 就位再挂载（桌面由 document-start 脚本注入，瞬时到；留 4s 兜底）
async function waitForRuntime(timeoutMs = 4000): Promise<boolean> {
  const start = Date.now();
  while (!(globalThis as { mygo?: unknown }).mygo && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const ok = !!(globalThis as { mygo?: unknown }).mygo;
  console.log(`[clipnest] host bridge ${ok ? "ready" : "missing"} after ${Date.now() - start}ms`);
  return ok;
}

export function mount(mode: Mode, node: React.ReactNode) {
  // 主题尽早铺：首帧不能是错的颜色
  const boot = storedTheme();
  applyTheme(boot.scheme, boot.presetID);
  document.body.classList.toggle("is-picker", mode === "picker");
  document.body.classList.toggle("is-capture", mode === "capture");
  document.body.classList.toggle("is-shot", mode === "shot");

  window.addEventListener("error", (e) => report(mode, "error", e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => report(mode, "unhandledrejection", e.reason));

  void (async () => {
    const bridged = await waitForRuntime();
    if (bridged) {
      // 工具栏配置：capture 窗不跑 useAppData，所以这里也取一次（异步，取不到用默认）
      void ClipService.GetSettings()
        .then((st) => applyToolbarSettings(st.editorToolbar, st.composerToolbar))
        .catch(() => undefined);
      // 隐私模式：每个窗口都订一次（localStorage 跨窗口不可靠）
      watchPrivacyMode();
    }
    try {
      ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
        <React.StrictMode>
          <DialogProvider>{node}</DialogProvider>
        </React.StrictMode>,
      );
    } catch (err) {
      report(mode, "render", err);
    }
    if (!bridged) report(mode, "bridge", "宿主桥接没注入（window.mygo 不存在）");
  })();
}

/** 空闲时预热 Markdown 引擎（lute 3.6MB：首实例 250ms，后续 10–19ms） */
export function warmEditorWhenIdle(warm: () => Promise<unknown> | void) {
  const run = () => void warm();
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 1200 });
  } else {
    window.setTimeout(run, 300);
  }
}
