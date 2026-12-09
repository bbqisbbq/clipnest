import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { MenuItem } from "../lib/entryMenu";
import { cn } from "../lib/utils";

// 通用右键菜单（自绘，不用 Win32 菜单：无边框 UI 里弹系统菜单会露出方角/浅色底/系统字体）。
//
// 行为照 Windows 手感来：
//   · 点外面、按 Esc、滚动列表都关掉；
//   · 贴到窗口右边/下边自动翻转，不被裁掉；
//   · ↑↓ 移动高亮、Enter 执行，鼠标悬停跟键盘高亮联动；
//   · 危险项（删除）红色、放最后并单独分隔。
//
// 哪些操作对哪条内容有意义，全在 lib/entryMenu.ts（纯函数，可单独断言）；这里只管画和关。

export type { MenuItem };

const MENU_WIDTH = 208;
const EDGE = 8;

export default function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  /** 视口坐标（event.clientX / clientY） */
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [active, setActive] = useState(-1);

  // 打开后量一次真实高度：靠近底边就往上翻
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight;
    setPos({
      left: Math.max(EDGE, Math.min(x, window.innerWidth - MENU_WIDTH - EDGE)),
      top: y + h + EDGE > window.innerHeight ? Math.max(EDGE, y - h) : y,
    });
  }, [x, y]);

  useEffect(() => {
    const onDown = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) onClose();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
        return;
      }
      const usable = items.filter((it) => it.kind !== "separator") as Array<
        Extract<MenuItem, { kind?: "item" }>
      >;
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        setActive((i) => (i + 1) % usable.length);
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        setActive((i) => (i <= 0 ? usable.length - 1 : i - 1));
      } else if (ev.key === "Enter" && active >= 0) {
        ev.preventDefault();
        const it = usable[active];
        if (it && !it.disabled) {
          it.onClick();
          onClose();
        }
      }
    };
    const onScroll = () => onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [items, active, onClose]);

  let idx = -1;
  return (
    <motion.div
      ref={ref}
      role="menu"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.1, ease: [0.16, 1, 0.3, 1] }}
      style={{ left: pos.left, top: pos.top, width: MENU_WIDTH }}
      className="fixed z-[120] rounded-sm border border-line bg-surface-3 p-1 shadow-[0_20px_50px_-18px_rgba(0,0,0,0.75)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it) => {
        if (it.kind === "separator") {
          return <div key={it.id} className="my-1 h-px bg-line-soft" />;
        }
        idx += 1;
        const mine = idx;
        return (
          <button
            key={it.id}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onMouseEnter={() => setActive(mine)}
            onClick={() => {
              it.onClick();
              onClose();
            }}
            className={cn(
              "flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-left text-[12.5px] transition-colors",
              it.disabled && "pointer-events-none opacity-40",
              it.danger ? "text-danger" : "text-ink-2",
              active === mine && (it.danger ? "bg-danger/14" : "bg-surface-2"),
              active === mine && !it.danger && "text-ink",
            )}
          >
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.hint ? <span className="shrink-0 text-[10.5px] text-ink-3">{it.hint}</span> : null}
          </button>
        );
      })}
    </motion.div>
  );
}
