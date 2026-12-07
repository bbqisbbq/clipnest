# 手机版 ClipNest（Android）—— 方案与里程碑

> 只用 Android、不上架、能装就能用。**MyGo 0.10 本身就能打 APK**，同一份 Go 代码 +
> 同一份 React 前端（这一点已在真机上验证，见第二节）。
> 最近一次重定优先级：2026-12-07（分享放 M3、剪贴板采集降为可选、界面自适应第一）。

## 零、优先级（按你说的重排）

| 级 | 做什么 | 为什么 |
| --- | --- | --- |
| **P0** | **界面自适应**：手机屏下能看、能点、不被软键盘盖住 | 现在这套 UI 是按 1120×740 桌面窗写的；不改造，手机上一屏只能看到半张卡片 |
| **P1** | **笔记输入与保存**：全屏写、存、立刻能搜到 | 手机端最主要的用法是"随手记一条"，不是"翻旧账" |
| **P2** | 浏览 / 搜索 / 复制回剪贴板 | 基本盘：找得到、拿得走 |
| **P3** | **分享进来**（ACTION_SEND）+ 自动更新 | 分享才是手机上的"采集入口"；自动更新让 APK 能自己升 |
| **P4**（可选） | 剪贴板顺手抓一次 | 回到前台读一次，**不追求"全收集"**（系统也不允许） |
| — | OCR / 语义搜索 | Windows + onnxruntime 的东西，手机先不做 |

## 一、已经实测过的四件事

1. **业务层能编到安卓**：`GOOS=android GOARCH=arm64 CGO_ENABLED=1`（NDK 28.2 的 clang）
   下 `internal/clip` 编译通过。
2. **整个 exe 编到安卓只有 2 个桌面壳符号要处理**（`idleWindows`、`clip.PrepareWindowlessStart`），
   已经拆完：`main.go`/`wire.go`/`tray.go`/`debug_*.go` 加 `//go:build windows`，
   新增 `main_android.go`，共用部分抽到 `assets.go`。
3. **APK 已经能打出来**：`mygo build -platform android` → `dist/android/clipnest-2.14.0.apk`
   （151MB，三个 ABI 全带上，debug 签名）。MI 8（Android 10 / arm64）已推到
   `/sdcard/Download/`。
4. **MyGo 的 Android 宿主提供**：WebView（同一份 SPA）、剪贴板 `ReadText/WriteText/ReadImage/WriteImage`、
   `Share`、系统文件选择；`WatchChanges` 不支持 —— 和"Android 10+ 禁止后台读剪贴板"一致。

## 二、当前卡点（2026-12-07 实测）：这台手机的 WebView 是 83，MyGo 的 bridge 注不进去

**现象**：APK 能装（`adb install -r` 通过）、能启动，但一片黑，logcat：

```
E mygo: console: Uncaught (in promise) Error: mygo: runtime not found;
        is this page running inside a MyGo window?
```

**根因（有探针证据）**：

1. `dumpsys webviewupdate` → `com.google.android.webview 83.0.4103.101`（2020 年的版本；这台机器没有
   Play 商店，MIUI 也不更新它）。
2. 它**没有** `DOCUMENT_START_SCRIPT` 这个能力 —— 在 mygo 的 Kotlin 宿主里打点确认：
   `setScripts n=2 flags=[, ] documentStart=false`。
   MyGo 就靠这个能力把 `window.mygo`（bridge）注入页面；注不进去 → 前端所有 `call()` 全部失败。
3. 顺带踩到的两个老 WebView 兼容问题（已修）：
   - **JS 语法**：Vite 默认目标约 Chrome 107，吐出的新语法在 83 上直接
     `Uncaught SyntaxError: Unexpected token '='`（`??=`）；已把 `build.target` 压到 `chrome83`。
   - **CSS**：`color-mix()`（Chrome 111）等 25 处、`inset:`（87）、`:focus-visible`（86），
     83 上整条声明会被丢弃（背景色直接没了）；已改用 lightningcss 在构建期降级。

**已经试过的退路**（都在本地 fork 里，`scripts/build-android.ps1` 负责打补丁 + 编 CLI + 出包）：

| 尝试 | 结果 |
| --- | --- |
| `onPageStarted` 里手动 `evaluateJavascript` 灌 bridge | 探针确认执行了，但页面 bundle 跑得更早，无效 |
| 把 bridge 内联进首页 HTML（`shouldInterceptRequest` 改写响应体） | 代码确实进了 APK，页面上没生效（还要再查） |

**所以：阻塞点不在界面自适应，而在"页面能不能跑起来"。** 三条路，需要拍板：

| | 做法 | 代价 |
| --- | --- | --- |
| **A**（推荐先试） | **升级手机的 System WebView**（sideload 新版 `com.google.android.webview`） | 动系统组件（要你同意，可回滚）；升级后 bridge、`color-mix`、`flex gap` 全部可用，UI 质量也上来了 |
| **B** | 继续在 fork 里修 `shouldInterceptRequest` 的内联注入 | 不动手机；每轮 3–5 分钟，且要长期维护 fork |
| **C** | **手机改用 MyGo 原生 UI**（`ui` + `ui/mobile` 的 BottomBar/Sheet/ListRow），不用 WebView | 手机 UI 要用 Go 重写（业务层、同步、SQLite 照旧复用）；老机器上最顺、启动最快，但和"复用 React"分道 |

## 三、能力边界（先钉死，免得做出"看起来坏了"的功能）

| 入口 | Android 能不能 | 说明 |
| --- | --- | --- |
| **分享到 ClipNest（ACTION_SEND）** | ⚠️ 要自己加（M3） | mygo 生成的 manifest 只有 LAUNCHER + URL scheme/app links；用 mygo 插件机制挂接收 Activity |
| 回到前台读一次剪贴板 | ✅ 已接 | 手机上唯一可靠的剪贴板时机 |
| 手动「记一条」 | ✅ 现有 Capture 视图改造 | P1 的主入口 |
| 系统文件/相册选图 | ✅ | mygo 文件对话框回 content URI |
| 分享到别的 App | ✅ | `mygo.Share()` |
| 复制回剪贴板 | ✅ 已接 | 富文本降级成纯文本 |
| 后台自动监听剪贴板 | ❌ | 系统禁止 |
| 把内容直接粘进别的 App | ❌ | 没有"回车直粘原窗口"这回事 |
| 截屏遮罩（框选） | ❌ | 系统不允许截别的 App |
| 托盘 / 全局热键 / 开机自启 | — | 手机概念不同，不做 |
| APK 自更新 | ✅ 要做（P3） | 下载 + FileProvider + `REQUEST_INSTALL_PACKAGES`，每次弹系统安装确认 |

## 四、界面自适应（P0）—— 具体到文件

### 断点与形态

| 宽度（CSS px） | 形态 |
| --- | --- |
| ≤ 480 | 手机竖屏：单列、顶栏 44px、底部输入条、侧栏变抽屉 |
| 481–760 | 大屏手机 / 折叠屏展开：单列但卡片更宽、两列标签 |
| 761–1024 | 平板：左窄栏（图标）+ 单列内容 |
| > 1024 | 现状桌面布局（一行不动） |

### 要做的事（前端按文件对）

| 文件 | 手机上的改动 |
| --- | --- |
| `App.tsx` | 加 `is-mobile` 根 class（`matchMedia("(max-width: 760px)")` 实时跟随）+ 抽屉开合状态 |
| `components/TitleBar.tsx` | 手机不画窗口控制（系统有返回手势）：改成 44px 顶栏 = 菜单按钮 + 标题 + 搜索 + ⊕ |
| `components/Sidebar.tsx` | 手机改成抽屉（`position: fixed` + 遮罩），选中后自动收起 |
| `components/Calendar.tsx` | 收进抽屉，默认折叠 |
| `components/ComposerDock.tsx` / `Composer.tsx` | 手机改成**底部固定输入条**（一行高，点开变全屏编辑）；监听 `visualViewport` 别被软键盘顶掉 |
| `components/EntriesView.tsx` / `entries/EntryCard.tsx` | 单列；卡片内边距 12px、字号 +1；**操作按钮常显**（触屏没有 hover） |
| `components/EntryDetailView.tsx` | 从"右侧整区"改成**全屏**覆盖（返回键 = 顶部返回） |
| `components/FilterDialog.tsx` / `settings/*` | 弹窗改成底部 sheet；设置分区从左右排改成上下堆叠 |
| 新增 `styles/responsive.css` | 全部断点样式集中在这里，按 ARCHITECTURE 的 import 顺序原则**插在最后** |
| `main.tsx` | 引入 `responsive.css`；设置 `viewport-fit=cover` 打开安全区变量 |

### 三条硬要求

1. **触控目标 ≥ 44×44**：现在桌面上的小图标按钮（12–20px）在手机上点不中。
2. **安全区**：`env(safe-area-inset-bottom)` 给底部输入条留位（刘海屏/手势条）。
3. **软键盘**：底部输入条要跟着 `visualViewport.height` 走，否则一打字就被键盘盖住 —— 这是手机端最容易翻车的一处。

验收：MI 8（360×740 CSS px）竖屏 + 横屏、系统字号 100% / 200%、深色 / 暖白两个主题，各截一张；
再加一条"打字时输入条可见"的录屏或截图。

## 五、里程碑

| 里程碑 | 内容 | 验收 | 估时 |
| --- | --- | --- | --- |
| **M0 ✅ 已过** | 拆壳 + `main_android.go` + `mygo.json` → 出 APK | 打得出来并装进真机（MIUI 需允许安装未知来源） | 已完成 |
| **M1 自适应（P0）** | 上面第三节全部 | 360px 宽下：单列可读、侧栏抽屉、底部输入条打字不被键盘盖、44px 触控 | 3–4 天 |
| **M2 笔记 + 浏览（P1/P2）** | 全屏编辑保存、时间线、FTS 搜索、详情、复制回剪贴板、设置里填 WebDAV 立刻同步 | 手机上写一条 → 桌面同步后能看到；桌面写的手机能搜到；点条目复制后能粘进微信 | 3–4 天 |
| **M3 分享 + 自更新（P3）** | mygo 插件挂 ACTION_SEND；APK 自更新 | 浏览器里选中文字 → 分享 → ClipNest 里出现；应用内一键升级 | 4–6 天 |
| **M4（可选）** | 前台顺手抓剪贴板、相册选图进库、图片全屏、下拉刷新 | 复制后切进来能自动进库；相册选图桌面有缩略图 | 2–3 天 |

## 六、风险 / 取舍

- **包体**：151MB 是三个 ABI 全带 + debug。要么让 mygo 支持单 ABI（给上游提 issue/PR），
  要么自己裁 APK（`zip -d` 掉 armeabi-v7a / x86_64 的 libmygoapp.so）—— 手机装的话裁一下就很轻。
- **字体**：自带 Maple Mono 6.2MB 只在代码块用，手机上可以不带（省一大块）。
- **密码**：桌面是明文 `settings.json`；手机第一次就上 `EncryptedSharedPreferences`/Keystore。
- **预期管理**：首启写清楚"Android 不允许后台读剪贴板；要收集就用分享（M3）或切进来抓一次"。
- **签名**：现在 debug 签名，够自用；换正式 keystore 后必须卸载重装（同包名不能换签名升级）。
- **iOS**：不在范围（且没有后台能力，收益低）。

## 七、装 APK 的两个坑（MIUI）

1. `adb install` 报 `INSTALL_FAILED_USER_RESTRICTED`：MIUI 要求开发者选项里开
   **「USB 调试（安全设置）」**（要登录小米账号）。
2. 不开也行：APK 已推到 `/sdcard/Download/clipnest-2.14.0.apk`，用「文件管理」点它安装，
   首次要允许"安装未知应用"。
