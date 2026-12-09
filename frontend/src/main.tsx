import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import Picker from "./components/Picker";
import Capture from "./components/Capture";
import Shot from "./components/Shot";
import { ClipService } from "./lib/api";

// 自带字体（SIL OFL / Google Fonts）：
//   Inter + Noto Sans SC —— 界面正文（比例宽度，长中文段落才好读）
//   Maple Mono NF CN     —— 等宽语境（styles/fonts.css，只给代码块/编辑器）
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-sc";
// 样式按域拆成多个文件：import 顺序就是层叠顺序，必须与原 styles.css 的
// 段落顺序一致（同优先级的选择器靠后覆盖）。theme-light.css 仍是最后的补丁。
// 新栈样式层（Tailwind v4 + token 别名）。迁移期与下面的旧样式表并存：`@theme inline`
// 只给新组件用，旧样式表靠后覆盖；逐屏迁完之后旧表逐屏删掉。
import "./styles/app.css";
import "./styles/fonts.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/entries.css";
import "./styles/controls.css";
import "./styles/settings.css";
import "./styles/picker.css";
import "./styles/snippets.css";
import "./styles/timeline.css";
import "./styles/editor.css";
// Vditor 自带样式必须先于我们的补丁层：同优先级选择器靠后覆盖。
// 补丁层负责三件事：把它的 CSS 变量接到我们的 token、覆盖它写死的浅色（深色主题
// 下那是黑底黑字）、去掉它自带的边框。
import "vditor/dist/index.css";
import "./styles/vditor-theme.css";
import "./styles/detail.css";
import "./styles/todo.css";
import "./styles/filter.css";
// 标签联想弹窗：自己一套命名空间（.tag-suggest*），放在最后只为不再被别的规则碰到
import "./styles/suggest.css";
// 右键菜单（组件自带样式，见 components/ContextMenu.tsx）
import "./styles/contextmenu.css";
// 隐私模式：::highlight(clipnest-mask) 与开关按钮
import "./styles/privacy.css";
// 截图遮罩层（?mode=shot）：自己的 .shot-* 命名空间，不参与主题 token
import "./styles/shot.css";
import "./theme-light.css";
import { applyTheme, storedTheme } from "./lib/themes";
import { warmUpMarkdown } from "./components/MarkdownSurface";
import { applyToolbarSettings } from "./lib/editorToolbar";
import { watchPrivacyMode } from "./lib/privacyMode";
import { DialogProvider } from "./components/Dialog";

// The same bundle serves every Wails window: the manager (default), the hotkey
// popup (?mode=picker) and quick capture (?mode=capture).
const mode = new URLSearchParams(window.location.search).get("mode");
const isPicker = mode === "picker";
const isCapture = mode === "capture";
const isShot = mode === "shot";
// Apply the theme as early as possible so the first paint is not the wrong colour.
const boot = storedTheme();
applyTheme(boot.scheme, boot.presetID);
document.body.classList.toggle("is-picker", isPicker);
document.body.classList.toggle("is-capture", isCapture);
document.body.classList.toggle("is-shot", isShot);
// 隐私模式：每个窗口都订一次（存的是 Settings.PrivacyInput；localStorage 跨窗口不可靠）
// —— 但要在桥接就位之后调，见下面的 boot()。

// 等宿主的 bridge（window.mygo）就位再挂载。
//
// 桌面上它由 document-start 脚本注入，页面脚本一定看得到。**手机不一定**：
// 老 WebView（Android 10 出厂自带的 83）没有 DOCUMENT_START_SCRIPT 这个能力，
// 宿主只能在 onPageStarted 里用 evaluateJavascript 手动灌 —— 那一枪和我们的
// bundle 谁先到是赛跑。等不到就白屏，而且只在 console 里留一句
// "runtime not found"，外部完全看不出来。所以这里等它一小会儿（最多 4s），
// 并把结果打到 console（宿主的 console 会转发到应用日志）。
async function waitForRuntime(timeoutMs = 4000): Promise<boolean> {
  const start = Date.now();
  while (!(globalThis as { mygo?: unknown }).mygo && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const ok = !!(globalThis as { mygo?: unknown }).mygo;
  console.log(`[clipnest] host bridge ${ok ? "ready" : "missing"} after ${Date.now() - start}ms`);
  return ok;
}

// Forward frontend failures to the Go log. Without this a render error just
// leaves an empty window and there is nothing to debug from outside.
function report(source: string, detail: unknown) {
  const text = detail instanceof Error ? `${detail.message}\n${detail.stack ?? ""}` : String(detail);
  console.error(source, detail);
  // Visible to the outside (window title is readable via Win32) in case the
  // binding path itself is what's broken. 带上窗口模式，否则日志里分不清是哪个窗炸的。
  const where = mode ? `[${mode}] ` : "";
  document.title = `ClipNest ⚠ ${source}: ${text}`.slice(0, 120);
  try {
    void ClipService.LogClient(`${where}${source}: ${text}`);
  } catch {
    /* the binding itself may be what failed */
  }
}

window.addEventListener("error", (e) => report("error", e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => report("unhandledrejection", e.reason));

// 编辑器引擎预热：lute（Markdown 引擎，3.6MB）的加载与初始化只付一次钱
// （实测：首实例 250ms，后续实例 10~19ms）。热键窗本来就随应用一起创建，
// 空闲时先烧热，按下热键时就不会卡在解析上。
//
// picker 是搜索列表、shot 是框选遮罩，都不需要 Markdown 引擎，别在那儿白烧一遍。
const usesEditor = !isPicker && !isShot;
const whenIdle = (cb: () => void) => {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(cb, { timeout: 1200 });
  } else {
    window.setTimeout(cb, 300);
  }
};
if (usesEditor) whenIdle(() => void warmUpMarkdown());

// 挂载顺序：先等桥接 → 再取设置/隐私模式 → 再渲染。
// 以前这些都在模块顶层同步跑，桥接晚到一步就全崩（手机上就是白屏）。
void (async () => {
  const bridged = await waitForRuntime();
  if (bridged) {
    // 工具栏配置：capture 窗不跑 useAppData，所以在这里也取一次（异步，取不到就用默认）
    void ClipService.GetSettings()
      .then((st) => applyToolbarSettings(st.editorToolbar, st.composerToolbar))
      .catch(() => undefined);
    watchPrivacyMode();
  }
  try {
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        <DialogProvider>
          {isPicker ? <Picker /> : isCapture ? <Capture /> : isShot ? <Shot /> : <App />}
        </DialogProvider>
      </React.StrictMode>,
    );
  } catch (err) {
    report("render", err);
  }
  if (!bridged) report("bridge", "宿主桥接没注入（window.mygo 不存在）");
})();
