import { type ReactNode, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "../lib/utils";

/** 悬停提示。纯 CSS 做延迟（300ms 才出现），不占渲染循环。 */
export function Tooltip({
  label,
  side = "bottom",
  children,
}: {
  label: ReactNode;
  side?: "bottom" | "top" | "right";
  children: ReactNode;
}) {
  const pos =
    side === "top"
      ? "bottom-full mb-1.5 left-1/2 -translate-x-1/2"
      : side === "right"
        ? "left-full ml-2 top-1/2 -translate-y-1/2"
        : "top-full mt-1.5 left-1/2 -translate-x-1/2";
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 max-w-[240px] whitespace-nowrap rounded-xs border border-line",
          "bg-surface-3 px-1.5 py-1 text-[11px] text-ink-2 opacity-0 shadow-lg",
          "transition-[opacity,transform] duration-120 group-hover/tt:opacity-100",
          "delay-0 group-hover/tt:delay-300",
          pos,
        )}
      >
        {label}
      </span>
    </span>
  );
}

/**
 * 锚定浮层：点外面 / 按 Esc / 可选 hover 离开都关闭。
 * 现在只给侧栏 ⋯ 菜单用；以后右键菜单、选择器都走这一个（附在触发元素旁，不 portal）。
 */
export function Popover({
  open,
  onClose,
  anchor,
  align = "left",
  closeOnMouseLeave = false,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  anchor: ReactNode;
  align?: "left" | "right";
  closeOnMouseLeave?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => {
      if (root.current && !root.current.contains(ev.target as Node)) onClose();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <div ref={root} className="relative">
      {anchor}
      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -2, scale: 0.99 }}
            transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
            onMouseLeave={closeOnMouseLeave ? onClose : undefined}
            className={cn(
              "absolute z-50 mt-1 min-w-[168px] overflow-hidden rounded-sm border border-line",
              "bg-surface-3 p-1 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.65)]",
              align === "right" ? "right-0" : "left-0",
              className,
            )}
          >
            {children}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function MenuItem({
  children,
  onClick,
  danger,
  selected,
}: {
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  selected?: boolean;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-left text-[12.5px] transition-colors",
        danger ? "text-danger hover:bg-danger/12" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
        selected && "text-accent",
      )}
    >
      {children}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-line-soft" />;
}
