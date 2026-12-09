import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import Lightbox from "../../ui/lightbox";
import EntryCard from "./entry-card";
import { ClipService, type Entry, type EntryFilter, type EntryQuery } from "../../lib/api";
import { useEntries } from "../../hooks/useEntries";
import { usePrompt } from "../../components/Dialog";
import { useEntryImages } from "../../hooks/useEntryImages";
import { entryClipboardPayload } from "../../lib/entryClipboard";
import { entryMenuItems, type MenuItem } from "../../lib/entryMenu";
import { Kbd } from "../../ui/kbd";

// 统一内容视图：剪贴板采集、片段、手写备忘都在这里，靠属性区分。
//
// 交互约定：
//   点卡片   → 展开/收起（看全文）
//   双击卡片 → 右侧打开条目详情
//   键盘     → Tab 进卡片，Enter 展开，Ctrl+Enter 进详情，Delete 删除；Ctrl+F 到搜索框
//   点图片   → 大图
//
// 底部输入框不在这里：它是全局常驻组件（ComposerDock，挂在 App 上），
// 因为待办页、设置页也要在同一位置有它，而且草稿不能被卸载清空。

const SEARCH_DEBOUNCE_MS = 250;

type Props = {
  filter: EntryFilter;
  day: string;
  /** 全局输入框里的草稿：正文里的图片引用要提前焐热，保存瞬间才不会闪 */
  draftText: string;
  /** 输入框存下一条后 +1：重载列表并贴到底部 */
  reloadSignal: number;
  /** 后台采集/同步进来新条目时 +1：把新条目并进列表，但不重载、不跳位 */
  liveSignal: number;
  /** 别处删掉了一条（快速粘贴窗 / 同步拉到对端的删除） */
  removed?: { id: string; tick: number } | null;
  onNotify: (message: string) => void;
  onChanged: () => void;
  onOpenDetail: (entry: Entry) => void;
};

export default function Timeline({
  filter,
  day,
  draftText,
  reloadSignal,
  liveSignal,
  removed,
  onNotify,
  onChanged,
  onOpenDetail,
}: Props) {
  const [query, setQuery] = useState("");
  // 输入与真正查库的关键词分开：以前每敲一个字符就查一次库，
  // 顺带把整个时间线（几十上百张卡片）重渲染一遍。
  const [debounced, setDebounced] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const askForTrigger = usePrompt();

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [query]);

  const baseQuery = useMemo<EntryQuery>(() => {
    const q = { ...(filter.query ?? {}) } as EntryQuery;
    if (day) q.day = day;
    if (debounced) q.text = debounced;
    return q;
  }, [filter, day, debounced]);

  const { entries, grouped, hasMore, loading, loadingOlder, error, loadLatest, removeLocal, patchLocal, timelineRef, stickToBottom, onTimelineScroll } =
    useEntries(baseQuery, onNotify);

  // 需要图片的正文：正在写的草稿 + 已加载的条目
  const imageTexts = useMemo(() => [draftText, ...entries.map((e) => e.content)], [draftText, entries]);
  const { imgCache } = useEntryImages(imageTexts);

  // 全局输入框存下一条 → 重载一页并贴底（信号从 App 来，首次挂载读 0 不触发）
  useEffect(() => {
    if (reloadSignal === 0) return;
    stickToBottom.current = true;
    void loadLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadSignal]);

  // 后台来的新条目：并进列表，滚动位置不动
  useEffect(() => {
    if (liveSignal === 0) return;
    void loadLatest({ stick: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSignal]);

  // 别处删掉了一条：本地摘掉，不等整页重载
  useEffect(() => {
    if (removed?.id) removeLocal(removed.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [removed?.tick]);

  // Ctrl+F：把焦点交给搜索框
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "f") {
        ev.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- 卡片操作 ----------------------------------------------------------
  // 置顶/归档只改那一列：拿列表里的旧快照整行回写会把别处刚改的字段一起盖回去。

  const togglePin = useCallback(
    async (e: Entry) => {
      try {
        patchLocal(await ClipService.SetEntryPinned(e.id, !e.pinned));
        onChanged();
      } catch (err) {
        onNotify(`操作失败：${String(err)}`);
      }
    },
    [patchLocal, onChanged, onNotify],
  );

  const toggleArchive = useCallback(
    async (e: Entry) => {
      try {
        patchLocal(await ClipService.SetEntryArchived(e.id, !e.archived));
        onChanged();
      } catch (err) {
        onNotify(`操作失败：${String(err)}`);
      }
    },
    [patchLocal, onChanged, onNotify],
  );

  const remove = useCallback(
    async (e: Entry) => {
      try {
        await ClipService.DeleteEntry(e.id);
        removeLocal(e.id);
        onChanged();
        onNotify("已删除");
      } catch (err) {
        onNotify(`删除失败：${String(err)}`);
      }
    },
    [removeLocal, onChanged, onNotify],
  );

  const makeSnippet = useCallback(
    async (e: Entry) => {
      const trigger = await askForTrigger({
        message: "给这条设一个缩写（在任意输入框打它就会展开）",
        placeholder: "例如 addr-",
        initialValue: e.triggerKey ?? "",
        confirmLabel: "设为片段",
      });
      if (!trigger) return;
      try {
        patchLocal(await ClipService.PromoteToSnippet(e.id, trigger.trim()));
        onChanged();
        onNotify(`已设为片段：${trigger.trim()}`);
      } catch (err) {
        onNotify(`失败：${String(err)}`);
      }
    },
    [patchLocal, onChanged, onNotify, askForTrigger],
  );

  const dropSnippet = useCallback(
    async (e: Entry) => {
      try {
        patchLocal(await ClipService.DemoteFromSnippet(e.id));
        onChanged();
        onNotify("已取消片段");
      } catch (err) {
        onNotify(`失败：${String(err)}`);
      }
    },
    [patchLocal, onChanged, onNotify],
  );

  const toggleClipboard = useCallback(
    async (e: Entry) => {
      try {
        const fresh = await ClipService.GetEntry(e.id);
        const has = (fresh.actions ?? []).includes("clipboard");
        const next = has
          ? (fresh.actions ?? []).filter((a) => a !== "clipboard")
          : [...(fresh.actions ?? []), "clipboard"];
        patchLocal(await ClipService.SaveEntry({ ...fresh, actions: next }));
        onChanged();
        onNotify(has ? "已从粘贴列表移除" : "已加入粘贴列表");
      } catch (err) {
        onNotify(`操作失败：${String(err)}`);
      }
    },
    [patchLocal, onChanged, onNotify],
  );

  // ---- 右键菜单 ----------------------------------------------------------

  // 复制整条：图文混排走富文本（HTML+RTF），纯文字走纯文本 —— 和详情页同一口径
  const copyEntry = useCallback(
    async (e: Entry) => {
      try {
        const payload = entryClipboardPayload(e.content);
        await ClipService.CopyEntry(e.id, payload.html, payload.plain);
        onNotify("已复制到剪贴板");
      } catch (err) {
        onNotify(`复制失败：${String(err)}`);
      }
    },
    [onNotify],
  );

  // 图片 OCR：右键就能认，不用先开详情页。force=true 是"重新识别"
  const ocrEntry = useCallback(
    async (e: Entry, force: boolean) => {
      onNotify(force ? "正在重新识别图里的文字…" : "正在识别图里的文字…");
      try {
        const text = await ClipService.OcrEntry(e.id, force);
        patchLocal({ ...e, ocrText: text, ocrState: "done" });
        onNotify(text ? `识别完成：${text.length} 个字，已经能搜到了` : "这张图里没识别出文字");
        onChanged();
      } catch (err) {
        onNotify(`识别失败：${String(err)}`);
      }
    },
    [patchLocal, onChanged, onNotify],
  );

  const copyOcrText = useCallback(
    async (e: Entry) => {
      try {
        await ClipService.CopyPlainText(e.ocrText ?? "");
        onNotify("识别文字已复制");
      } catch (err) {
        onNotify(`复制失败：${String(err)}`);
      }
    },
    [onNotify],
  );

  const buildMenu = useCallback(
    (e: Entry): MenuItem[] =>
      entryMenuItems(e, {
        copy: () => void copyEntry(e),
        openDetail: () => onOpenDetail(e),
        togglePin: () => void togglePin(e),
        toggleClipboard: () => void toggleClipboard(e),
        toggleSnippet: () => void (e.triggerKey ? dropSnippet(e) : makeSnippet(e)),
        toggleArchive: () => void toggleArchive(e),
        remove: () => void remove(e),
        ocr: (force) => void ocrEntry(e, force),
        copyOcr: () => void copyOcrText(e),
      }),
    [copyEntry, copyOcrText, dropSnippet, makeSnippet, ocrEntry, onOpenDetail, remove, toggleArchive, toggleClipboard, togglePin],
  );

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line-soft px-[var(--read-pad)] pb-3 pt-3.5">
          <div className="group flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-sm border border-line bg-surface-2 px-2 transition-colors focus-within:border-accent-line">
            <Search className="size-3.5 shrink-0 text-ink-3" />
            <input
              ref={searchRef}
              data-testid="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  e.stopPropagation();
                  setQuery("");
                }
              }}
              placeholder="搜索内容（支持中文子串与语义）…"
              className="w-full bg-transparent text-[13px] text-ink placeholder:text-ink-3 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="shrink-0 text-ink-3 transition-colors hover:text-ink"
                title="清空"
              >
                <X className="size-3.5" />
              </button>
            ) : (
              <Kbd className="shrink-0">Ctrl F</Kbd>
            )}
          </div>
          <span data-testid="entry-count" className="shrink-0 whitespace-nowrap text-[12px] tabular-nums text-ink-3">
            {filter.name}
            {day ? ` · ${day}` : ""} · {entries.length}
            {hasMore ? "+" : ""} 条
          </span>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-[var(--read-pad)] pb-7" data-testid="timeline" ref={timelineRef} onScroll={onTimelineScroll}>
          {error ? (
            <p className="mt-3 rounded-sm bg-danger/10 px-2.5 py-2 text-[12.5px] text-danger">{error}</p>
          ) : null}
          {hasMore ? (
            <div className="py-2 text-center text-[11.5px] text-ink-3">{loadingOlder ? "正在加载更早的…" : "上滑加载更早"}</div>
          ) : null}

          {loading && entries.length === 0 ? (
            <p className="py-8 text-center text-[12.5px] text-ink-3">正在加载…</p>
          ) : grouped.length === 0 ? (
            <div className="py-14 text-center text-[12.5px] leading-relaxed text-ink-3">
              <p>
                {day ? `${day} ${filter.id === "all" ? "" : `· ${filter.name} `}还没有内容。` : `${filter.name}里还没有内容。`}
              </p>
              <p className="mt-1">换个筛选器、点日历换一天，或在下面写一句。</p>
            </div>
          ) : (
            grouped.map((g) => (
              <section key={g.key} className="mx-auto w-full max-w-[var(--read-w)] first:mt-2.5 mt-4">
                <div className="sticky top-0 z-10 bg-bg py-2.5 text-[12px] tracking-[0.04em] text-ink-3">{g.day}</div>
                {g.items.map((e) => (
                  <EntryCard
                    key={e.id}
                    entry={e}
                    expanded={expanded.has(e.id)}
                    imgCache={imgCache}
                    onToggleExpand={() => toggleExpand(e.id)}
                    onEdit={() => onOpenDetail(e)}
                    onImage={(src) => setLightbox(src)}
                    onTogglePin={() => void togglePin(e)}
                    onToggleArchive={() => void toggleArchive(e)}
                    onToggleClipboard={() => void toggleClipboard(e)}
                    onSnippet={() => void (e.triggerKey ? dropSnippet(e) : makeSnippet(e))}
                    onDelete={() => void remove(e)}
                    buildMenu={buildMenu}
                  />
                ))}
              </section>
            ))
          )}
        </div>
      </div>

      {lightbox ? <Lightbox src={lightbox} onClose={() => setLightbox(null)} /> : null}
    </div>
  );
}
