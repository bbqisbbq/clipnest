import { memo, useEffect, useMemo, useRef, useState } from "react";
import { marked } from "marked";
import { ChevronDown } from "lucide-react";
import type { Entry } from "../../lib/api";
import { resolveImages } from "../../lib/images";
import { cn } from "../../lib/utils";
import ContextMenu, { type MenuItem } from "../../ui/context-menu";

// 时间线里的一条内容卡片：正文（Markdown → HTML，图片换成真 src）、元信息、操作按钮。
// 折叠遮罩的测量也在这里，因为"有没有溢出"是卡片自己的布局事实。
//
// 性能：一次可能挂几十张卡片，搜索框敲一个字就会重渲染整棵树。所以 marked.parse 走
// useMemo，组件本身 memo（只比 entry 引用、展开态、图片缓存 —— 上层每次新建的箭头函数
// 不参与比较）。

const ACTION_LABEL: Record<string, string> = { clipboard: "剪贴板", snippet: "片段" };

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function sourceLabel(e: Entry): string {
  if (e.source === "clipboard") return e.sourceApp ? `来自 ${e.sourceApp}` : "来自剪贴板";
  if (e.source === "import") return "导入";
  return "";
}

export type EntryCardProps = {
  entry: Entry;
  expanded: boolean;
  imgCache: Record<string, string>;
  onToggleExpand: () => void;
  onEdit: () => void;
  onImage: (src: string) => void;
  onTogglePin: () => void;
  onToggleArchive: () => void;
  onToggleClipboard: () => void;
  onSnippet: () => void;
  onDelete: () => void;
  /** 右键菜单条目：由上层拼（只有它拿得到全部操作与通知） */
  buildMenu?: (entry: Entry) => MenuItem[];
};

function EntryCard(props: EntryCardProps) {
  const { entry: e, expanded, imgCache } = props;
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  const collected = e.source === "clipboard";
  const inClipboard = (e.actions ?? []).includes("clipboard");

  const html = useMemo(() => {
    const raw = marked.parse(e.content, { async: false }) as string;
    // 卡片上方已经有一行标题了：自动派生时正文里那个 H1 就是同一句话，
    // 再渲染一遍等于标题显示两次。只在"标题是自动来的"时摘掉。
    const deduped = e.titleSource === "auto" && e.title ? raw.replace(/<h1[^>]*>[\s\S]*?<\/h1>\s*/, "") : raw;
    return resolveImages(deduped, imgCache);
  }, [e.content, e.title, e.titleSource, imgCache]);

  // 文件引用：原文件被移动/删除后后端会置 exists=false（每 3 分钟扫一次）
  const missingFiles = (e.files ?? []).filter((f) => !f.exists);
  const missingLabel = missingFiles.length ? `${missingFiles.length}/${e.files?.length ?? 0} 项已失效` : "";

  // 单击 = 展开/收起，双击 = 打开编辑器。单击延迟 180ms，否则双击的第一次点击
  // 已经把卡片折起来了（一开一合，看着像闪了一下）。
  const clickTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (clickTimer.current) window.clearTimeout(clickTimer.current);
    },
    [],
  );

  // 折叠遮罩只在内容真的被裁掉时才显示（短文本/小图不该被渐变压暗）。
  // 图片是异步换进来的（data URL 高度后到），所以除 ResizeObserver 还听 img.load
  // 与窗口 resize；只在折叠态测量。
  const bodyRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || expanded) return;
    const measure = () => setOverflows(el.scrollHeight - el.clientHeight > 8);
    measure();
    const imgs = Array.from(el.querySelectorAll("img"));
    imgs.forEach((img) => img.addEventListener("load", measure));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      imgs.forEach((img) => img.removeEventListener("load", measure));
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [expanded, html]);

  const folded = !expanded && overflows;

  const handleClick = () => {
    if (clickTimer.current) return;
    clickTimer.current = window.setTimeout(() => {
      clickTimer.current = null;
      if (expanded || overflows) props.onToggleExpand();
    }, 180);
  };

  const handleDoubleClick = () => {
    if (clickTimer.current) {
      window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    props.onEdit();
  };

  const linkBtn =
    "transition-colors hover:text-accent disabled:pointer-events-none disabled:opacity-40";
  const onLink = (fn: () => void) => (ev: React.MouseEvent) => {
    ev.stopPropagation();
    fn();
  };

  return (
    <article
      data-entry-id={e.id}
      tabIndex={0}
      role="article"
      aria-label={e.title || e.content.slice(0, 60) || "条目"}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onContextMenu={(ev) => {
        if (!props.buildMenu) return;
        ev.preventDefault();
        ev.stopPropagation();
        setMenu({ x: ev.clientX, y: ev.clientY });
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
          ev.preventDefault();
          ev.stopPropagation();
          props.onEdit();
          return;
        }
        if (ev.key === "Enter") {
          ev.preventDefault();
          props.onToggleExpand();
          return;
        }
        if (ev.key === "Delete" || ev.key === "Backspace") {
          ev.preventDefault();
          props.onDelete();
        }
      }}
      title={
        expanded
          ? "点击收起 · 双击编辑 · 右键更多"
          : overflows
            ? "点击展开全文 · 双击编辑 · 右键更多"
            : "双击编辑 · 右键更多"
      }
      className={cn(
        "group mb-2.5 cursor-pointer rounded-md border border-line-soft px-4 py-[13px]",
        "shadow-[0_1px_0_rgba(0,0,0,0.12)] transition-[border-color,box-shadow,transform] duration-150",
        "hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-line",
        collected ? "bg-surface-2" : "bg-surface",
        e.pinned && "shadow-[inset_2px_0_0_var(--accent)]",
      )}
    >
      {e.title ? <h3 className="mb-1.5 text-[13px] font-semibold tracking-[0.02em] text-accent">{e.title}</h3> : null}

      <div
        ref={bodyRef}
        onClick={(ev) => {
          const t = ev.target as HTMLElement;
          if (t.tagName === "IMG") {
            ev.stopPropagation();
            // 图片卡片整张就是图：折叠时先展开看全图，已展开再点才进大图
            if (e.kind === "image" && folded) {
              props.onToggleExpand();
              return;
            }
            props.onImage((t as HTMLImageElement).src);
          }
        }}
        className={cn(
          "md relative overflow-hidden",
          // 正文按行数折叠；图片是一整块，给高一点才看得出是哪张图
          folded ? (e.kind === "image" ? "max-h-[10em]" : "max-h-[7.2em]") : "max-h-none",
          collected && "text-ink-2",
        )}
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {/* 底部渐隐：只在真的被裁掉时出现 */}
      {folded ? (
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none -mt-[2.4em] h-[2.4em] relative",
            collected
              ? "bg-gradient-to-b from-transparent to-surface-2"
              : "bg-gradient-to-b from-transparent to-surface",
          )}
        />
      ) : null}

      {/* 折叠与否的显式出口：只靠渐变用户看不出来还能点开 */}
      {overflows ? (
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            props.onToggleExpand();
          }}
          className={cn(
            "ml-auto mt-1.5 flex items-center gap-1 rounded-xs border px-2 py-0.5 text-[11px] transition-colors",
            expanded
              ? "border-line-soft text-ink-3 hover:text-ink-2"
              : "border-line text-ink-2 hover:border-accent-line hover:bg-accent-tint hover:text-accent",
          )}
        >
          {expanded ? "收起" : "展开全文"}
          <ChevronDown className={cn("size-3 transition-transform", expanded && "rotate-180")} />
        </button>
      ) : null}

      <footer className="mt-2.5 flex flex-wrap items-center gap-2.5 text-[12px] text-ink-3">
        <span className="tabular-nums">{timeLabel(e.createdAt)}</span>
        {e.todoOpen ? (
          <span className="text-warn" title="还有未完成的任务行">
            {e.todoTotal ? `${(e.todoTotal ?? 0) - (e.todoOpen ?? 0)}/${e.todoTotal}` : ""} 待办
          </span>
        ) : null}
        {(e.actions ?? []).map((a) => (
          <span key={a} className="rounded-xs border border-line px-1.5 text-[11px]">
            {ACTION_LABEL[a] ?? a}
          </span>
        ))}
        {(e.tags ?? []).map((t) => (
          <span key={t} className="text-[12px] text-accent">
            #{t}
          </span>
        ))}
        {e.triggerKey ? (
          <span className="rounded-xs bg-accent-tint px-1.5 font-mono text-[11px] text-accent">{e.triggerKey}</span>
        ) : null}
        {e.ocrState === "done" && e.ocrText ? (
          <span className="text-[11px] text-ink-3" title={`图片里识别出 ${e.ocrText.length} 个字，可以直接搜到`}>
            OCR {e.ocrText.length} 字
          </span>
        ) : e.ocrState === "pending" ? (
          <span className="text-[11px] text-ink-3/80" title="正在识别图里的文字">
            识别中…
          </span>
        ) : null}
        {missingLabel ? (
          <span className="rounded-xs bg-warn/12 px-1.5 text-[11px] text-warn" title={missingFiles.map((f) => f.path).join("\n")}>
            {missingLabel}
          </span>
        ) : null}
        {collected ? <span>{sourceLabel(e)}</span> : null}

        {/* 操作只在悬停/聚焦/当前卡出现，避免每张卡都挂一排按钮 */}
        <span className="ml-auto flex gap-2.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
          <button type="button" className={linkBtn} onClick={onLink(props.onEdit)}>
            编辑
          </button>
          <button type="button" className={cn(linkBtn, e.pinned && "text-accent")} onClick={onLink(props.onTogglePin)}>
            {e.pinned ? "取消置顶" : "置顶"}
          </button>
          <button type="button" className={linkBtn} onClick={onLink(props.onSnippet)}>
            {e.triggerKey ? "取消片段" : "设为片段"}
          </button>
          <button
            type="button"
            className={cn(linkBtn, inClipboard && "text-accent")}
            onClick={onLink(props.onToggleClipboard)}
            title="有这项能力才会出现在快速粘贴列表里"
          >
            {inClipboard ? "移出粘贴列表" : "加入粘贴列表"}
          </button>
          <button type="button" className={linkBtn} onClick={onLink(props.onToggleArchive)}>
            {e.archived ? "恢复" : "归档"}
          </button>
          <button type="button" className={cn(linkBtn, "hover:!text-danger")} onClick={onLink(props.onDelete)}>
            删除
          </button>
        </span>
      </footer>

      {menu && props.buildMenu ? (
        <ContextMenu x={menu.x} y={menu.y} items={props.buildMenu(e)} onClose={() => setMenu(null)} />
      ) : null}
    </article>
  );
}

// 只比"内容是否变"：上层每次渲染都新建回调，比进去等于白 memo。
export default memo(EntryCard, (a, b) => a.entry === b.entry && a.expanded === b.expanded && a.imgCache === b.imgCache);
