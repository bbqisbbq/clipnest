# ClipNest

[![下载量](https://img.shields.io/github/downloads/bbqisbbq/clipnest/total)](https://github.com/bbqisbbq/clipnest/releases) [![最新版本](https://img.shields.io/github/v/release/bbqisbbq/clipnest)](https://github.com/bbqisbbq/clipnest/releases/latest) [![License](https://img.shields.io/github/license/bbqisbbq/clipnest)](LICENSE)

> 常驻托盘的 Windows 剪贴板管理器 · [MyGo](https://mygo.egoist.dev) + Go + React + TypeScript

ClipNest 在你使用电脑时安静地记录进入过系统剪贴板的一切——文本、链接、图片、富文本、文件（只记引用），
连 Excel 区间、颜色、音频这类私有格式也原样留底。按一次快捷键，列表就在**光标旁边**弹出来，
方向键或鼠标选中，回车直接粘到当前位置；需要跨机器时，用你自己的 WebDAV 目录同步。

界面是无边框的：标题栏、按钮、面板都由应用自己绘制，和内容同一套配色与圆角。
样式层是 Tailwind v4 + 一套语义 token（颜色唯一来源是 `frontend/src/lib/themes.ts`）。

![快速粘贴](docs/images/picker.png)

片段也一样触手可及：弹窗里输入 `--` 直接搜索短语库。

![片段模式](docs/images/picker-snippets.png)

## 特性

- **光标处快速粘贴**：`Ctrl+Shift+V` 在文本光标旁弹出列表，`↑↓` 选择、`Enter` 直接粘贴进
  当前程序、`Ctrl+Enter` 只复制不粘贴、`Esc` 关掉并把焦点还回去；每行末尾还能直接
  **置顶 / 归档 / 删除**，整理历史不用打开主窗口。
- **托盘常驻**：关闭窗口只是隐藏窗口，进程继续监听；只有托盘菜单的「退出 ClipNest」才真正退出。
- **静默收集**：基于 Win32 `AddClipboardFormatListener` + `WM_CLIPBOARDUPDATE`，不做轮询、几乎零开销。
- **多格式，且不漏**：文本、链接、图片（`PNG`/`CF_DIB`/`CF_DIBV5`）、富文本（`HTML Format` / RTF）、
  文件（`CF_HDROP`，**单张图片文件会连图一起存下来**）、OLE 延迟渲染的剪贴板，最后还有「其它格式」兜底
  （原样保存私有格式字节，可原样粘回）。覆盖细节见 [docs/CAPTURE.md](docs/CAPTURE.md)。
- **WebDAV 跨机器同步（打包传输）**：远端 `clipnest_data/` 里**一台机器一个 zip 包**（`<设备id>-<主机名>.zip`），
  包内是**全量条目**（库里所有条目的正文）+ 附件 + 删除墓碑 + 设置。同步 = 读所有别人的包（并集合并）+ 写自己那一个包，
  请求数与条目数量无关；**每台机器只写自己的文件，写冲突不可能发生**。默认 120 分钟一次，
  内容没变化时连上传都跳过。设计与竞态分析见 [docs/SYNC.md](docs/SYNC.md)。
  > 同步成功 ≠ 有东西可同步：**远端只有一个包时拉取永远是 0 条**。这种时候结果行会写明
  > 「远端只有本机一个包：其他设备还没上传过」，设置页也给下一步操作——别把这当成"同步正常"。
- **主题**：5 套配色预设（默认深色 / 暖白 / 亮白 / 纸感 / 墨黑）+ 跟随系统 + 自定义 CSS（自动去除 @import 与远程 url）+ 对比度自检（WCAG AA）。全部走设计 token。
- **两级导航**：左侧是「内容」筛选器（全部 / 我写的 / 剪贴板 / 片段 / 图片 / 置顶 / 已归档，可双击改名换图标）
  加一个月历；右侧是同一条时间线，所有内容都在这里，靠属性区分来源。
- **快捷键记一笔**：`Ctrl+Shift+N` 在光标处弹出小编辑框（Enter 保存 / Esc 关闭），不打断手上的事。
  **拖标题条能挪位置，拖四周边缘能改大小**（最小 420×160）；拖过的尺寸会被记住，下次唤起还是那么大，
  位置仍然跟着光标（尺寸记在本机，不参与跨机同步）。
- **框选截图**：`Ctrl+Shift+A` 整屏冻结后拖一个框，松手就存成图片条目，并顺手放进剪贴板
  （可在设置里关掉；热键可改）。`Esc` 取消，只点一下不拖也算取消；托盘菜单也有入口。
  截图条目的图里的字会照常进 OCR，能被搜到。
- **网页复制图片存的是图，不是链接**：浏览器「复制图片」其实只往剪贴板放一个 `<img src>`，
  ClipNest 会按地址把照片下载回来存成图片条目（设置 →「网页图片自动下载」可关；
  抓不到时退回带地址的富文本，不会凭空丢）。
- **全局常驻的「记一条」输入框**：整页上下结构 —— 上面是当前视图，下面是同一个输入框（可拖高）。
  它在**每一屏都是同一个位置**（换筛选器、去待办、进设置都不消失），内容也不会被切页面清掉；
  没保存的草稿存在本机数据库里，**关掉应用再打开还在**（存成条目后自动清空）。
  写库防抖在 Go 侧：输入立即进内存，400ms 合并落盘；**点 × 收起窗口、退出应用都会立刻补一次**
  （所以"敲完就关"也不丢，唯一例外是强杀/断电正好卡在最后一次按键后的 400ms 内）。
  编辑器统一用 **Vditor（IR 即时渲染）**：完整工具栏、图文混排、表格/任务列表/代码块开箱即用，
  贴图自动存成附件。正文里写 `#标签` 自动归类、可置顶/归档、中文子串搜索（SQLite FTS5 trigram）；
  没有用户、分享、评论，也没有服务端。
  > 注意：IR 模式保存时会按 Markdown 规范整理一次格式（表格对齐、`[x]` 大写），这是引擎行为，
  > 幂等且不影响同步配对；为什么这样取舍见 [docs/HISTORY.md](docs/HISTORY.md)。
- **工具栏可自己配**：设置 → 编辑器工具栏，详情视图与底部输入框分别挑按钮（含分隔线），不用的一律可以关掉。
- **隐私模式（防窥）**：三个写字的地方各有一个小眼睛开关，打开后**只有光标所在的段落清楚**，
  其余段落的字被压到贴近背景色。纯视觉：不改正文、不影响保存、不进同步包；开关状态会记住。
- **条目详情**：双击卡片在**右侧整区**打开（不是弹窗），顶部面包屑返回、`⌘S` 保存、`Esc` 返回，
  右栏是能力/片段/元信息面板；返回时列表的滚动位置不动。
- **待办收集**：在任何条目里写 `- [ ] 一件事`，它就会出现在侧栏「待办」页里（跨条目聚合，
  未完成在前、已完成折叠）。勾选直接改写那行正文的 `[ ]`/`[x]`，点文字跳到它所在的条目。
  完成状态是条目的派生属性（`todo_state`），不往正文塞 tag。
- **自定义筛选器**：`＋ 新建筛选器` 用规则拼条件——标签 / 待办 / 来源 / 类型 / 能力 / 关键词 /
  天数 / 某一天 / 置顶 / 已归档，支持 `满足全部 / 满足任一 / 都不是` 与一层子组组合；
  弹窗里实时显示「命中 N 条」。内置筛选器只有「置顶」可删，「全部内容」等保留为系统维度。
- **导航记住你停在哪**：筛选器行的 `⋯` 菜单里可以「设为默认打开」（行尾显示「默认」），下次启动直接落到它；
  进设置页之后点左上「← 返回」或再点一次侧栏「设置」就回到进来之前那一屏（筛选器与日期都还在）。
- **设置改一下就保存**：没有「保存/撤销」按钮，停手 400ms 自动落盘，顶部一行状态告诉你存没存上。
- **片段库（短语）**：把常用回复、地址、提示词、图片、文件、网址、程序、命令存成片段，
  配一个缩写（如 `addr-`）；弹窗里输入 `--` 搜索片段，回车按类型执行（粘贴 / 打开 / 启动 / 执行）。
  详见 [docs/SNIPPETS.md](docs/SNIPPETS.md)。
- **缩写自动展开**：打开后在任何输入框键入 `addr` 再按空格就替换成内容（空格、回车、标点都能收尾，也可继续用 `addr-`）——和 eTool / PhraseExpress / AutoHotkey 的
  打字触发一致（默认关闭，属于全局键盘钩子）。
- **本地数据库**：历史和图片存在一个 SQLite 文件里（`clipnest.db`），搜索走索引、写入事务化，
  备份就是复制一个文件。
- **自动更新**：启动后检查 GitHub Releases，发现新版本在窗口顶部提示，一键下载并静默安装。
- **自带字体**：界面正文用 Inter（拉丁）+ Noto Sans SC（中文）做比例排版，代码块、编辑器、
  快捷键框用 [Maple Mono Normal NF CN](https://github.com/subframe7536/maple-font)（SIL OFL 1.1，等宽）；
  不再依赖系统「微软雅黑」，125%/150% 缩放下也不发虚。
- **去重**：按内容哈希去重，重复复制只更新时间戳与次数，不产生垃圾条目。
- **置顶 / 搜索 / 归类**：全部、我写的、剪贴板、片段、图片、置顶、已归档（筛选器可保存、可自定义）；
  搜索匹配正文、文件名与来源程序。
- **一键回填**：点「复制」把内容重新写回剪贴板（双击卡片是进详情编辑），并抑制自己写入产生的回声记录。
- **单条长度上限**：超过设定字符数的文本会被跳过（0 = 不限制）。**历史不会自动清理**——不删就一直在。
- **隐私**：可整体暂停收集；程序不按来源程序过滤，密码管理器复制出来的内容请手动删除。
- **其它**：开机自启（写 HKCU Run）、单实例（第二次启动只是把窗口拉到前台）、诊断日志。
- **纯本地优先**：不联网（除非你配置了 WebDAV），数据全部存在 `%APPDATA%\ClipNest`。

## 文件复制怎么处理？

文件类复制（`CF_HDROP`）**默认只记路径引用、不搬实体**（方案 A+B）：零磁盘占用、不碰用户原文件，
代价是原文件被移走后引用失效（卡片上标「已失效」）。

**唯一的例外是图片文件**：复制**一张** png/jpg/gif（源文件 ≤ 24 MB）时，图本体直接存进库里，
条目里显示的就是这张图（还能 OCR、能搜）。多选、文件夹、以及 webp/avif/psd 这类解不开的格式
仍按引用记。「归档到库」（方案 E 的通用版）还没做，
四种方案的完整取舍与数据模型见 [docs/FILE-STRATEGY.md](docs/FILE-STRATEGY.md)。

## 安装

只发一个安装包：**全用户安装**（写到 `C:\Program Files\bbqisbbq\ClipNest`，需要管理员权限，
向导里可以改目录）。从 2.4.0 起不再提供免 UAC 的 per-user 版本。

| 文件 | 安装到 | 权限 |
| --- | --- | --- |
| `clipnest-<版本>-amd64-setup.exe` | `C:\Program Files\bbqisbbq\ClipNest` | 需要管理员（UAC） |
| `clipnest-<版本>-amd64-setup.exe.sig` | 不安装，自动更新用它验签 | 必须与安装包一起上传 |

每个 Release 都只带**它自己那个版本**的安装包（外加 2.7.1 起的 `.sig`）。自动更新只看
`/releases/latest`，所以每个版本都保留自己的安装包：不会被误装，也方便回滚到指定版本。

安装包**未做 Authenticode 签名**，首次运行会触发 SmartScreen 提示（「更多信息 → 仍要运行」）。
打包、安装包签名（ed25519 强制验签）、发版清单都在 **[docs/RELEASE.md](docs/RELEASE.md)**。

安装向导（简体中文）会问三件事：

1. **安装位置**
2. **是否「开机自动启动」**（默认勾选）——写当前用户的 `HKCU\...\Run`，命令是
   `"<安装目录>\clipnest.exe" --background`，登录后静默驻留托盘、不弹窗。
   之后随时可以在托盘菜单或设置页的「开机自动启动」关掉，两边状态是同步的。
3. 装完勾选「立即启动」。

装好后可以完全不管更新：程序会自己检查 GitHub Releases 并在窗口顶部提示；
也可以在「设置 → 更新」里手动检查。

其它行为：

- 缺少 WebView2 运行时会自动安装（安装包里内置 bootstrapper 才会联网下载）。
- 卸载在「设置 → 应用 → 已安装的应用」里；**会先询问是否删除剪贴板历史**（默认保留），
  静默卸载 `/S` 总是保留数据。卸载同时会清掉开机启动项、桌面与开始菜单快捷方式。

## 快速开始

### 依赖

| 依赖 | 版本 | 说明 |
| --- | --- | --- |
| Go | 1.27.3+ | `go.mod` 声明 `go 1.27.3` + `toolchain go1.27.4`（MyGo 的要求），低版本会自动下载工具链 |
| Node.js | 20+ | 构建前端（Vite 8） |
| go-winres | 任意 | `go install github.com/tc-hib/go-winres@latest`（打 Windows 资源：图标/清单/版本号） |
| WebView2 Runtime | 任意新版本 | Windows 10/11 一般已内置 |

### 构建与运行

```powershell
# 依赖（首次）
npm install --prefix frontend

# 开发：一个终端跑前端热更，另一个跑后端
cd frontend; npx vite dev
#   Go 那边：go build -o bin\clipnest.exe . && .\bin\clipnest.exe --show

# 生产构建（把前端产物内嵌进去）
go build -tags production -ldflags="-w -s -H windowsgui" -o bin\clipnest.exe .

# 或者一步到位打安装包（资源 + NSIS + 签名，见 docs/RELEASE.md）
pwsh -File scripts\package-mygo.ps1 -Version <版本号>

# 运行已构建的程序（--show 强制打开窗口）
.\bin\clipnest.exe --show
```

### 改完代码怎么自检

```powershell
go build -o bin\clipnest-dev.exe .                  # 后端 + 内嵌前端产物
go test ./internal/...                              # 存储/查询/同步/展开引擎
cd frontend; npx tsc --noEmit; npx vite build --mode production
pwsh -File scripts\visual-check\check-css.ps1       # 样式门禁：样式表清单/变量/别名/旧类名/四入口产物
```

改了 Go 的导出面（`ClipService` 的方法、模型字段）要重新生成绑定：
`scripts\gen-mygo-clipservice.ps1`（改的是 `frontend/src/lib/clipservice.gen.ts`）。前端的类型定义在 `frontend/src/lib/models.ts`，Go 结构体改字段时手工同步。

打包安装包、签名与发版清单见 **[docs/RELEASE.md](docs/RELEASE.md)**。

## 使用

### 快速粘贴（日常主力）

在任意输入框里按 `Ctrl+Shift+V`：列表弹在光标旁边，键盘或鼠标都行。

| 按键 / 操作 | 效果 |
| --- | --- |
| `↑` `↓`（或 `Ctrl+P` / `Ctrl+N`） | 移动选择 |
| 直接输入 | 过滤条目（匹配正文、文件名、来源程序） |
| `Enter` / 单击 | 写入剪贴板并**自动粘贴**到刚才那个窗口 |
| `Ctrl+Enter` | 只写入剪贴板，不自动粘贴 |
| `Esc` | 关闭并把焦点还给原窗口 |
| 行尾三个按钮 / `Alt+P` `Alt+A` `Ctrl+Del` | 置顶 / 归档 / 删除（只动 ClipNest 数据，**不会粘贴**） |

弹窗位置：优先贴住文本框的光标（`GetGUIThreadInfo` 的 `rcCaret`），没有光标（资源管理器、
部分游戏）就用鼠标位置；靠近屏幕边缘时会自动翻转/夹到工作区内。

### 管理窗口

![管理窗口](docs/images/history.png)

| 操作 | 方式 |
| --- | --- |
| 打开管理窗口 | 托盘图标左键 |
| 收起到托盘 | 标题栏右上 ×（等于最小化到托盘，不是退出） |
| 最小化 / 最大化 | 标题栏右上按钮，或双击标题栏空白处 |
| 展开 / 进详情 / 删除 / 搜索 | `Tab` 进卡片 → `Enter` 展开、`Ctrl+Enter` 进详情、`Delete` 删除；`Ctrl+F` 到搜索框 |
| 彻底退出 | 托盘菜单 →「退出 ClipNest」，或设置页底部「退出 ClipNest」 |

托盘右键菜单只有 6 项，都是「在主窗口里做不方便」的动作：
**快速粘贴（光标处）**、**暂停/继续收集**、**开机自动启动**、**打开设置**、**打开数据目录**、**退出 ClipNest**。
检查更新、清空历史这类有确认流程或在设置页里有的事，不在托盘上重复一遍。

### 设置页

![设置](docs/images/settings.png)

每个开关/输入框右侧的 <kbd>ⓘ</kbd> 是说明：悬停即可看，点击可固定住（键盘 `Tab` + `Enter` 也行）。
设置是**自动保存**的：没有保存/撤销按钮，停手 400ms 落盘，页头一行状态告诉你存没存上（失败会自动重试三次）。`Esc` 或左上「← 返回」离开设置页。

## 数据与存储

```
%APPDATA%\ClipNest\
  clipnest.db     # SQLite 数据库：条目 + 全文索引 + 图片/私有格式的 BLOB（WAL 模式）
  entry_files\     # 超过 512 KB 的附件落盘（库里只留内容寻址的元数据）
  settings.json   # 采集/快捷键/同步/更新/外观等设置
  clipnest.log    # 诊断日志（启动、同步、弹窗定位、前端异常、更新）
```

- **SQLite 单文件**（`modernc.org/sqlite`，纯 Go 驱动，无需 cgo）：条目表 + BLOB 表，搜索走索引，
  写入是事务性的，进程被强杀也不会留下写坏一半的索引；备份 = 复制一个文件。
- 表结构见 `internal/clip/entry_store.go` 的 `entrySchema`（entries 侧，`store.go` 的 `coreSchema` 是 meta/墓碑侧）；单条记录见 `entry.go` 的 `Entry`。
- 小附件（≤512 KB）存在 BLOB 表里，大的落盘 `entry_files\`，正文统一用 `memoimg:<hash>` 引用。
- **不自动清理**：没有最大条数、也没有保留天数，条目只在你手动删除/归档时消失。

## 目录结构

```
main.go / wire.go / tray.go   启动顺序 / 窗口与热键的开关 / 托盘菜单
internal/clip/                业务层（条目、采集、片段、同步、绑定 API）—— 分文件职责表见 ARCHITECTURE
internal/winplat/             Win32 输入注入（平台层，零业务知识）
internal/expand/              缩写展开引擎（只认 Host 接口）
frontend/src/                 React + TS：App 薄壳 + hooks/ + lib/ + components/ + styles/
frontend/src/lib/            api.ts（call 适配层）/ models.ts（类型）/ runtime.ts（事件与窗口）/ *.gen.ts
scripts/                      图标生成、样式回归、签名、发版
scratch/                      开发期小工具与 e2e 自动化（不是产品代码）
docs/                         见下方索引
```

**别在这里找文件**：`internal/clip` 与 `frontend/src` 的逐文件职责表在
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，那里是"去哪找"的唯一答案。

### 文档索引

| 文档 | 内容 |
| --- | --- |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | 分层、文件职责表、铁律、平台契约、全部验证命令 |
| [CAPTURE](docs/CAPTURE.md) | 收集机制、格式覆盖矩阵、已知缺口（诚实清单） |
| [SYNC](docs/SYNC.md) | WebDAV 同步：远端布局、时序、竞态、限制 |
| [SNIPPETS](docs/SNIPPETS.md) | 片段库、缩写触发、触发选项 |
| [FILE-STRATEGY](docs/FILE-STRATEGY.md) | 文件复制的四种方案与数据模型 |
| [RELEASE](docs/RELEASE.md) | 打包、ed25519 签名、发版清单 |
| [CHANGELOG](docs/CHANGELOG.md) / [releases/](docs/releases/) | 逐版变更 / 各版发布说明原文 |
| [HISTORY](docs/HISTORY.md) | 设计取舍、踩过的坑、待办汇总 |

## 排查：开机启动弹出一个黑框

如果登录后看到一个黑色命令行窗口、关掉它 ClipNest 就退出了，说明**开机启动项指向了一个控制台版本的可执行文件**
（调试构建、或者被误写的路径）。自查与修复：

1. 看现在指向哪里

   ```powershell
   (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').ClipNest
   ```

   正常应当是 "C:\Program Files\bbqisbbq\ClipNest\clipnest.exe" --background，
   而这个 exe 是 GUI 子系统（不带控制台）。

2. 让 ClipNest 自己修：用**正确安装的那份**启动一次，它会把启动项重写成自己的路径
   （日志里有 `autostart registered (points at another build): …`）。

3. 或者在托盘菜单里把「开机自动启动」关掉再打开。

0.8.1 起额外做了三层防护：

- 程序启动时如果检测到自己带着控制台窗口（调试构建），会立刻 FreeConsole() 脱离——
  不再显示黑框，也就不存在"关掉窗口把程序关掉"这回事（调试时可用 CLIPNEST_KEEP_CONSOLE=1 保留）
- 开机启动项指向**已不存在的路径**时不再"沿用"，而是按设置修复或删除
- 联调/测试可以通过 CLIPNEST_RUN_KEY 指向一个临时注册表子键，绝不碰真实的登录启动项

## 已知限制

- **平台**：目前只有 Windows 有完整实现（监听、DIB 解码、光标定位、截图、托盘都是 Win32）。
  macOS / Linux 现在能编译，但平台层是空实现——见 [ARCHITECTURE 七](docs/ARCHITECTURE.md) 的平台契约矩阵
  （哪些 seam 待补、怎么验证代码里没有残留的 Windows 专属依赖）。
- **权限不对等**：如果目标程序以管理员身份运行，而 ClipNest 是普通权限，Windows 的 UIPI 会拦住合成的
  `Ctrl+V`（内容仍在剪贴板里，手动粘贴即可）。需要粘贴进提权窗口时，请以管理员身份运行 ClipNest。
- **富文本回填**：写回时同时写 `HTML Format`/RTF 与纯文本，个别老旧应用可能只取纯文本。
- **OLE 延迟渲染**：已做 `IDataObject` 回退（文件、文本），图片仍依赖原生 `PNG`/`DIB`。
- **GDI 图片格式**：只认 `CF_DIB`/`CF_DIBV5`/`PNG`，用 `CF_BITMAP` 句柄传图的程序需要 `GetDIBits`（未实现）。
- **自定义格式上限 1 MiB**：超出的私有格式会被跳过，避免撑爆历史。
- **不做跨屏 DPI 特调**：窗口按系统 DPI 缩放，多屏不同缩放下位置由 MyGo/WebView2 决定。
- **删除靠墓碑传播**：删除标记保留 180 天；超出期限或离线太久的机器可能仍留有旧条目（见 [docs/SYNC.md](docs/SYNC.md)）。
- **更新需要联网**：GitHub Releases 检查在无网络或 API 限流时会失败，日志里有原始原因，不影响其它功能。

## 隐私

- 所有数据只写本机 `%APPDATA%\ClipNest`；不开启同步、不检查更新时，程序不发起任何网络请求。
- 密码管理器（`keepass.exe`、`1password.exe`…）复制出来的内容请手动删除：**程序不做自动清理，也不按来源程序过滤**，
  这是 2.1.0 起的产品选择（「以保留为主，手动删除」）。
- 剪贴板本身是全局可读的，ClipNest 只写自己那部分数据，不修改系统设置。

## 路线图

还没做的事只有一处汇总：[docs/HISTORY.md 四「还没做的事」](docs/HISTORY.md#四还没做的事一处汇总)。
（已完成的历史不再在 README 里重复一遍——逐版见 [CHANGELOG](docs/CHANGELOG.md)。）

## 许可

MIT，见 [LICENSE](LICENSE)。没有附加条款：拿去用、改、商用、闭源分发都行，保留版权声明即可。


