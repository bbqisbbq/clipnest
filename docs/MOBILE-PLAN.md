# 手机版 ClipNest —— 方案与里程碑

> 目标：让手机和桌面用**同一个库**。手机复制的、截的、分享进来的，桌面按 Ctrl+Shift+V 就能直接用；
> 桌面的历史在手机上能搜、能看、能粘回手机输入框。
> 本文只回答"做什么、怎么切、先做哪块"，不写代码。定稿后按里程碑拆成任务再动手。

## 一、先说结论

1. **手机版不是桌面版的移植，是伴侣 App。** Android 10 起系统就禁止后台读剪贴板，iOS 更彻底 ——
   所谓"后台常驻、自动收集一切"在手机上不成立。手机端能稳稳做到的是：**分享进来 + 回到前台抓一次 +
   磁贴一键抓 + 浏览/搜索/写回剪贴板**。这是产品定位问题，先把它写死，否则会做一个永远"看起来坏了"的功能。
2. **核心代码能直接复用，这不是空想。** 实测：
   `GOOS=android GOARCH=arm64 CGO_ENABLED=0 go build ./internal/clip ./internal/expand ./internal/winplat ./internal/embed`
   **通过**。也就是说条目模型、SQLite（modernc 纯 Go）、FTS 查询、WebDAV 打包同步、合并、片段模板
   这 12.8k 行在手机上照样跑，**同步协议零改动**（手机就是一个新设备包）。
3. **建议路线：Kotlin + Jetpack Compose 原生 UI，Go 核心以 gomobile AAR 复用，中间隔一层 JSON 门面；
   先 Android 一个平台做到底。**

## 二、手机上到底能做到什么（能力边界）

| 入口 | Android | 说明 |
| --- | --- | --- |
| 后台自动监听剪贴板 | ❌ | Android 10+ 禁止后台读；`OnPrimaryClipChangedListener` 只在应用可见时有回调 |
| 回到前台抓一次 | ✅ | 最省事、最可靠：每次切进 ClipNest 就抓一次当前剪贴板 |
| 分享菜单（ACTION_SEND） | ✅ | 任何 App 里选中文字/图片/文件 → 分享 → ClipNest。**主入口** |
| 快捷设置磁贴 / 桌面快捷方式 | ✅ | 一键"抓当前剪贴板"，不用切 App |
| 常驻通知（最近几条） | ✅ | 有刷新时机时更新，点击即写回剪贴板 |
| 输入法（IME）扩展 | ✅ 但重 | 唯一能在任何输入框里直接插历史/片段、等于"真·自动粘贴"。工作量大、审核敏感 → 排 M4 |
| 无障碍服务 | ⚠️ 不建议 | 能读剪贴板 + 自动粘贴，但 Play 对无障碍权限审核极严（非无障碍用途直接拒），第一版不碰 |
| iOS | ❌ 后台 | 只能分享扩展 + 键盘扩展 + 前台读。因此 iOS 只值得做"分享进库 + 浏览"，或干脆不做 |

一句话：**手机端是"往里放"和"拿出来看"，不是"偷偷全收"。**

## 三、复用 / 重写清单（按文件对账）

**原样复用（编进 AAR）**

| 现有文件 | 手机上的角色 |
| --- | --- |
| `model.go`、`entry.go`、`entry_store.go`、`entry_blob.go`、`entry_query.go` | 条目模型、SQLite 读写、FTS 查询、附件（≤512KB 进库 / 更大落盘） |
| `store*.go`、`util.go`、`settings.go`、`log.go` | 开库、迁移、设置、日志 |
| `sync*.go` 全套（11 个文件） | WebDAV 打包同步：一机一包、内容哈希配对、墓碑删除。**协议一行不用改** |
| `snippet.go`、`template.go`、`snippet_host.go` | 片段与 `{{date}}`/`{{clipboard}}` 占位符（给 M4 的输入法用） |
| `entry_vector.go`、`search_hybrid.go`（M3 可选） | 语义搜索（需要 onnxruntime-android + bge-small 模型，23MB，后置） |
| `entry_ocr.go` 的 `Store.SetEntryOCR` | 手机端 OCR 结果写回（门面加一个 `ocrResult(id, text)`；该接口**不动 `updated_at`**，所以不会把手机识别结果当成内容修改推给桌面） |

**Kotlin 侧重写**

- 剪贴板读写、分享接收、文件选择、通知/前台服务、权限
- OCR：换 **ML Kit 文本识别**（离线免费），识别完调 `SetEntryOCR` 写回
- 截图遮罩、picker 热键、托盘、开机自启：桌面概念，不做
- UI：时间线（**最新在上，和桌面 picker 对齐**）、搜索、详情、图片、片段、设置

**Go 侧要新增/小改（桌面也受益）**

1. `internal/clip/mobileapi/`（新包）：一个 **JSON 门面**
   `Call(method string, argsJSON string) (string, error)`。
   理由很硬：`ClipService` 有 **161 个导出方法**，gomobile 逐个绑既慢又会在类型上翻车（`time.Time`、
   结构体切片、多返回值都不受支持）。钉成"两个字符串进出"，ABI 一年不用动。
2. `Hooks.DeviceName`：包名现在是 `<deviceId>-<hostName>.zip`，而安卓 `os.Hostname()` 返回 `localhost`
   —— 两台安卓（或安卓与某台机器同名）会撞名互相覆盖。让宿主注入 `Build.MODEL`。
3. `platform_android.go` + `*_android.go`：保住 `!windows` 兜底，把能实现的逐条补上
   （`OpenExternal`、`revealInExplorer`→系统分享、`autoStart`→开机广播）。
4. `scripts/check-platforms.ps1` 加 `android/arm64`（一条 target，成本极低，防止哪天又编不过）。
5. **同步节奏**：现在默认 120 分钟一轮，"手机上刚复制、桌面马上要"会等不了。方案：
   手机**采集后立刻 push 一轮**；桌面在打开 picker 前若距上次同步超过 N 秒，顺手拉一次（默认开，
   可在设置里关 —— 代价是每次热键一个网络请求，要写进说明）。

## 四、三条技术路线对比

| | A. Compose + gomobile（推荐） | B. Wails v3 Android 复用现有 React | C. Flutter / RN + Go FFI |
| --- | --- | --- | --- |
| 复用 | Go 核心全复用；前端重写 | Go 核心**和** 12.8k 行前端都复用 | Go 核心复用，前端重写 |
| 手感 | 原生，长列表/图片/键盘都顺 | WebView：滚动、图片、剪贴板与分享桥接都要折腾；手机上第一屏成本高 | 好，但引入新栈 |
| 维护面 | 两套 UI（React 桌面 + Compose 手机），但共享一套协议与数据 | 两套宿主（MyGo 桌面 + Wails 移动），且 Wails v3 仍 pre-1.0 | 三套栈，单人维护不划算 |
| 风险 | Compose 要重画 UI（配色/间距 token 可从 `themes.ts` 导出成 Kotlin 常量，保持同一张脸） | 宿主再分叉；Android TV 那边已经踩过一次 Wails Android 的坑 | 团队带宽 |

**选 A。** 唯一要防的是"两个平台长得不像"——做法是 M0 就把设计 token（颜色/圆角/字号/间距）从
`frontend/src/lib/themes.ts` 与 `styles/base.css` 导成一份 Kotlin 常量，之后 UI 只许用 token。

## 五、本机工具链现状（已探明，省得到时候现装）

| 项 | 现状 |
| --- | --- |
| Android SDK | `C:\Android`（platform `android-36`、`build-tools`、`platform-tools`、`emulator`、`cmake`） |
| NDK | `C:\Android\ndk\26.3.11579264`、`28.2.13676358` |
| JDK | `D:\Tools\jdk21`（JAVA_HOME 已设，Compose/AGP 都够） |
| adb / 模拟器 | `C:\Android\platform-tools\adb.exe`（不在 PATH）、`C:\Android\emulator\emulator.exe`，系统镜像有 `x86_64` 与 `android-tv` |
| gomobile | **未安装** → M0 第一步 `go install golang.org/x/mobile/cmd/gomobile@latest` + `gomobile init` |
| 真机 | 当前 `adb devices` 是空的，M0 可以先在 x86_64 模拟器上量，真机数据再补 |

## 六、里程碑（含验收标准）

| 里程碑 | 内容 | 验收（能复现的那种） | 估时 |
| --- | --- | --- | --- |
| **M0 可行性** | gomobile 把 `internal/clip` 包成 AAR；空 Compose 壳调 `Open(dir)` + 写 500 条 + 查询；同步一次真实 WebDAV 包。量：APK 体积、冷启时间、内存、首次同步耗时 | 真机日志出现 `sync ok, pulled N / pushed M`；写 500 条 < 2s；APK（arm64 单 ABI，无 OCR）≤ 30MB | 2–3 天 |
| **M0.5 桌面小改** | `Hooks.DeviceName`、`check-platforms` 加 android、ARCHITECTURE 补一节"手机端" | `pwsh -File scripts\check-platforms.ps1` 三平台 + android 全过 | 0.5 天 |
| **M1 最小阅读器** | 时间线（最新在上）、搜索（FTS）、详情、置顶/删除、设置里填 WebDAV + 立即同步 | 桌面复制 10 条 → 手机同步 → 全在；手机删一条 → 桌面同步后消失（墓碑生效）；手机上搜索命中桌面写的中文长文 | 1 周 |
| **M2 采集入口** | 分享菜单、回前台抓取、QS 磁贴、写回剪贴板（复制条目） | Chrome 选中文字 → 分享 → 库里出现；点条目 → 剪贴板有内容 → 粘进微信成功 | 1 周 |
| **M3 图片与 OCR** | 缩略图（沿用 128px 契约）、大图查看、ML Kit OCR 写回 | 手机截屏进库 → 桌面能看缩略图；图里的中文字在两端都可搜 | 1 周 |
| **M4 片段 + 输入法**（可砍） | 片段列表、IME 键盘（历史/片段插入）、占位符渲染 | 任意输入框用 ClipNest 键盘插入一条片段与 `{{date}}` | 2 周 |
| **M5 打磨** | 主题（深色/暖白）、隐私模式、长列表与内存、release 签名与升级路径 | 4 主题截图对比；1000 条列表滚动 60fps；升级不丢库 | 1 周 |

合计 6–7 周（M4 不做则 4–5 周）。**建议先只批 M0 + M0.5**：三天内就能回答"这条路到底通不通、包体多大、
同步一次多慢"，再决定要不要投 M1。

## 七、风险与取舍

- **预期管理**：一定在首启引导里直说"手机后台抓不到剪贴板，用分享或磁贴" —— 否则用户会认为功能坏了。
- **同步节奏**：手机采集后立即 push + 桌面开 picker 前拉一次，是"秒级可用"的关键；但注意别把热键变成
  每次一个网络请求（可关、要有上限与退避）。
- **包体积**：手机照片大。现有"只带对端没有的附件 + 96MiB 预算"够用，但要盯首次同步时长。
- **密码存储**：桌面现在明文存 `settings.json`（DPAPI 在 backlog）；手机上**不许照抄**，
  第一次就上 `EncryptedSharedPreferences` / Keystore。
- **分发**：自用装 APK 最简单；上 Play 需要隐私政策、剪贴板用途说明（Android 13 复制时系统会弹提示）。
- **iOS**：不能复用 Kotlin，Go 能过 gomobile 但 UI 得 SwiftUI。**先 Android 到底，iPhone 以后单独决策。**
- **桌面 Linux/mac 就更远了**，与手机无关，别混在一起做。

## 八、需要拍板的三件事

1. **只做 Android，还是 Android + iOS？** 建议先 Android 到底（iOS 没有后台能力，收益低得多）。
2. **要不要上输入法（IME）？** 建议 M4 再定 —— 先看 M2 的"分享 + 磁贴"够不够用。
3. **UI 用原生 Compose，还是复用现有 React（走 Wails v3 Android）？** 建议 Compose，理由是手感和维护面
   （但如果你更看重"前端零重写"，B 也不是不能选，代价写在第四节）。

## 九、批了 M0 我立刻做

1. 建 `mobile/` 目录（不污染 `internal/`）：`mobile/go/`（gomobile 绑定与 JSON 门面）、
   `mobile/android/`（Compose 工程）、`mobile/README.md`（构建命令）。
2. 写 `mobile/go/mobileapi.go`：`Call(method, argsJSON)` + 一屏方法表（`list` / `get` / `save` / `delete` /
   `pin` / `stats` / `settings` / `testSync` / `syncNow`）。
3. 出一个 **arm64 debug APK**，在真机上跑 M0 的四项测量，把数字填回本文件。
