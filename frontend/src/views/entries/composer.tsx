import { useRef, useState } from "react";
import MarkdownSurface, { type MarkdownSurfaceHandle } from "../../components/MarkdownSurface";
import PrivacyToggle from "../../shell/privacy-toggle";
import { Button } from "../../ui/button";
import { cn } from "../../lib/utils";

// 底部输入卡片：只负责"记一条新的"。
// 编辑已有内容走详情视图 —— 一个要窄、要连续输入；一个要宽、要看全文。
//
// 编辑器与详情是同一个引擎（Vditor），差别只在 preset："composer" 只留 6 个最常用的
// 工具栏按钮，因为这块高度是用户自己拖出来的。
//
// 新栈里换掉的是"外壳"（卡片、拖拽条、按钮行），Vditor 本体与它的补丁层保持不动：
// 富文本没有等价替代，那一层 CSS 是 P5 收口时唯一保留的 vendor 样式。

const MIN_H = 120;
const DEFAULT_H = 184;
const STORAGE_KEY = "clipnest.composerHeight";

const maxHeight = () => Math.max(MIN_H + 40, Math.round(window.innerHeight * 0.5));

export default function Composer({
  value,
  onChange,
  onSave,
  onImageFile,
  busy,
  error,
}: {
  value: string;
  onChange: (next: string) => void;
  onSave: (content?: string) => void;
  /** 粘贴图片：收 data URL，返回正文里要写的 token（Vditor 负责插进正文） */
  onImageFile: (dataUrl: string) => Promise<string | null>;
  busy?: boolean;
  error?: string;
}) {
  const [height, setHeight] = useState(() => {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(saved) && saved >= MIN_H ? saved : DEFAULT_H;
  });
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MarkdownSurfaceHandle | null>(null);

  const startResize = (ev: React.PointerEvent<HTMLDivElement>) => {
    ev.preventDefault();
    const startY = ev.clientY;
    const startH = height;
    const onMove = (e: PointerEvent) => {
      const next = Math.min(maxHeight(), Math.max(MIN_H, startH - (e.clientY - startY)));
      setHeight(next);
      localStorage.setItem(STORAGE_KEY, String(next));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("is-row-resizing");
    };
    document.body.classList.add("is-row-resizing");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const save = () => {
    // state 里的 value 可能落后一个 keystroke（Vditor 的回调是异步的），
    // 保存一律以编辑器里的真实内容为准。
    const live = editorRef.current?.getValue() ?? value;
    if (live !== value) onChange(live);
    onSave(live);
  };

  const clear = () => {
    editorRef.current?.setValue("");
    onChange("");
    editorRef.current?.focus();
  };

  return (
    <div className="shrink-0 px-[var(--read-pad)] pb-3" style={{ height: `${height}px` }} ref={hostRef}>
      <div className="group relative flex h-full flex-col">
        {/* 拖拽条：双击复位 */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="拖动调整输入区高度"
          onPointerDown={startResize}
          onDoubleClick={() => {
            setHeight(DEFAULT_H);
            localStorage.setItem(STORAGE_KEY, String(DEFAULT_H));
          }}
          title="拖动调整高度，双击复位"
          className="absolute -top-1.5 left-0 right-0 z-10 h-3 cursor-row-resize"
        >
          <span className="absolute left-1/2 top-1/2 h-[3px] w-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-line opacity-0 transition-opacity group-hover:opacity-100" />
        </div>

        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line-soft bg-surface",
            "shadow-[0_10px_30px_-24px_rgba(0,0,0,0.8)] transition-colors focus-within:border-line-strong",
          )}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <MarkdownSurface
              ref={editorRef}
              preset="composer"
              value={value}
              onChange={onChange}
              onSave={save}
              onImageFile={onImageFile}
              placeholder="随手记点什么…（Ctrl+Enter 保存，写 - [ ] 就是待办）"
            />
          </div>

          <div className="flex items-center gap-2 border-t border-line-soft px-2.5 py-1.5">
            <span className="min-w-0 flex-1 truncate text-[11px] text-ink-3">
              写 #标签 归类 · - [ ] 待办 · Ctrl+Enter 保存
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <PrivacyToggle />
              <button
                type="button"
                onClick={clear}
                className="rounded-xs px-1.5 py-1 text-[12px] text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink-2"
              >
                清空
              </button>
              <Button variant="primary" size="sm" onClick={save} disabled={busy}>
                {busy ? "保存中…" : "保存"}
              </Button>
            </div>
          </div>
        </div>

        {error ? (
          <p className="mt-1 rounded-xs bg-danger/10 px-2 py-1 text-[11.5px] text-danger">{error}</p>
        ) : null}
      </div>
    </div>
  );
}
