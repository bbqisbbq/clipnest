import type { ReactNode } from "react";
import { cn } from "../lib/utils";

/** 快捷键徽章。等宽字体 + 细边框；尺寸只有 18px 一档，别在业务里改字号。 */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-xs border border-line",
        "bg-surface px-1 font-mono text-[10.5px] leading-none text-ink-3",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** 侧栏/设置页的分区标题。中文在小字号下会糊，所以不做大写变形、只掉一档色的字重。 */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-2 pb-1.5 pt-3.5 text-[12px] font-semibold text-ink-3", className)}>{children}</div>;
}

const badgeVariants = {
  neutral: "border-line bg-surface-2 text-ink-3",
  accent: "border-accent-line bg-accent-tint text-accent",
  ok: "border-ok/30 bg-ok/10 text-ok",
  warn: "border-warn/30 bg-warn/10 text-warn",
  danger: "border-danger/30 bg-danger/10 text-danger",
} as const;

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof badgeVariants;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[18px] items-center rounded-full border px-1.5 text-[11px] font-medium",
        badgeVariants[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** 空态：图标 + 一句主文案 + 可选副文案和动作。 */
export function Empty({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      {icon ? <div className="text-ink-3/70">{icon}</div> : null}
      <div className="text-[13px] text-ink-2">{title}</div>
      {hint ? <div className="max-w-[280px] text-[12px] leading-relaxed text-ink-3">{hint}</div> : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
