import App from "./App";
import { mount, warmEditorWhenIdle } from "./boot";

// 主窗入口。四个窗口各是独立 bundle：这里是唯一带 Markdown 引擎与完整 UI 的入口。
warmEditorWhenIdle(() => import("./components/MarkdownSurface").then((m) => m.warmUpMarkdown()));

mount("main", <App />);
