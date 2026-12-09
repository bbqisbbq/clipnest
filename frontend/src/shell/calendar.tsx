import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ClipService, type EntryQuery } from "../lib/api";
import { dayKey, monthKey, today } from "../lib/dates";
import { cn } from "../lib/utils";

// 日历：月视图，有内容的日子显示热度点，点某天 = 只看那天。
// 它是统一时间线的"导航器"——不需要滚一条无限长的列表。
//
// 圆点必须跟当前筛选器一致：以前这里只按"全库"统计，于是选了「片段/图片/置顶」
// 之后日历照样画点，点进去却一条都没有，看着像日期筛选坏了。

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export default function Calendar({
  selectedDay,
  onPickDay,
  query,
  liveSignal = 0,
}: {
  selectedDay: string;
  onPickDay: (day: string) => void;
  query: EntryQuery;
  /** 内容是"活的"：采集/保存/删除/同步之后这个数变，热度点跟着重算 */
  liveSignal?: number;
}) {
  const [cursor, setCursor] = useState(() => new Date());
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);

  const month = monthKey(cursor);
  // 查询对象每次渲染都是新引用，用序列化值做依赖才不会无限重载
  const queryKey = JSON.stringify(query ?? {});

  const load = useCallback(
    async (m: string) => {
      setLoading(true);
      try {
        const list = (await ClipService.GetEntryCalendar(m, JSON.parse(queryKey) as EntryQuery)) ?? [];
        const map: Record<string, number> = {};
        for (const d of list) map[d.day] = d.count;
        setCounts(map);
      } catch {
        setCounts({});
      } finally {
        setLoading(false);
      }
    },
    [queryKey],
  );

  // liveSignal：内容变了就重算本月热度点（以前漏了这一条，今天复制的东西
  // 不会让日历上的点变深）
  useEffect(() => {
    void load(month);
  }, [month, load, liveSignal]);

  // 网格：周一开头，补齐前后空位
  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7; // JS 里周日=0，转成周一=0
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const out: Array<{ key: string; day: number } | null> = [];
    for (let i = 0; i < lead; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      out.push({ key: dayKey(new Date(cursor.getFullYear(), cursor.getMonth(), d)), day: d });
    }
    return out;
  }, [cursor]);

  const todayStr = today();
  const maxCount = useMemo(() => Math.max(1, ...Object.values(counts)), [counts]);
  const shiftMonth = (delta: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));

  return (
    <div className="px-1 pb-1">
      <div className="mb-1 flex items-center gap-1">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          title="上个月"
          className="grid size-6 place-items-center rounded-xs text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ChevronLeft className="size-3.5" />
        </button>
        <span className="flex-1 text-center text-[12px] tabular-nums text-ink-2">
          {cursor.getFullYear()} 年 {cursor.getMonth() + 1} 月
          {loading ? " …" : ""}
        </span>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          title="下个月"
          className="grid size-6 place-items-center rounded-xs text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ChevronRight className="size-3.5" />
        </button>
        <button
          type="button"
          title="回到今天"
          onClick={() => {
            setCursor(new Date());
            onPickDay(selectedDay === todayStr ? "" : todayStr);
          }}
          className="rounded-xs border border-line px-1.5 py-0.5 text-[11px] text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
        >
          今天
        </button>
      </div>

      <div className="grid grid-cols-7 gap-px">
        {WEEKDAYS.map((w) => (
          <span key={w} className="grid h-5 place-items-center text-[10.5px] text-ink-3/80">
            {w}
          </span>
        ))}
        {cells.map((cell, i) => {
          if (!cell) return <span key={`pad-${i}`} aria-hidden="true" />;
          const n = counts[cell.key] ?? 0;
          const isToday = cell.key === todayStr;
          const isActive = cell.key === selectedDay;
          return (
            <button
              key={cell.key}
              type="button"
              title={`${cell.key}：${n} 条`}
              onClick={() => onPickDay(isActive ? "" : cell.key)}
              className={cn(
                "relative grid h-7 place-items-center rounded-xs text-[11.5px] tabular-nums transition-colors",
                isActive
                  ? "bg-accent text-on-accent"
                  : isToday
                    ? "bg-accent-tint text-accent"
                    : "text-ink-2 hover:bg-surface-2 hover:text-ink",
              )}
            >
              {cell.day}
              {n > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute bottom-[3px] left-1/2 size-[3px] -translate-x-1/2 rounded-full",
                    isActive ? "bg-on-accent/80" : "bg-accent",
                  )}
                  style={{ opacity: isActive ? 0.9 : 0.35 + 0.65 * (n / maxCount) }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {selectedDay ? (
        <button
          type="button"
          onClick={() => onPickDay("")}
          className="mt-1.5 flex w-full items-center justify-center gap-1 truncate whitespace-nowrap rounded-xs border border-line-soft px-1.5 py-1 text-[10.5px] text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
        >
          清除日期筛选（{selectedDay}）
        </button>
      ) : null}
    </div>
  );
}
