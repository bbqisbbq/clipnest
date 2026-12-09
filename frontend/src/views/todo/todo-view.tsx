import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, CircleCheckBig, Undo2 } from "lucide-react";
import type { Entry, TodoRef } from "../../lib/api";
import { ClipService } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import { Empty } from "../../ui/kbd";

// 待办收集页：把"所有条目正文里的 - [ ]"摊平成一页。
//
// 三个约定（设计文档 1.7）：
//   · 勾选改的是条目正文里的那一个字符（后端 SetTodoDone），这里只做乐观更新；
//   · 点行文字跳到它所在的条目，不是弹窗；
//   · 已完成默认折叠 —— 这一页的目的是"还剩什么没做"。
//
// 视觉刻意比内容列表更"薄"：没有卡片、没有边框，一行一件事。

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = new Date();
  const sameDay =
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();
  return sameDay ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()}`;
}

const rowKey = (r: TodoRef) => `${r.entryId}:${r.item.key}`;

/** 行尾的出处：有标题用标题，没有就用正文首句 */
function sourceLabel(r: TodoRef): string {
  const name = (r.entryTitle || r.entryPreview || "").replace(/\s+/g, " ").trim();
  const short = name.length > 28 ? `${name.slice(0, 28)}…` : name;
  return `${short} · ${timeLabel(r.entryCreatedAt)}`;
}

export default function TodoView({
  onOpenEntry,
  onNotify,
  onChanged,
  onStartTask,
  liveSignal,
}: {
  onOpenEntry: (entry: Entry) => void;
  onNotify: (msg: string) => void;
  onChanged: () => void;
  onStartTask: () => void;
  liveSignal: number;
}) {
  const [rows, setRows] = useState<TodoRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState("");
  // 刚勾掉的那一条：给一个立刻反悔的机会
  const [lastDone, setLastDone] = useState<{ row: TodoRef; at: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const list = (await ClipService.GetTodos({} as never)) ?? [];
      setRows(list);
      setError("");
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 新条目可能带着新任务进来（复制了带 - [ ] 的文字、或同步拉到别人的）
  useEffect(() => {
    if (liveSignal === 0) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSignal]);

  const open = useMemo(() => rows.filter((r) => !r.item.done), [rows]);
  const done = useMemo(() => rows.filter((r) => r.item.done), [rows]);

  const toggle = useCallback(
    async (row: TodoRef) => {
      const key = rowKey(row);
      const nextDone = !row.item.done;
      const patch = (flag: boolean) =>
        setRows((prev) => prev.map((r) => (rowKey(r) === key ? { ...r, item: { ...r.item, done: flag } } : r)));

      patch(nextDone); // 乐观：先动界面，失败再回滚
      try {
        await ClipService.SetTodoDone(row.entryId, row.item.key, nextDone);
        onChanged();
        if (nextDone) {
          setLastDone({ row: { ...row, item: { ...row.item, done: nextDone } }, at: Date.now() });
          onNotify(`已完成：${row.item.text.slice(0, 24)}`);
        } else if (lastDone && rowKey(lastDone.row) === rowKey(row)) {
          setLastDone(null);
        }
      } catch (err) {
        patch(!nextDone);
        onNotify(`切换失败：${String(err)}`);
        void load();
      }
    },
    [lastDone, load, onChanged, onNotify],
  );

  // 「撤销」10 秒后自动收起（再久就成了常驻噪音）
  useEffect(() => {
    if (!lastDone) return;
    const t = window.setTimeout(() => setLastDone(null), 10_000);
    return () => window.clearTimeout(t);
  }, [lastDone]);

  const undoLast = useCallback(() => {
    if (!lastDone) return;
    void toggle(lastDone.row);
  }, [lastDone, toggle]);

  const jump = useCallback(
    async (row: TodoRef) => {
      try {
        onOpenEntry(await ClipService.GetEntry(row.entryId));
      } catch (err) {
        onNotify(`打开条目失败：${String(err)}`);
        void load();
      }
    },
    [load, onNotify, onOpenEntry],
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 items-baseline gap-3 border-b border-line-soft px-[var(--read-pad)] pb-3 pt-4">
        <h2 className="text-[14px] font-semibold text-ink">待办</h2>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-3">
          在任意条目里写{" "}
          <code className="rounded-xs bg-accent-tint px-1 py-px font-mono text-[12px] text-accent-2">
            - [ ] 一件事
          </code>
          ，就会出现在这里；勾选改的是那行正文。
        </span>
        <span className="shrink-0 text-[11.5px] tabular-nums text-ink-3">
          {open.length} 未完成{done.length ? ` · ${done.length} 已完成` : ""}
        </span>
        {lastDone ? (
          <span className="flex shrink-0 items-center gap-1.5 rounded-sm border border-ok/30 bg-ok/10 px-1.5 py-0.5 text-[11.5px] text-ok">
            已勾掉「{lastDone.row.item.text.slice(0, 18)}」
            <button
              type="button"
              onClick={undoLast}
              className="inline-flex items-center gap-0.5 font-medium underline-offset-2 hover:underline"
            >
              <Undo2 className="size-3" />
              撤销
            </button>
          </span>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--read-pad)] pb-8 pt-3">
        {loading ? <p className="py-6 text-[12.5px] text-ink-3">正在读…</p> : null}

        {!loading && rows.length === 0 ? (
          <Empty
            icon={<CircleCheckBig className="size-6" />}
            title="还没有任何待办"
            hint="在底部「记一条」里写一行 - [ ] 买牛奶，它就会出现在这里。"
            action={
              <Button variant="primary" size="sm" onClick={onStartTask}>
                写一条待办
              </Button>
            }
          />
        ) : null}

        {open.length > 0 ? <TodoGroup rows={open} onToggle={toggle} onJump={jump} /> : null}

        {done.length > 0 ? (
          <section className="mt-2">
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              className="flex items-center gap-1.5 rounded-sm px-1 py-1.5 text-[12.5px] text-ink-3 transition-colors hover:text-ink-2"
            >
              {showDone ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              {showDone ? "收起" : "展开"}已完成（{done.length}）
            </button>
            {showDone ? <TodoGroup rows={done} onToggle={toggle} onJump={jump} done /> : null}
          </section>
        ) : null}

        {error ? <p className="mt-3 rounded-sm bg-danger/10 px-2 py-1.5 text-[12px] text-danger">{error}</p> : null}
      </div>
    </div>
  );
}

function TodoGroup({
  rows,
  onToggle,
  onJump,
  done,
}: {
  rows: TodoRef[];
  onToggle: (r: TodoRef) => void;
  onJump: (r: TodoRef) => void;
  done?: boolean;
}) {
  return (
    <section className={cn("flex flex-col", done && "opacity-70")}>
      {rows.map((row) => (
        <div
          key={rowKey(row)}
          className="group flex items-center gap-2.5 rounded-sm px-1 py-[3px] transition-colors hover:bg-surface-2"
        >
          <button
            type="button"
            role="checkbox"
            aria-checked={row.item.done}
            onClick={() => onToggle(row)}
            title={row.item.done ? "取消完成" : "标记完成"}
            className={cn(
              "grid size-4 shrink-0 place-items-center rounded-xs border transition-colors",
              row.item.done
                ? "border-ok/50 bg-ok/20 text-ok"
                : "border-line-strong text-transparent hover:border-accent hover:text-accent/60",
            )}
          >
            <CircleCheckBig className="size-3" strokeWidth={2.6} />
          </button>

          <button
            type="button"
            onClick={() => onJump(row)}
            title="打开它所在的条目"
            style={{ paddingLeft: `${row.item.indent * 14}px` }}
            className={cn(
              "min-w-0 flex-1 truncate text-left text-[13px] transition-colors",
              row.item.done ? "text-ink-3 line-through" : "text-ink-2 group-hover:text-ink",
            )}
          >
            {row.item.text}
          </button>

          <span className="shrink-0 truncate text-[11px] text-ink-3" title={row.entryPreview}>
            {sourceLabel(row)}
          </span>
        </div>
      ))}
    </section>
  );
}
