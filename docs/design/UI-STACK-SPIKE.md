# UI 栈验牌：shadcn 形态 + Tailwind v4 + Motion 在真壳里的实测

> 2026-12-09 · 用真 MyGo 壳（v0.10.0，和 ClipNest 同一个）承载新前端栈的样板屏
> 探针在 `scratch/ui-spike/`（`main.go` 壳 + `web/` 前端 + `run.ps1` 跑法）
> 结论先给：**观感成立、CSS 归零成立、冷建窗和内存有账要还**，三条都在下面用数字说话。

## 一、三个结论

1. **WebView2 158（Chromium 158）→ 没有特性门禁。** Tailwind v4、OKLCH、`color-mix`、
   View Transitions、`anchor` 全部可用，`vite build --target chrome130` 随便设。
   这道门禁原本是最可能一票否决的，直接过了。
2. **"最酷"是白送的，但要克制。** 下面五张截图全部来自 1,166 行 ts/tsx + **122 行 CSS**
   （现在项目里是 9,077 行 ts/tsx + 3,314 行 CSS）。`layoutId` 共享元素、弹簧弹层、
   `cmdk` 键盘高亮条、View Transitions 切筛选器——都是库自带，不用自己画。
3. **两条硬账**：快速粘贴窗冷建 **190–210ms**（现版文档记 29–36ms，**口径不同，见第三节**）；
   一棵进程树常驻 **~530MB**（现版记 120–180MB，同样是不同口径）。这两条不解决，
   别动主窗以外的热路径。

## 二、用的什么

| 层 | 选择 | 版本/体积 |
| --- | --- | --- |
| 基座 | React 19.2 + Vite 8.4（rolldown） | 主包 252.8kB / picker 2.9kB / 共享 vendor 250.3kB |
| 样式 | Tailwind v4（`@tailwindcss/vite`），零 CSS 文件，只有 122 行 token | CSS 50.9kB（gzip 8.8kB） |
| 组件形态 | shadcn 的 copy-in 写法（cva 变体 + 类名），**没有跑 CLI**——registry 可达（HTTP 200），真要抄随时可以 | — |
| 动效 | Motion 14（`layoutId` / spring / AnimatePresence） | 含在上面 |
| 命令面板 | `cmdk` 1.x（键盘上下选、分组、空态） | — |
| Toast | `sonner` 2.x | — |
| 图标 | `lucide-react` | — |
| 字体 | Inter Variable（`@fontsource-variable`），等宽回落 `Maple Mono NF CN` | 248kB woff2（8 个子集） |

设计 token 全在 `web/src/index.css` 的 `@theme` 里：`--color-void/surface/raised/overlay`、
`--color-line`、`--color-ink/-dim/-mute`、`--color-signal`（信号色，OKLCH **148**，
刻意避开 shadcn 默认 zinc+蓝）、`--radius-*`、`--ease-out-expo`。
**这就是 `themes.ts` 的替代品**，Gate 3.2 要求的"token 单一来源"天然满足。

## 三、测法与口径（先看这里，别拿数字直接对撞）

四个指标，全部在同一个壳里、同一台机器上：

| 指标 | 定义 | 谁给的 |
| --- | --- | --- |
| `Show→首帧` | 壳侧 `NewWindow+Show()` 的墙钟 → 页面自报 first-paint 的绝对时刻 | 两边合算（同一个钟） |
| `Show→可交互` | `Show()` → 收到页面 `/__spike/ready`（React 已挂载 + 两次 rAF + 字体就绪） | 壳侧 |
| `nav` | `navigationStart` → 就绪（页面自报） | 页面 |
| `dom` | `DOMContentLoaded` | 页面 |

**和现版数字为什么不能直接比**：现版文档里的 *热键 → 可见 10–25ms / 冷建窗 29–36ms*
是"窗口出现在屏幕上"，**不含**页面重建与 React 挂载；本表是"新窗口 + 页面重新加载到能打字"。
一个是"窗口亮了一下"，一个是"能用"，差一个数量级是正常的。
真正可比的那一项（隐藏后再 Show）本次没量出来：MyGo 的 `Hide()/Show()` 不会让
`document.visibilityState` 变化，rAF 也不断档，页面侧抓不到"重新上屏"的时刻。

## 四、数据

| 场景 | Show→首帧 | Show→可交互 | nav | dom |
| --- | --- | --- | --- | --- |
| 主窗（本进程第一个 WebView2 窗口，含环境初始化） | **578ms** | **851ms** | 457ms | 179ms |
| 主窗 + 命令面板 | 280 | 550 | 366 | 90 |
| 主窗 + 设置抽屉 | 351 | 385 | 277 | 56 |
| 主窗 + 共享元素展开 | 401 | 435 | 321 | 103 |
| picker #1（精简入口） | **194** | **196** | 106 | 51 |
| picker #2 | 208 | 210 | 122 | 54 |
| picker #3 | 199 | 202 | 110 | 57 |
| picker（隐藏→再显示那一档） | 189 | 190 | 103 | 49 |

**拆入口的收益（这是最有价值的一条）**：同一份 picker 页面，
- 走主 SPA（单入口，打包成一个大 chunk 515.8kB / gzip 164.5kB）：`Show→可交互` **237–263ms**，nav 170–189ms；
- 拆成独立 `picker.html`（只挂 React + 那一个组件，2.9kB 业务代码 + 250kB vendor）：**190–210ms**，nav 103–122ms。

也就是说：**"picker 慢"里有 40–60ms 是"顺手把整个 App 也解析了一遍"**，
剩下的 ~190ms 是 WebView2 起窗（~90ms）+ React 19 首次挂载 + 首帧。

内存（spike.exe 及其后代进程，`WorkingSet64` 求和，10 个进程）：

| 时刻 | 进程数 | 合计 |
| --- | --- | --- |
| 只有主窗 | 10 | 533MB |
| 建过若干弹窗窗口之后 | 10 | 531–573MB |

> 现版 ClipNest 文档里 120–180MB 是"应用进程"口径，这里是把 WebView2 的整棵树都算进来，
> **不是同一个尺子**。要给结论必须做同口径 A/B：在同一台机器、同一个脚本里量现版 vs 新栈。
> 但 533MB 这种量级对"托盘常驻的剪贴板工具"仍然是个红旗，值得单独查（怀疑
> `backdrop-filter` 层数 + 字体子集 + 多次开窗后 renderer 不回收）。

## 五、观感（截图在 `scratch/ui-spike/out/`）

| 图 | 内容 | 判断 |
| --- | --- | --- |
| `01-main.png` | 侧栏（`layoutId` 选中块）+ 时间线 + 悬停操作 + 共享元素缩略图 | 立得住。深色 OKLCH + 信号绿 + 等宽时间戳，观感和 shadcn 默认样貌拉开了距离 |
| `02-palette.png` | `cmdk` 命令面板：动作/条目两组、kbd 提示条、弹簧入场 | 键盘高亮跟手，视觉是这一屏里最"贵"的 |
| `03-settings.png` | 右侧抽屉：开关、滑块、分段控件、热键徽章、同步状态卡 | 表单密度高也不乱，421 行 CSS 的活基本被类名吃掉 |
| `04-expand.png` | 缩略图 → 大图的共享元素展开（`layoutId`） | 弹簧过渡是"最酷"的实际来源，成本几乎为零 |
| `05-picker-1.png` | 精简入口的快速粘贴窗 | 够用；但注意它**没有**入场动画（刻意：热路径不吃动效） |

白送的（不用自己实现）：对话框/抽屉/弹层动画、Toast、Tooltip、命令面板键盘语义、
分组标题、kbd 徽章、滑块/开关状态、`:focus-visible` 环、滚动条。

要自己写的（真实工作量）：自定义标题栏拖动区（`--app-region: drag`，就一个 div）、
Vditor 的容器与主题适配（它自带 CSS，删不掉）、正文里的 `memoimg:` 图片令牌、
隐私模式的 CSS Highlight API、标签联想/高亮——这些和 UI 库无关，换谁都得留。

## 六、代价与风险

1. **Vditor 的 CSS 删不掉**，口径要说成"零 *authored* CSS"，不是"零 CSS 进包"。
2. **快照测试全要重新基线**：`scripts/visual-check/check-css.ps1`、`scratch/e2e-*.ps1` 五套
   都是对着现有 CSS 断言的（类名/像素）。这是迁移里最容易被低估的部分。
3. **两套视觉语言不能并存**：Gate 3 那条"通用弹层原生化会立刻出现两套观感"的教训在这里反过来
   成立——新栈一进来，原生窗口那边（Lobe MyGo / MyGo `ui`）就得跟着换皮肤或干脆不做。
4. **React 18 → 19 是前置动作**，单独做、单独跑一遍 e2e，别和换样式混在一次提交里。
5. **依赖面变大**：+motion / cmdk / sonner / lucide / cva / clsx / tw-merge / tailwind。
   桌面应用不联网加载，体积不是问题；parse 时间是问题（见第四节：整包 457ms nav vs 精简 106ms）。

## 七、如果真上，顺序这样走

1. **先做 token 单一来源**：`themes.ts` 的配色预设/对比度自检搬到 `@theme` + 一个读同一份
   JSON 的校验脚本（Gate 3.2 顺势完成）。
2. **设置页 + 弹层（Toast/Tooltip/菜单/Dialog）**：CSS 最脏、逻辑最薄，1–2 天出可看版本。
3. **主窗时间线**：`AppShell` 化 + 保留 TanStack Virtual；最贵的一块。
4. **picker / 记一笔 / 截图遮罩**：**每个窗口独立入口**（本次已验证 40–60ms 的收益），
   热路径不加动效。
5. 全套 e2e 重新基线 + `check-platforms.ps1`。

## 八、复现

```powershell
cd E:\default\clipnest\scratch\ui-spike\web
npm install          # 首次
npx vite build       # 产物进 web/dist（会被 go:embed 进壳）
cd E:\default\clipnest
go build -o scratch\ui-spike\spike.exe .\scratch\ui-spike
pwsh -NoProfile -File scratch\ui-spike\run.ps1
# → out/: 01-main.png … 08-picker-reshow.png、result.json（逐窗时间）、mem.csv（内存采样）
```

单看观感不量数据：`cd web; npx vite dev` 然后浏览器开 `http://localhost:5173`
（`?demo=palette|settings|expand` 直接打开某一层；裸浏览器下埋点 fetch 会 404，无害）。
