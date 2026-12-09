import { useEffect, useState } from "react";
import { ClipboardList, Copy, Minus, Square, X } from "lucide-react";
import { ClipService } from "../lib/api";
import { drag, isMaximised, minimise, noDrag, toggleMaximise } from "../lib/window";
import { cn } from "../lib/utils";
import { Tooltip } from "../ui/overlay";

// 自绘标题栏：整条是拖动区，里面每个可交互元素都要显式退出拖动区
// （`--app-region: none`），否则点按钮会变成拖窗口。
// 双击空白处 = 最大化/还原，和系统标题栏一致。

export default function TitleBar({
  capturing,
  enabled,
  onToggleCapture,
}: {
  capturing: boolean;
  /** 设置已经就位（不是"正在收集"）：设置没到位时这颗药丸不该能点 */
  enabled: boolean;
  onToggleCapture: () => void;
}) {
  const [max, setMax] = useState(false);

  useEffect(() => {
    void isMaximised().then(setMax);
  }, []);

  return (
    <header
      className="flex h-10 shrink-0 items-center gap-3 border-b border-line-soft bg-surface pl-3.5 pr-2 select-none"
      style={drag}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        void toggleMaximise().then(setMax);
      }}
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="grid size-[21px] place-items-center rounded-sm bg-accent text-on-accent"
        >
          <ClipboardList className="size-[13px]" strokeWidth={2.2} />
        </span>
        <strong className="text-[13px] font-semibold text-ink">ClipNest</strong>
      </div>

      <button
        type="button"
        style={noDrag}
        onClick={onToggleCapture}
        disabled={!enabled}
        title={capturing ? "点击暂停收集" : "点击恢复收集"}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-sm border px-2 py-[3px] text-[12px] transition-colors",
          capturing
            ? "border-ok/30 bg-ok/10 text-ok"
            : "border-line bg-surface-2 text-ink-3 hover:border-line-strong hover:text-ink-2",
          "disabled:pointer-events-none disabled:opacity-45",
        )}
      >
        <span
          className={cn(
            "size-1.5 rounded-full",
            capturing ? "bg-ok shadow-[0_0_0_3px_color-mix(in_srgb,var(--ok)_16%,transparent)]" : "bg-ink-3",
          )}
        />
        {capturing ? "记录中" : "已暂停"}
      </button>

      <div className="flex-1" />

      <div className="flex items-center gap-0.5" style={noDrag}>
        <Tooltip label="最小化">
          <button
            type="button"
            onClick={minimise}
            aria-label="最小化"
            className="grid size-9 place-items-center rounded-sm text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink"
          >
            <Minus className="size-3.5" />
          </button>
        </Tooltip>
        <Tooltip label={max ? "还原" : "最大化"}>
          <button
            type="button"
            onClick={() => void toggleMaximise().then(setMax)}
            aria-label={max ? "还原" : "最大化"}
            className="grid size-9 place-items-center rounded-sm text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink"
          >
            {max ? <Copy className="size-3" /> : <Square className="size-3" />}
          </button>
        </Tooltip>
        <Tooltip label="收起到托盘（后台继续记录）" side="bottom">
          <button
            type="button"
            onClick={() => void ClipService.HideWindow()}
            aria-label="收起到托盘"
            className="grid size-9 place-items-center rounded-sm text-ink-2 transition-colors hover:bg-danger hover:text-surface"
          >
            <X className="size-3.5" />
          </button>
        </Tooltip>
      </div>
    </header>
  );
}
