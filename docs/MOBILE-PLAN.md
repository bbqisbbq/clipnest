# 手机版 ClipNest（Android）—— 方案与里程碑

> 结论先说：**MyGo 0.10 本身就能打 Android APK**，同一份 Go 代码 + 同一份 React 前端，不需要
> gomobile、不需要 Compose、也不回 Wails。本文按这条路重写（上一版"Compose + gomobile"的方案作废，
> 原因见第九节）。
> 前提：只做 Android，不上架，能装就能用。

## 一、已经实测过的三件事（不是推断）

1. **业务层能编到安卓**：
   `GOOS=android GOARCH=arm64 CGO_ENABLED=1 CC=<NDK 28.2>/aarch64-linux-android26-clang.cmd go build ./internal/clip`
   → **通过**。条目模型、SQLite（modernc 纯 Go）、FTS、WebDAV 打包同步、合并、片段模板全都带上。
2. **整个 exe 编到安卓只剩 2 个符号要处理**：
   `go build -buildmode=c-shared .` 的报错只有
   `undefined: idleWindows`（`idle_windows.go` 是 Windows 专用文件，wire.go 在用它）与
   `undefined: clip.PrepareWindowlessStart`（定义在 `win32_windows.go`）。
   也就是说**壳以外没有一处是 Windows 绑死的**。
3. **MyGo 的 Android 宿主提供我们要的那几样**：WebView（同一份 SPA 直接跑）、
   剪贴板 `ReadText/WriteText/ReadImage/WriteImage`、`Share`（分享出去）、系统文件选择
   （拿到 content URI）、通知；`Clipboard.WatchChanges` 返回 `ErrUnsupported`
   —— 和"Android 10+ 禁止后台读剪贴板"这条系统限制正好对上，不是缺陷。

工具链现状（本机已探明）：SDK `C:\Android`（platform 36、platform-tools、emulator、x86_64 镜像）、
NDK `26.3.11579264` / `28.2.13676358`（有 `windows-x86_64` 的 clang 包装器）、JDK 21 `D:\Tools\jdk21`。
`cmd/mygo` 对 Windows 宿主有专门分支（clang 自动补 `.cmd`、跑 `gradlew.bat`、读 `JAVA_HOME`），
所以**这台 Windows 机器可以直接出 APK**。

## 二、手机版是什么（能力边界，先钉死）

| 入口 | Android 能不能 | 说明 |
| --- | --- | --- |
| 后台自动监听剪贴板 | ❌ | 系统从 Android 10 起禁止后台读；mygo 的 `WatchChanges` 也明确不支持 |
| **回到前台抓一次** | ✅ | 主采集入口：切进 ClipNest 就抓当前剪贴板（mygo `ReadText/ReadImage`） |
| 手动「记一条」 | ✅ | 现有 Capture 视图改造 |
| 系统文件/相册选图进库 | ✅ | mygo 的文件对话框在 Android 上回 content URI |
| 分享到别的 App | ✅ | mygo `Share()`（ACTION_SEND chooser） |
| **从别的 App 分享进 ClipNest** | ⚠️ 要自己加 | mygo 生成的 manifest 只带 LAUNCHER + URL scheme/app links，**没有 ACTION_SEND**；
可用 mygo 的插件机制（`mygo-plugin.json` 的 `mobile.android.sources/application`）挂一个接收 Activity，见 M3 |
| 复制回剪贴板 | ✅ | `WriteText/WriteImage`；粘贴到别处由用户自己做（没有"直接粘进原窗口"这回事） |
| 截屏遮罩（框选） | ❌ | Android 不允许截别的 App；改"系统截图 → 分享/选图进库" |
| 托盘 / 全局热键 / 开机自启 / 单实例 | — | 桌面概念；手机用前台服务/通知替代（第一版甚至不需要） |
| OCR / 语义搜索 | ⏸ 先不做 | 两条都是 Windows + onnxruntime cgo；安卓先 stub，设置页隐藏（后续可接 ML Kit 插件） |
| APK 自更新 | ⏸ 后置 | 要下载 APK + FileProvider + `REQUEST_INSTALL_PACKAGES`，且每次弹系统安装确认；先手动装 |

## 三、要改的代码（逐处，按工作量从小到大）

### A. 拆壳（半天）

| 现状 | 改成 |
| --- | --- |
| `main.go`、`wire.go`、`tray.go`、`idle_windows.go`（无 build tag） | 加 `//go:build windows`，变成桌面壳 |
| 无 | 新增 `main_android.go`：一个窗口、无托盘/热键/闲置销毁；`clip.PrepareWindowlessStart()` 空实现；`Hooks` 里窗口相关的回调改成直接改窗口尺寸 |
| `wire.go` 是唯一的"多窗口编排者" | 手机侧不需要 picker/capture/shot 三个独立窗口，全部收进单窗口里的路由 |

### B. 剪贴板接桥 + 平台层（1–2 天）

- 新增 `Hooks.Clipboard`（`ReadText/WriteText/ReadImage/WriteImage` 四个方法）：
  Windows 侧接到现有 win32 实现，Android 侧由 `main_android.go` 接到 `mygo.App.Clipboard()`。
  **铁律不变**：`internal/clip` 不 import 宿主，只能通过 `Hooks` 反向调用。
- 新增 `internal/clip/clipboard_android.go` + `platform_android.go`：用 `Hooks.Clipboard` 实现
  `captureClipboard` / `WriteTextToClipboard` / `WriteImageToClipboard`；`WriteFilesToClipboard`
  退化成"逐张分享"或直接 `ErrNotSupported`；`CaptureCursorMonitor` 等截图函数保持桩。
- 前台抓取：订阅 mygo 的应用活跃事件，回到前台读一次剪贴板 → `SaveCapture`（现成的去重/合并逻辑直接生效）。

### C. 单窗口 UI 适配（2–3 天，React 侧）

- 底部 tab：**历史 / 片段 / 图片 / 设置**（桌面侧栏那套筛选器在手机上太重，只保留四个入口）。
- 条目操作：点一下 → 底部动作条「复制 / 分享 / 详情 / 置顶 / 删除」。
  桌面 picker 的"回车直粘原窗口"在 Android 上不存在，改成"复制到剪贴板 + toast 提示"。
- 搜索：复用现有 FTS 查询与 `EntriesView`；输入框常驻顶部。
- 图片：列表缩略图沿用 `GetEntryThumb`（128px 长边）契约，点开全屏查看。
- 触屏尺寸：按钮 ≥ 44px、长按出菜单、下拉刷新（顺手触发一次同步）。
- 复用现有的主题 token（`themes.ts` / `base.css`），字体的中文包体（Maple Mono 6MB）手机上其实可以不带，
  按需裁一版。

### D. 打包（半天）

新增 `mygo.json`（ClipNest 现在没有，桌面是手写 `main.go` 直接调库）：

```json
{
  "name": "ClipNest",
  "identifier": "com.bbqisbbq.clipnest",
  "version": "2.15.0",
  "icon": "build/appicon.png",
  "urlSchemes": ["clipnest"],
  "android": { "minSdk": 26, "splash": "#0f1218" }
}
```

```powershell
go run github.com/egoist/mygo/cmd/mygo build -platform android   # → build/ 下的 .apk（+ .aab）
adb install -r build\clipnest-android.apk                        # 或把 APK 拷到手机点安装
```

不上架 = 不配 `android.keystore`，默认用 **debug 签名**，能装能用（"未知来源"要用户在系统里点允许）。
真要长期维护自己的频道，再补一个自签名 keystore 即可（`MYGO_ANDROID_KEYSTORE_PASSWORD` 走环境变量）。

### E. 数据与同步（几乎为零）

- 包格式、合并、墓碑、附件预算全部原样复用；手机就是一个新设备包
  `clipnest_data/<deviceId>-<型号>.zip`。
- 加 `Hooks.DeviceName`：安卓 `os.Hostname()` 通常返回 `localhost`，两台安卓会撞包名 —— 用 `Build.MODEL`。
- 节奏：手机采集后**立刻 push 一轮**；桌面打开 picker 前若距上次同步超过 N 秒顺手拉一次（可关）。
  不做这两条，"手机刚复制、桌面马上要用"会被 120 分钟的默认间隔卡住。

## 四、里程碑与验收

| 里程碑 | 内容 | 验收 | 估时 |
| --- | --- | --- | --- |
| **M0 出第一个能装的 APK** | A（拆壳）+ 最小 `main_android.go`：一个窗口、跑现有 SPA、能开库 | `go run .../mygo build -platform android` 出 APK；模拟器/真机装上，能看到时间线且不崩；启动 < 2s | 1–2 天 |
| **M1 可用：读 + 搜 + 同步** | B（剪贴板接桥、前台抓取）+ 底部 tab 的「历史」页 + 设置里填 WebDAV + 立即同步 | 手机复制 → 切进 ClipNest 自动进库 → 桌面同步后能看到；桌面写的条目手机能搜到；手机删一条桌面同步后消失 | 3–5 天 |
| **M2 写得回去** | 「复制/分享」动作 + 选图进库 + 图片全屏 + 下拉刷新 | 点条目复制 → 粘到微信成功；相册选一张图 → 进库且桌面有缩略图；分享一条到别的 App 成功 | 2–3 天 |
| **M3 分享进来 + 自更新**（可选） | mygo 插件挂 ACTION_SEND 接收；APK 自更新（FileProvider + 安装器） | 浏览器里选中一段文字 → 分享 → ClipNest 里出现；应用内一键更新到新版 | 3–5 天 |
| **M4 再加料**（可选） | ML Kit OCR 插件写回 `SetEntryOCR`；语义搜索（onnxruntime-android） | 截图里的中文能被两端搜到 | 3–5 天 |

先做 M0 到 M2（约 1.5 周），就是"能手用的 Android 版"。M3 的分享入口是最值得加的
（否则每次都要多一步"打开 App"）。

## 五、风险 / 取舍

- **预期管理**：首启就写清楚"Android 不允许后台读剪贴板，进来时会自动抓一次"。不然用户会以为坏了。
- **分享进来的缺口**：M0–M2 没有"分享到 ClipNest"，这是体验上最大的短板；M3 用 mygo 插件补，
  但要先在真机上验证插件机制（`mygo-plugin.json` 的 android.sources 能否带自己的 Kotlin + manifest 条目）。
- **OCR 不在手机**：图片条目的文字搜不到，直到 M4。
- **密码存储**：桌面现在明文 `settings.json`（DPAPI 在 backlog）；手机第一次就上
  `EncryptedSharedPreferences`/Keystore（mygo 有 `secrets` 包可参考）。
- **包体**：Go + SQLite + 前端 + 字体约 30–40MB（单 ABI），可接受；想更小就把字体裁掉。
- **签名/分发**：debug 签名够自用；换 keystore 后必须卸载重装（同一个包名不能换签名升级）。
- **iOS**：不在本次范围（且没有后台能力，收益低）。

## 六、需要拍板的两件事

1. **分享进 ClipNest 放 M3 行不行？**（M0–M2 只有"前台抓取 + 手动添加 + 选图"，我建议先这样，先把手感跑通）
2. **APK 自更新现在就要，还是先手动装？**（自更新要过系统安装确认，且要处理签名一致性，我建议 M3 一起做）

## 七、批了我就从 M0 开工

1. 拆分桌面壳（`//go:build windows`）+ 写 `main_android.go`；
2. `Hooks.Clipboard` 接桥 + `clipboard_android.go`；
3. 写 `mygo.json`，跑 `mygo build -platform android`，把第一个 APK 装进模拟器（`C:\Android\emulator`）
   或你的真机（`adb devices` 现在是空的，接上就能用）；
4. 把实测的启动时间/包体/同步耗时填回本文。
