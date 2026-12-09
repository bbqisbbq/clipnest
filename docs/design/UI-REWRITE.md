# UI 全量重构：施工图

> 2026-12-09 立项。目标：把 `frontend/src` 的 **9,077 行 ts/tsx + 3,314 行手写 CSS（20 个 css 文件）**
> 整体换成新栈，功能不减、契约不动、旧实现删净。
> 验牌数据与栈选型理由见 [UI-STACK-SPIKE.md](UI-STACK-SPIKE.md)；宿主契约见 [../ARCHITECTURE.md](../ARCHITECTURE.md) 五。

## 一、不可动摇的东西（违反即返工）

1. **bindings 契约**：`lib/clipservice.gen.ts`（由 `scripts/gen-mygo-clipservice.ps1` 生成）、
   `lib/eventnames.gen.ts`、`lib/runtime.ts`、`lib/models.ts` —— **一行不改**。
   新 UI 只换"谁在渲染"，不换"怎么调 Go"。
2. **宿主接线**：`main.tsx` 里 `mygo-runtime` 的等待逻辑、四个入口
   （主窗 / `?mode=picker` / `?mode=capture` / `?mode=shot`）、`lib/window.ts` 的窗口控制与
   `--app-region: drag`、`lib/privacyMode.ts` 的事件。
3. **主题引擎**：`lib/themes.ts` 是配色的**唯一真源**（预设 token + 运行时切主题 + 对比度自检 +
   自定义 CSS 净化）。Tailwind 只给它起别名（`@theme inline`），**不许在组件里写死颜色**。
4. **不许双套实现并存**：迁移期允许共存，收口时必须把旧组件与旧 CSS 删干净。

## 二、目标栈

| 层 | 选型 |
| --- | --- |
| 框架 | React 19.3 + Vite 8（target `chrome130`，手机端下线后不再为 WebView 83 降级） |
| 样式 | Tailwind v4（`@tailwindcss/vite`）+ `styles/app.css` 的 `@theme inline` token 别名 |
| 组件层 | 自建 `components/ui/*`（shadcn 的 copy-in 形态：cva 变体 + 类名，无 CSS 文件） |
| 动效 | Motion 14（`layoutId` / spring / AnimatePresence）；**热路径（picker/capture）不加动效** |
| 反馈 | `sonner`（Toast）、`cmdk`（命令面板/picker 键盘语义） |
| 图标 | `lucide-react`（替换 `components/Icons.tsx` 250 行手写 SVG，品牌 logo 除外） |
| 编辑器 | **Vditor 保留**（富文本没有等价替代），只重写它的容器与主题适配层 |

## 三、新目录结构

```
frontend/src/
  main.tsx                入口（薄，四个 mode 分发）—— 保持
  App.tsx                 主窗薄壳：装 hooks、切视图
  styles/
    app.css               Tailwind 入口 + token 别名 + 少量 utility（唯一的 css 文件）
    fonts.css             字体注册（保留）
    vditor-theme.css      Vditor 补丁层（保留，改为读 token）
  ui/                     基础件（无业务）：button/input/switch/slider/select/tooltip/
                          dialog/sheet/popover/context-menu/toast/kbd/badge/scroll-area/empty
  shell/                  外壳：title-bar / sidebar / status-bar
  views/
    entries/              时间线 + 条目卡 + 详情 + 日历 + 筛选器
    todo/                 待办视图
    settings/             8 个 section + 共享表单件
    picker/               ?mode=picker
    capture/              ?mode=capture
    shot/                 ?mode=shot
  lib/                    纯逻辑（保留：dates/format/tagSuggest/tagHighlight/privacyMask/
                          privacyMode/images/entryMenu/editorToolbar/snippetTemplate/themes）
  hooks/                  数据层（保留并小改：useEntries/useAppData/useFilters/
                          useComposerDraft/useEntryImages/useTheme/useToast/useClock）
```

`lib/` 与 `hooks/` 里除了 `useToast`（换 sonner）之外**基本原样保留**——它们不含视觉。

## 四、逐屏迁移表

| 序号 | 旧实现（行数） | 新落点 | 风险 |
| --- | --- | --- | --- |
| P1.1 | `components/TitleBar.tsx`（83） | `shell/title-bar.tsx` | 拖动区/双击最大化/窗口控制按钮要照 Win32 行为复刻 |
| P1.2 | `components/Sidebar.tsx`（239）+ `styles/layout.css`（192） | `shell/sidebar.tsx` | 筛选器 ⋯ 菜单、日历挂载点、底部状态 |
| P1.3 | `components/Dialog.tsx`（217）+ `ContextMenu.tsx`（132）+ `Tip.tsx`（41）+ `hooks/useToast.ts`（13） | `ui/dialog`、`ui/context-menu`、`ui/tooltip`、sonner | 焦点陷阱、Esc、右键定位这些语义换成库实现后要回归 |
| P1.4 | `components/Icons.tsx`（250） | `lucide-react` + 少量自定义（品牌 logo/条目类型图标） | 图标形状变化会被 e2e 截图断言捕捉 |
| P2.1 | `components/EntriesView.tsx`（345）+ `entries/EntryCard.tsx`（283）+ `styles/timeline.css`（542）+ `styles/entries.css`（85） | `views/entries/timeline.tsx`、`entry-card.tsx` | 虚拟化/贴底滚动/上滑加载；图片缩略图 128px；卡片 hover 操作 |
| P2.2 | `components/EntryDetailView.tsx`（447）+ `MarkdownSurface.tsx`（717）+ `styles/editor.css` + `detail.css` | `views/entries/detail.tsx` + `ui/vditor.tsx` | **最重的一块**：Vditor IR 模式、工具栏、`#tag` 高亮、`memoimg:` 令牌、隐私遮罩 |
| P2.3 | `components/Calendar.tsx`（130）+ `FilterDialog.tsx`（239）+ `FilterRuleEditor.tsx`（218）+ `styles/filter.css`（313） | `views/entries/calendar.tsx`、`filter-dialog.tsx`、`filter-rule-editor.tsx` | 规则树编辑是纯表单，最适合用新表单件重写 |
| P2.4 | `components/TodoView.tsx`（216）+ `styles/todo.css`（185） | `views/todo/` | 待办勾选写回 |
| P2.5 | `Composer.tsx`（104）+ `ComposerDock.tsx`（71）+ `TagSuggest.tsx`（45）+ `SnippetsFields`（116）+ `styles/suggest.css` | `views/entries/composer.tsx`、`composer-dock.tsx`、`tag-suggest.tsx` | 草稿防抖在 Go 侧，前端只保证"关窗/销毁前 flush"这条路径不变 |
| P2.6 | `Lightbox.tsx`（28）+ `PrivacyToggle.tsx`（37）+ `styles/privacy.css` | `ui/lightbox.tsx`、`shell/privacy-toggle.tsx` | 共享元素展开用 `layoutId`；隐私遮罩仍走 CSS Highlight API |
| P3.1 | `SettingsView.tsx`（184）+ 9 个 `settings/*`（~800）+ `styles/settings.css`（421） | `views/settings/*` + `ui/form.tsx` | 8 个 section 全是表单；`HotkeyInput` 要重写成可录制组件 |
| P4.1 | `components/Picker.tsx`（445）+ `styles/picker.css`（330） | `views/picker/` | **独立入口 + 极简依赖**（验牌实测：拆入口比走主 SPA 快 40–60ms）；不做入场动画 |
| P4.2 | `components/Capture.tsx`（182） | `views/capture/` | 拖拽缩放/尺寸记忆/DWM 亚克力联动（`backdrop_windows.go`） |
| P4.3 | `components/Shot.tsx`（173）+ `styles/shot.css`（108） | `views/shot/` | canvas 裁剪几何 1:1；Esc 行为；这张窗不参与主题 |

## 五、阶段与验收

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| **P0 地基** ✅ | 依赖升级（React 19.3 / Tailwind 4.3 / Motion 14 / sonner / cmdk / lucide）、`app.css` token 别名、Vite target 提到 chrome130、删掉手机端降级管线 | `tsc --noEmit` ✓ `vite build` ✓ 真壳抓帧 ✓ |
| **P1 外壳与基础件** ✅ | title-bar / sidebar / ui/ 全套 / sonner 接管 toast | `tsc` ✓ `vite build` ✓ 真壳抓帧 ✓（out/p1-shell.png） |
| **P2 主窗内容** ✅ | 时间线 / 卡片 / 日历 / 待办 / 草稿 / 右键菜单 / 大图 / 隐私开关 / 筛选器弹窗+规则编辑器 / 标签联想 / 片段字段 / **详情页（Vditor 容器重写）** | `tsc` ✓ `vite build` ✓ 抓帧 ✓（out/p1-shell、p2-timeline、p2-composer、p2-detail）；e2e 留 P5 重新基线 | 已完成部分 `tsc` ✓ `vite build` ✓ 抓帧 ✓；e2e 待 P5 重新基线（坐标型脚本 + 3 个用旧类名的已改 `data-testid`） |
| **P3 设置** ✅ | 10 个分区 + 热键录制 + 自动保存编排全部重写 | `tsc` ✓ `vite build` ✓ 抓帧 ✓（out/p3-settings.png）|
| **P4 三弹窗** ✅ | picker / capture / shot 重写 + **四个独立入口**（index/picker/capture/shot.html） | `tsc` ✓ `vite build` ✓ 逐窗抓帧 ✓（out/p4-picker、p4-capture、p4-main）；e2e 留 P5 |
| **P5 收口** ✅ | 删 16 个旧样式表 + theme-light；新增 `styles/tokens.css`；App 布局改工具类；`check-css.ps1` 重写成静态断言；ARCHITECTURE 前端段重写 | 四套 e2e **全绿**：shot / capture-resize / capture-transparency / live-and-draft（另加 picker-single 4/4）；`check-css.ps1` ✓ | `check-css.ps1` ✓ 四窗抓帧 ✓；e2e：picker 4/4 PASS、live-and-draft 通过；**shot / capture-resize 因本机热键被占 + 脚本走真实 APPDATA，需换环境重跑** | 四套 e2e + `check-platforms.ps1` + `go test ./internal/...` 全绿，`src/styles/*.css` 只剩 3 个文件 |

## 六、已知的坑（提前记下）

1. **Vditor 的 CSS 删不掉**：口径是"零 authored CSS"，不是"零 CSS 进包"。它的 `--panel-*` 变量要接到我们的 token。
2. **CSS Highlight API**（`lib/tagHighlight.ts` / `privacyMask.ts`）与 DOM 结构无关，换 UI 不影响 —— 但新组件别再插包裹节点，否则 range 偏移会错。
3. **picker/capture 共享主 bundle** 会白吃 40–60ms 冷启动（验牌实测）。P4 必须多入口。
4. **`--app-region: drag`** 只在无边框窗口生效；新标题栏别用 `pointer-events: none` 破坏拖动区。
5. **必须引 preflight**：不引的话 input/button/select 会带着 UA 默认边框（快速粘贴窗搜索框的白边就是这么来的）。现在 preflight 落在 `base` 层，legacy 与 utilities 都在其后。
6. **图表/空态/滚动条**：滚动条目前是 `base.css` 里的 `::-webkit-scrollbar`，收口时改成 Tailwind 的 `@utility scrollbar-thin`。
7. **字体**：`Maple Mono NF CN` 6.2MB 只在代码语境用，别在新组件里全站启用等宽。
