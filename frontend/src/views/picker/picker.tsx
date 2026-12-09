import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  CheckSquare,
  Code2,
  FileText,
  Image as ImageIcon,
  Link2,
  Search,
  Pin,
  Trash2,
  Type,
} from "lucide-react";
import { Events } from "../../lib/runtime";
import { ClipService, EventNames, type Entry, type Snippet } from "../../lib/api";
import { useSettingsTheme } from "../../hooks/useTheme";
import { useMinuteTick } from "../../hooks/useClock";
import { formatBytes, formatRelative } from "../../lib/format";
import { entryClipboardPayload } from "../../lib/entryClipboard";
import { cn } from "../../lib/utils";

// 快速粘贴窗（Ctrl+Shift+V）：光标处弹出，键盘挑一条直接粘进原窗口。
//
// 这个窗口是热路径，设计约束与主窗不同：
//   · 不做入场动画、不引 motion/sonner/cmdk —— 冷建窗预算 190–210ms（验牌实测），
//     多 1kb 解析就是几十毫秒的手感；
//   · 列表最新的在最上面（tail:true 给的是正序，这里整体倒过来）；
//   · 数字 1–9 直选只在没输入关键词时生效，否则搜 "2026" 会误粘第 2 条。

const SNIPPET_LABEL: Record<string, string> = {
  text: "文本",
  password: "密码",
  image: "图片",
  file: "文件",
  url: "网址",
  app: "程序",
  command: "命令",
  html: "富文本",
};

const SNIPPET_ACTION: Record<string, string> = {
  text: "粘贴",
  password: "粘贴",
  image: "粘贴图片",
  file: "复制文件",
  url: "打开",
  app: "启动",
  command: "执行",
};

type Row = { kind: "entry"; entry: Entry } | { kind: "snippet"; snippet: Snippet };
type RowAction = "pin" | "archive" | "delete";

/** 正文里的图片引用 `![](memoimg:ab12…)`：列表预览里要抹掉，别把令牌怼到脸上 */
const MEMO_IMG_INLINE = /!\[[^\]]*\]\(memoimg:[0-9a-f]{6,64}\)/g;

function previewText(entry: Entry): string {
  const stripped = (entry.content || "")
    .replace(MEMO_IMG_INLINE, "")
    .replace(/memoimg:[0-9a-f]{6,64}/g, "")
    .trim();
  if (stripped) return stripped;
  const hasImage = entry.kind === "image" || (entry.content || "").includes("memoimg:");
  if (!hasImage) return "（空）";
  const dims = entry.width && entry.height ? ` ${entry.width}×${entry.height}` : "";
  const ocr = (entry.ocrText ?? "").replace(/\s+/g, " ").trim();
  return `图片${dims}${ocr ? ` · ${ocr.slice(0, 30)}` : ""}`;
}

function wantsThumb(kind: string, body: string): boolean {
  return kind === "image" || body.includes("memoimg:");
}

const KIND_ICON: Record<string, React.ReactNode> = {
  text: <Type className="size-3.5" />,
  link: <Link2 className="size-3.5" />,
  image: <ImageIcon className="size-3.5" />,
  code: <Code2 className="size-3.5" />,
  files: <FileText className="size-3.5" />,
  file: <FileText className="size-3.5" />,
  todo: <CheckSquare className="size-3.5" />,
};

export default function Picker() {
  // 常驻窗口：不订阅设置就永远停在启动时那套配色
  useSettingsTheme();
  // 行尾"刚刚 / 3 分钟前"是渲染时算的，一分钟一 tick 让它自己改口
  useMinuteTick();

  const [items, setItems] = useState<Entry[]>([]);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState("");
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [snippetTick, setSnippetTick] = useState(0);
  const [acting, setActing] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // "--" 前缀切到片段模式（和 eTool 的 -- 搜索一致）
  const snippetMode = query.startsWith("--");
  const snippetQuery = snippetMode ? query.slice(2).trim() : "";

  const rows: Row[] = useMemo(() => {
    if (snippetMode) return snippets.map((snippet) => ({ kind: "snippet", snippet }));
    return items.map((entry) => ({ kind: "entry", entry }));
  }, [snippetMode, snippets, items]);

  const loadItems = useCallback(async () => {
    try {
      const list = await ClipService.GetEntries({ action: "clipboard", limit: 60, tail: true } as never);
      // 后端给的是"最新 60 条正序"（时间线要贴底）；这个窗是往下读的列表，
      // 所以整体倒过来 —— 最新的必须在最上面。
      const next = [...(list ?? [])].reverse();
      setItems(next);
      setActive((i) => Math.min(Math.max(0, i), Math.max(0, next.length - 1)));
    } catch (err) {
      setStatus(`读取失败：${String(err)}`);
    }
  }, []);

  useEffect(() => {
    void loadItems();
    const offs = [
      Events.On(EventNames.ClipNew, () => void loadItems()),
      Events.On(EventNames.ClipUpdated, () => void loadItems()),
      Events.On(EventNames.PickerOpened, () => {
        setQuery("");
        setActive(0);
        setStatus("");
        void loadItems();
      }),
      // 粘贴失败发生在窗口已经藏起来之后：不在这里显示，用户只会觉得"回车没反应"
      Events.On(EventNames.PickerPasteFailed, (ev) => setStatus(`粘贴失败：${String(ev.data ?? "")}`)),
    ];
    inputRef.current?.focus();
    return () => offs.forEach((off) => off());
  }, [loadItems]);

  // 上下键移动时把选中行滚进视口（否则选到第 10 条以后就是盲选）
  useEffect(() => {
    const host = listRef.current;
    if (!host) return;
    host.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, rows.length]);

  // 片段查询（80ms 防抖；tick 用于动作后手动刷新）
  useEffect(() => {
    if (!snippetMode) {
      setSnippets([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const list = await ClipService.PickerSnippets(snippetQuery, 30);
          if (alive) {
            setSnippets(list ?? []);
            setActive(0);
          }
        } catch (err) {
          if (alive) setStatus(`片段读取失败：${String(err)}`);
        }
      })();
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [snippetMode, snippetQuery, snippetTick]);

  // 缩略图：只取靠前的若干行，一次并发拉完再合并进 state（别一行一个 setState）。
  // 走 GetEntryThumb（后端缩到 128px）：GetImageData 那种原图一张 4K 就是十几 MB。
  const THUMB_ROWS = 30;
  useEffect(() => {
    const wanted: string[] = [];
    for (const row of rows.slice(0, THUMB_ROWS)) {
      const id = row.kind === "entry" ? row.entry.id : row.snippet.id;
      const body = row.kind === "entry" ? row.entry.content : row.snippet.body;
      const kind = row.kind === "entry" ? row.entry.kind : row.snippet.kind;
      if (thumbs[id] || !wantsThumb(kind, body)) continue;
      wanted.push(id);
    }
    if (wanted.length === 0) return;
    let alive = true;
    void (async () => {
      const got = await Promise.all(
        wanted.map(async (id) => {
          try {
            const url = await ClipService.GetEntryThumb(id);
            return url ? ([id, url] as const) : null;
          } catch {
            return null; // 解不开的格式（老数据里的 bmp/webp）就当没有缩略图
          }
        }),
      );
      if (!alive) return;
      setThumbs((prev) => {
        const next = { ...prev };
        for (const item of got) if (item) next[item[0]] = item[1];
        return next;
      });
    })();
    return () => {
      alive = false;
    };
  }, [rows, thumbs]);

  const pick = useCallback(async (row: Row | undefined, paste: boolean) => {
    if (!row) return;
    try {
      // 条目要先渲染成 HTML 再交给 Go：图文混排只有这样图才能跟着过去
      const payload = row.kind === "entry" ? entryClipboardPayload(row.entry.content) : null;
      const msg =
        row.kind === "snippet"
          ? await ClipService.PickSnippet(row.snippet.id, paste)
          : await ClipService.PickEntry(row.entry.id, paste, payload?.html ?? "", payload?.plain ?? "");
      if (msg) setStatus(msg);
    } catch (err) {
      setStatus(`失败：${String(err)}`);
    }
  }, []);

  // 行内管理：置顶 / 归档 / 删除。列表原地刷新，弹窗不关、不粘贴。
  const act = useCallback(
    async (row: Row | undefined, action: RowAction) => {
      if (!row) return;
      const id = row.kind === "snippet" ? row.snippet.id : row.entry.id;
      const entry = row.kind === "entry" ? row.entry : null;
      setActing(id);
      try {
        if (action === "delete") {
          await ClipService.DeleteEntry(id);
          setStatus("已删除");
        } else if (action === "pin") {
          const next = !(entry?.pinned ?? false);
          await ClipService.SetEntryPinned(id, next);
          setStatus(next ? "已置顶" : "已取消置顶");
        } else {
          const next = !(entry?.archived ?? false);
          await ClipService.SetEntryArchived(id, next);
          setStatus(next ? "已归档" : "已恢复");
        }
        setThumbs((prev) => {
          if (!(id in prev)) return prev;
          const { [id]: _drop, ...rest } = prev;
          return rest;
        });
        await loadItems();
        if (snippetMode) setSnippetTick((n) => n + 1);
      } catch (err) {
        setStatus(`操作失败：${String(err)}`);
      } finally {
        setActing("");
      }
    },
    [loadItems, snippetMode],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void ClipService.HidePicker();
        return;
      }
      if (e.key === "ArrowDown" || (e.ctrlKey && e.key.toLowerCase() === "n")) {
        e.preventDefault();
        setActive((i) => Math.min(rows.length - 1, i + 1));
        return;
      }
      if (e.key === "ArrowUp" || (e.ctrlKey && e.key.toLowerCase() === "p")) {
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        return;
      }
      // 行内管理：Alt+P 置顶 / Alt+A 归档 / Ctrl+Del 删除
      // （删除必须带 Ctrl：搜索框一直有焦点，裸 Del 是删字符）
      if (e.altKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        void act(rows[active], "pin");
        return;
      }
      if (e.altKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        void act(rows[active], "archive");
        return;
      }
      if (e.ctrlKey && e.key === "Delete") {
        e.preventDefault();
        void act(rows[active], "delete");
        return;
      }
      // 数字直选：只在没输入关键词时生效
      if (query === "" && /^[1-9]$/.test(e.key) && !e.altKey && !e.metaKey) {
        const idx = Number(e.key) - 1;
        if (idx < rows.length) {
          e.preventDefault();
          setActive(idx);
          void pick(rows[idx], !e.ctrlKey);
        }
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        void pick(rows[active], !e.ctrlKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, active, pick, act, query]);

  const rowActions = (row: Row) => {
    const entry = row.kind === "entry" ? row.entry : null;
    const id = row.kind === "snippet" ? row.snippet.id : row.entry.id;
    const busy = acting === id;
    const btn =
      "grid size-5 place-items-center rounded-xs text-ink-3 transition-colors hover:bg-surface-3 hover:text-ink disabled:opacity-40";
    return (
      <span className="flex shrink-0 items-center gap-0.5" onMouseDown={(e) => e.stopPropagation()}>
        {snippetMode ? null : (
          <button
            type="button"
            className={cn(btn, entry?.pinned && "text-accent")}
            title={entry?.pinned ? "取消置顶（Alt+P）" : "置顶（Alt+P）"}
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              void act(row, "pin");
            }}
          >
            <Pin className={cn("size-3", entry?.pinned && "fill-current")} />
          </button>
        )}
        {snippetMode ? null : (
          <button
            type="button"
            className={cn(btn, entry?.archived && "text-accent")}
            title={entry?.archived ? "取消归档（Alt+A）" : "归档（Alt+A）"}
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              void act(row, "archive");
            }}
          >
            <Archive className="size-3" />
          </button>
        )}
        <button
          type="button"
          className={cn(btn, "hover:!text-danger")}
          title="删除（Ctrl+Del）"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            void act(row, "delete");
          }}
        >
          <Trash2 className="size-3" />
        </button>
      </span>
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface" data-testid="picker">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-soft px-3">
        <Search className="size-3.5 shrink-0 text-ink-3" />
        <input
          ref={inputRef}
          value={query}
          placeholder="搜索历史，输入 -- 搜索片段…"
          autoFocus
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          className="w-full bg-transparent text-[13px] text-ink placeholder:text-ink-3 focus:outline-none"
        />
        <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-ink-3">{rows.length}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5" ref={listRef} data-testid="picker-list">
        {rows.length === 0 ? (
          <div className="px-3 py-10 text-center text-[12.5px] text-ink-3">
            {snippetMode ? "没有匹配的片段" : query ? "没有匹配的记录" : "还没有记录"}
          </div>
        ) : (
          rows.map((row, index) => {
            const activeRow = index === active;
            const base = cn(
              "flex h-11 cursor-default items-center gap-2 rounded-sm px-1.5 transition-colors",
              activeRow ? "bg-surface-3 shadow-[inset_0_0_0_1px_var(--color-line-soft)]" : "hover:bg-surface-2",
            );

            if (row.kind === "snippet") {
              const sp = row.snippet;
              const thumb = thumbs[sp.id];
              const masked = sp.kind === "password";
              const icon = KIND_ICON[sp.kind === "url" ? "link" : sp.kind === "image" ? "image" : "text"];
              return (
                <div
                  key={`s-${sp.id}`}
                  data-index={index}
                  className={base}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => void pick(row, true)}
                >
                  <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-xs bg-void/50 text-ink-3">
                    {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {sp.trigger ? (
                        <code className="shrink-0 rounded-xs bg-accent-tint px-1 font-mono text-[10.5px] text-accent">
                          {sp.trigger}
                        </code>
                      ) : null}
                      <span className={cn("truncate text-[12.5px]", activeRow ? "text-ink" : "text-ink-2")}>
                        {sp.title}
                      </span>
                    </span>
                    <span className="block truncate text-[10.5px] text-ink-3">
                      片段 · {SNIPPET_LABEL[sp.kind] ?? sp.kind}
                      {sp.group ? ` · ${sp.group}` : ""} · {masked ? "••••••" : sp.body.replace(/\s+/g, " ").slice(0, 48)}
                    </span>
                  </span>
                  {rowActions(row)}
                  {index < 9 ? (
                    <span className="grid size-4 shrink-0 place-items-center font-mono text-[10px] text-ink-3">
                      {index + 1}
                    </span>
                  ) : null}
                  {activeRow ? (
                    <kbd className="shrink-0 rounded-xs border border-line px-1 font-mono text-[10px] text-ink-2">
                      {SNIPPET_ACTION[sp.kind] ?? "执行"}
                    </kbd>
                  ) : null}
                </div>
              );
            }

            const item = row.entry;
            const thumb = thumbs[item.id];
            return (
              <div
                key={item.id}
                data-index={index}
                role="option"
                aria-selected={activeRow}
                className={base}
                onMouseEnter={() => setActive(index)}
                onClick={() => void pick(row, true)}
              >
                <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-xs bg-void/50 text-ink-3">
                  {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : KIND_ICON[item.kind] ?? KIND_ICON.text}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[12.5px]", activeRow ? "text-ink" : "text-ink-2")}>
                    {previewText(item)}
                  </span>
                  <span className="block truncate font-mono text-[10.5px] text-ink-3">
                    {item.sourceApp ? `${item.sourceApp} · ` : ""}
                    {/* 图片条目的正文只是个 memoimg: 令牌（37 B），拿它当体积是骗人的 */}
                    {item.kind === "image" ? "" : `${formatBytes((item.content || "").length)} · `}
                    {formatRelative(item.updatedAt)}
                  </span>
                </span>
                {rowActions(row)}
                {index < 9 ? (
                  <span className="grid size-4 shrink-0 place-items-center font-mono text-[10px] text-ink-3">
                    {index + 1}
                  </span>
                ) : null}
                {activeRow ? (
                  <kbd className="shrink-0 rounded-xs border border-line px-1 font-mono text-[10px] text-ink-2">↵</kbd>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2.5 border-t border-line-soft px-3 py-1.5 text-[10px] text-ink-3">
        {status ? (
          <span className="text-warn">{status}</span>
        ) : snippetMode ? (
          <>
            <span className="text-accent">片段模式</span>
            <span>↑↓ 选择</span>
            <span>↵ 执行</span>
            <span>Ctrl+↵ 仅复制</span>
            <span>Esc 关闭</span>
          </>
        ) : (
          <>
            <span>↑↓ 选择</span>
            <span>↵ 粘贴</span>
            <span>1–9 直选</span>
            <span>-- 搜片段</span>
            <span>Alt+P 置顶</span>
            <span>Alt+A 归档</span>
            <span>Ctrl+Del 删除</span>
          </>
        )}
      </div>
    </div>
  );
}
