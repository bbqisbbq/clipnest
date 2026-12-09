import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Events } from "../../lib/runtime";
import MarkdownSurface, { type MarkdownSurfaceHandle, warmUpMarkdown } from "../../components/MarkdownSurface";
import PrivacyToggle from "../../shell/privacy-toggle";
import { ClipService, EventNames } from "../../lib/api";
import { noDrag } from "../../lib/window";
import { useSettingsTheme } from "../../hooks/useTheme";
import { useCaptureDraft } from "../../hooks/useComposerDraft";
import { Button } from "../../ui/button";
import { cn } from "../../lib/utils";

// 快速输入窗（「记一笔」）：光标处弹出，写完 Enter 保存、Esc 关闭。
//
// 曾经踩过的点，这里都显式处理：
//   · Esc —— 编辑器会吞按键，必须走它的 onEscape 回调而不是外层 onKeyDown
//   · 自动聚焦 —— 窗口刚 Show 时还没拿到焦点，要等 window focus 再 focus 编辑器
//   · 预热 —— 这个窗口随应用一起创建，挂载后立刻把 lute 烧热，否则第一次唤起
//     要等 250ms 的引擎初始化
//   · 透明 —— 窗口本身透明，只为了让圆角外面不垫一块矩形底色；卡片铺多少 alpha
//     由 Settings.CaptureTransparency 决定。>0 时必须让后端开 DWM backdrop，
//     否则半透明像素会被合到黑底上（比实心还暗）。

// 与 Go 侧 clip.MaxCaptureTransparency 同一个数：两边都钳一次
const MAX_TRANSPARENCY = 100;

export default function Capture() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [transparency, setTransparency] = useState(0);
  const editorRef = useRef<MarkdownSurfaceHandle | null>(null);
  // 草稿必须落库：这个窗口闲置 1.5 秒就会被销毁，页面连同 React state 一起没
  const draft = useCaptureDraft(setError);
  const text = draft.text;
  const textRef = useRef(text);
  textRef.current = text;

  useSettingsTheme();

  // 卡片 alpha 跟着设置走（这个窗一直活着，必须听 settings:changed）
  useEffect(() => {
    let alive = true;
    const apply = async (value: unknown) => {
      const n = Math.round(Number(value));
      const want = Number.isFinite(n) ? Math.min(MAX_TRANSPARENCY, Math.max(0, n)) : 0;
      // 100% 也照样开 backdrop：卡片 alpha=0 时露出来的就是那层磨砂玻璃。
      // 关掉它不是"文字浮在桌面上"，而是一块暗板（实测白底下 rgb(10,11,15) vs rgb(146,146,146)）。
      const needBackdrop = want > 0;
      let backdrop = false;
      try {
        backdrop = await ClipService.SetCaptureBackdrop(needBackdrop);
      } catch {
        backdrop = false;
      }
      if (!alive) return;
      // 需要 backdrop 却没开起来 → 退回不透明，别硬透成一块脏色
      setTransparency(needBackdrop && !backdrop ? 0 : want);
    };
    void ClipService.GetSettings()
      .then((st) => apply(st.captureTransparency))
      .catch(() => undefined);
    const off = Events.On(EventNames.SettingsChanged, (ev) => {
      const st = ev.data as { captureTransparency?: number } | null;
      if (st && st.captureTransparency !== undefined) void apply(st.captureTransparency);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  // 挂载即预热：这个窗口在热键按下之前就存在了，预热不占用户可感知的时间
  useEffect(() => {
    void warmUpMarkdown();
  }, []);

  const tags = (() => {
    const found = new Set<string>();
    for (const m of text.matchAll(/#([\p{L}\p{N}_/-]+)/gu)) found.add(m[1]);
    return [...found];
  })();

  const close = useCallback(() => {
    void ClipService.CloseCapture();
  }, []);

  const save = useCallback(async () => {
    // 以编辑器里的真实内容为准（state 可能落后一个 keystroke）
    const content = (editorRef.current?.getValue() ?? textRef.current).trim();
    if (!content) {
      draft.reset();
      close();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await ClipService.SaveEntry({ content, source: "manual", kind: "text" } as never);
      // reset 先把空值写进库再 flush：否则静默期那份会把已存的内容又塞回输入框
      draft.reset();
      close();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }, [close, draft]);

  // 窗口显示时编辑器可能还没拿到焦点：补一次，并在窗口重新获得焦点时也补
  useEffect(() => {
    const focus = () => editorRef.current?.focus();
    focus();
    const t = window.setTimeout(focus, 60);
    window.addEventListener("focus", focus);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("focus", focus);
    };
  }, []);

  // 0 = 实心 --surface；中间档按比例透；100 = 直接 transparent
  // （不写成 color-mix(…, 0%, transparent)：那一档在 WebView2 里不生效）
  const cardBackground =
    transparency <= 0
      ? undefined
      : transparency >= MAX_TRANSPARENCY
        ? "transparent"
        : `color-mix(in srgb, var(--surface) ${100 - transparency}%, transparent)`;

  return (
    <div
      className={cn(
        "flex h-full flex-col overflow-hidden rounded-lg border border-line",
        transparency > 0 ? "border-line/60" : "bg-surface",
      )}
      style={cardBackground ? { background: cardBackground } : undefined}
      data-testid="capture"
    >
      {/* 抬头条就是拖动区；里面的按钮必须显式 no-drag */}
      <header className="flex h-9 shrink-0 items-center gap-2 px-3" style={{ appRegion: "drag" } as React.CSSProperties}>
        <span className="size-1.5 rounded-full bg-accent" />
        <span className="text-[12px] font-medium text-ink">记一笔</span>
        {tags.length > 0 ? (
          <span className="flex items-center gap-1">
            {tags.slice(0, 3).map((t) => (
              <span key={t} className="rounded-xs bg-accent-tint px-1 text-[10px] text-accent">
                #{t}
              </span>
            ))}
          </span>
        ) : (
          <span className="text-[10.5px] text-ink-3">写 #标签 就能归类</span>
        )}
        <span className="ml-auto text-[10.5px] text-ink-3">Enter 保存 · Esc 关闭</span>
        <PrivacyToggle />
        <button
          type="button"
          onClick={close}
          title="关闭（Esc）"
          style={noDrag}
          className="grid size-6 place-items-center rounded-xs text-ink-3 transition-colors hover:bg-surface-3 hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-1">
        <MarkdownSurface
          ref={editorRef}
          preset="capture"
          value={text}
          onChange={draft.setText}
          onSave={() => void save()}
          onEscape={close}
          autoFocus
          placeholder="随手记点什么…（- [ ] 就是待办）"
        />
      </div>

      <footer className="flex shrink-0 items-center gap-2 px-3 py-1.5">
        {/* 从库里读回草稿要说一句：否则用户以为"上次写的怎么还在"或以为自己存过了 */}
        {draft.restored && text.trim() ? (
          <span className="text-[10.5px] text-ink-3">已恢复上次未保存的草稿</span>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          {error ? <span className="text-[11px] text-danger">{error}</span> : null}
          <Button variant="primary" size="sm" onClick={() => void save()} disabled={busy}>
            {busy ? "保存中…" : "保存"}
          </Button>
        </div>
      </footer>
    </div>
  );
}
