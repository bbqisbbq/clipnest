# 时间线删一条之后视野被拽到底部 —— 验证明细（2026-12-01，2.13.4）

这里是**修之前 / 修之后**用同一套无头探针量出来的对比截图，充当这次修复的证据。
截图左上角那条白底 JSON 就是探针的结论。

## 探针做了什么

把 `EntriesView` 挂在一个"模拟 App"的壳里（`.app > .workspace > .main-pane > .pane-body`，
跟真窗口同一套 CSS），底下把 MyGo 运行时换成内存假数据：

- `GetEntries` 给 60 条（每页 40，所以"上滑加载更早"真的会发生一次）；
- `GetFilters` **每次调用都返回新解析出来的对象** —— 真机上这就是一次 IPC 反序列化，
  引用一定变，这是 bug 的触发条件；
- `DeleteEntry` 删掉之后 `emit("clip:deleted", id)`，跟 Go 侧 `entry_api.go:134` 一样，
  于是壳里的 `setRemoved` + `setFilter(新对象)`（= App 的 `refreshMeta`）都跑一遍。

场景：
- **A**：滚到中段，点**视口中间那张卡片**的「删除」（用户真会做的动作）。
- **B**：滚到中段，删掉一张**完全在视口上方**的卡片（等于在快速粘贴窗/同步里删掉一条）。

## 数字（修复前 → 修复后）

| 场景 | 修复前 | 修复后 |
| --- | --- | --- |
| A scrollTop | 8126 → **11837**（= 新的 maxScroll，直接到底） | 8126 → **8126**（原地不动） |
| A 条目数 | 60 → **40**（更早那一页被整页重载丢掉） | 60 → **59**（只少被删的那条） |
| A 多出来的请求 | 删除后又打了一次 `GetEntries(tail)` | 没有（只有开头的 2 次） |
| B scrollTop | 8126 → **11837**（同上，被拽到底） | 8126 → **7813**（补掉被删那张的高度，视野内容不动） |
| B 视口顶部那张卡 | 换了 | **还是 e26**（一眼看上去什么都没动） |

截图：`probe-before-A.png` / `probe-before-B.png` / `probe-after-A.png` / `probe-after-B.png`。

## 复现方法（要再验一次时）

1. 在 `frontend/src/` 下临时放三个文件：探针 stub（导出一份假 `mygo` 运行时 +
   假数据，`GetFilters` 每次返回新对象）、探针组件（`EntriesView` + 上述壳，
   `onChanged` 里把 filter 换成新对象）、以及 `frontend/_probe.html`（挂
   `/src/<探针>.tsx`，`#root` 高度 100%）。
2. `cd frontend; npx vite --port 5199`。
3. 用无头 Chrome 截图（`--headless=new --virtual-time-budget=25000 --window-size=1400,1000
   --screenshot=out.png "http://127.0.0.1:5199/_probe.html?s=A"`），结果画在页面顶端那条
   白底 JSON 里 —— 这台机器上 Chrome 的 `--dump-dom` 拿不到 stdout，所以走截图。
4. 验完把三个临时文件删掉（它们必须在 `frontend/src/` 里才跑得起来，不适合长期留着）。
