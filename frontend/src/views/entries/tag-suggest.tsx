import { createPortal } from "react-dom";
import { motion } from "motion/react";

// 输入框里打 `#` 时弹出的标签候选列表。
//
// 只画不判断：候选、高亮下标、屏幕坐标都由 MarkdownSurface 算好传进来。
// 挂到 body 上是刻意的 —— 编辑区在可滚动容器里，就地渲染会被裁掉。

export type TagSuggestAnchor = { left: number; top: number };

export default function TagSuggest({
  items,
  active,
  anchor,
  onPick,
  onActive,
}: {
  items: string[];
  active: number;
  anchor: TagSuggestAnchor;
  onPick: (tag: string) => void;
  onActive: (index: number) => void;
}) {
  if (items.length === 0) return null;
  return createPortal(
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.1, ease: [0.16, 1, 0.3, 1] }}
      style={{ left: anchor.left, top: anchor.top }}
      role="listbox"
      aria-label="已有标签"
      // 别把焦点从编辑器抢走：焦点一变选区（光标位置）就没了，替换也就落空
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-[150] w-[196px] overflow-hidden rounded-sm border border-line bg-surface-3 py-1 shadow-[0_18px_44px_-18px_rgba(0,0,0,0.75)]"
    >
      {items.map((tag, i) => (
        <div
          key={tag}
          role="option"
          aria-selected={i === active}
          onMouseEnter={() => onActive(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(tag);
          }}
          className={
            "flex h-7 cursor-default items-center gap-1 px-2 text-[12.5px] transition-colors " +
            (i === active ? "bg-accent-tint text-accent" : "text-ink-2 hover:bg-surface-2")
          }
        >
          <span className="text-ink-3">#</span>
          <span className="truncate">{tag}</span>
        </div>
      ))}
      <div className="mt-1 border-t border-line-soft px-2 pb-0.5 pt-1 text-[10.5px] text-ink-3">
        ↑↓ 选择 · Enter/Tab 插入 · Esc 关闭
      </div>
    </motion.div>,
    document.body,
  );
}
