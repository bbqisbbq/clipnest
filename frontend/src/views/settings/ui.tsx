import { useEffect, useRef, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import type { Settings } from "../../lib/api";
import { cn } from "../../lib/utils";

// 设置页的共用小件：分区卡片、字段行、开关、信息气泡、分段控件。
// 各 Section 与 SettingsView 共用这一份；颜色全部走 token。

/** 设置草稿的局部更新：只传要改的字段 */
export type SettingsPatch = (p: Partial<Settings>) => void;

/**
 * 信息气泡（原来叫 Tip）：hover 出现、点击可切换，Esc 关闭。
 * 保留点击是因为设置页里有一堆长说明，键盘用户和"鼠标悬停不灵"的场景都要能用。
 */
export function InfoTip({ text, align = "right" }: { text: string; align?: "right" | "left" }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => {
      if (box.current && !box.current.contains(ev.target as Node)) setOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span
      ref={box}
      className="group/tip relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        tabIndex={0}
        aria-label={text}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        className="grid size-4 place-items-center rounded-full text-ink-3 transition-colors hover:text-ink-2"
      >
        <Info className="size-3.5" />
      </button>
      {open ? (
        <span
          role="tooltip"
          className={cn(
            "absolute top-5 z-50 w-[300px] whitespace-normal rounded-sm border border-line bg-surface-3 px-2.5 py-2",
            "text-[11.5px] font-normal leading-relaxed text-ink-2 shadow-[0_18px_44px_-18px_rgba(0,0,0,0.8)]",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}

export function Row({
  label,
  tip,
  children,
  stacked,
}: {
  label: string;
  tip?: string;
  children: ReactNode;
  /** 控件另起一行（下拉/多行文本/资源面板这类宽控件） */
  stacked?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex gap-3 border-b border-line-soft/60 py-2 last:border-b-0",
        stacked ? "flex-col" : "items-center justify-between",
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="text-[12.5px] text-ink-2">{label}</span>
        {tip ? <InfoTip text={tip} /> : null}
      </div>
      <div className={cn("flex min-w-0 items-center gap-2", stacked ? "w-full" : "shrink-0 justify-end")}>
        {children}
      </div>
    </div>
  );
}

export function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="mb-3 rounded-md border border-line-soft bg-surface/70 px-3.5 py-2.5">
      <header className="mb-1">
        <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        {desc ? <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-3">{desc}</p> : null}
      </header>
      <div>{children}</div>
    </section>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[20px] w-[34px] shrink-0 rounded-full border transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-line",
        checked ? "border-accent-line bg-accent" : "border-line bg-surface-3",
        disabled && "cursor-not-allowed opacity-45",
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] size-[14px] rounded-full transition-[left,background] duration-150",
          checked ? "left-[17px] bg-on-accent" : "left-[2px] bg-ink-3",
        )}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { v: T; label: string }[];
}) {
  return (
    <div className="flex items-center gap-0.5 rounded-sm border border-line bg-void/40 p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          onClick={() => onChange(o.v)}
          className={cn(
            "rounded-xs px-2 py-1 text-[11.5px] transition-colors",
            value === o.v ? "bg-surface-3 text-ink" : "text-ink-3 hover:text-ink-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
