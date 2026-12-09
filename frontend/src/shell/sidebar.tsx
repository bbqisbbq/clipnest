import { useState } from "react";
import {
  Archive,
  CircleCheckBig,
  Code2,
  Folder,
  Image as ImageIcon,
  Link2,
  MoreHorizontal,
  Pause,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Star,
  StickyNote,
  Type,
} from "lucide-react";
import type { EntryFilter } from "../lib/api";
import { cn } from "../lib/utils";
import { MenuItem, Popover, Tooltip } from "../ui/overlay";
import { SectionLabel } from "../ui/kbd";
import Calendar from "./calendar";

// 两级导航：一级是功能区（剪贴板 / 待办 / 设置），二级是内容筛选器。
// 「待办」是独立入口（数据是清单项不是条目），所以它和筛选器不同层：
// 只有真正在内容视图时，筛选器行才带选中态，否则会出现"两个同时点亮"。

export type FilterProps = {
  filters: EntryFilter[];
  activeFilterId: string;
  /** 启动时自动打开的筛选器 id（""=没设） */
  defaultFilterId: string;
  onSelectFilter: (f: EntryFilter) => void;
  selectedDay: string;
  onPickDay: (day: string) => void;
  onEditFilter: (f: EntryFilter) => void;
  onSetDefaultFilter: (f: EntryFilter) => void;
  entryStats: {
    manual: number;
    clipboard: number;
    snippets: number;
    total: number;
    pinned: number;
    archived: number;
    today: number;
    todoOpen: number;
    todoDone: number;
  } | null;
};

type Props = {
  view: "settings" | "entries" | "todo";
  capturing: boolean;
  syncActive: boolean;
  /** 内容变更信号：透给日历，让热度点跟着重算 */
  liveSignal: number;
  filterProps: FilterProps;
  onOpenSettings: () => void;
  onToggleCapture: () => void;
  onOpenTodos: () => void;
  onNewFilter: () => void;
  onDuplicateFilter: (f: EntryFilter) => void;
  onDeleteFilter: (f: EntryFilter) => void;
};

/** 筛选器图标名（存在 filter.icon 里）→ lucide 节点。名字是历史数据，别改。 */
function filterIcon(name: string) {
  const p = { className: "size-3.5 shrink-0", strokeWidth: 1.9 } as const;
  switch (name) {
    case "all":
      return <StickyNote {...p} />;
    case "snippet":
      return <Sparkles {...p} />;
    case "memo":
      return <Code2 {...p} />;
    case "pin":
      return <Pin {...p} />;
    case "todo":
      return <CircleCheckBig {...p} />;
    case "star":
      return <Star {...p} />;
    case "folder":
      return <Folder {...p} />;
    case "files":
      return <Archive {...p} />;
    case "image":
      return <ImageIcon {...p} />;
    case "text":
      return <Type {...p} />;
    case "link":
      return <Link2 {...p} />;
    case "search":
      return <Search {...p} />;
    default:
      return <Pin {...p} />;
  }
}

/** 内置筛选器的计数从 entryStats 取（"我的"=手写、"剪贴板"=采集…）。 */
function builtinCount(id: string, s: FilterProps["entryStats"]): number | null {
  if (!s) return null;
  switch (id) {
    case "mine":
      return s.manual;
    case "clipboard":
      return s.clipboard;
    case "snippets":
      return s.snippets;
    case "all":
      return s.total;
    case "pinned":
      return s.pinned;
    case "archived":
      return s.archived;
    default:
      return null;
  }
}

const itemBase =
  "group relative flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-[13px] transition-colors";

export default function Sidebar(props: Props) {
  const { view, filterProps } = props;
  const filterActive = view === "entries";
  const [menuFor, setMenuFor] = useState<string | null>(null);

  // 日历的圆点跟着当前筛选器走，所以要把查询传下去
  const activeQuery =
    filterProps.filters.find((f) => f.id === filterProps.activeFilterId)?.query ??
    ({} as EntryFilter["query"]);

  return (
    <aside className="flex min-h-0 w-[236px] shrink-0 flex-col border-r border-line-soft bg-surface">
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-1.5">
        <SectionLabel className="pt-1.5">内容</SectionLabel>

        {/* 待办在最上面：它是"今天要做什么"的入口，比翻历史更常点 */}
        <button
          type="button"
          data-testid="nav-todo"
          onClick={props.onOpenTodos}
          title="收集所有条目里的 - [ ] 任务"
          className={cn(itemBase, view === "todo" ? "bg-accent-tint text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
        >
          <CircleCheckBig className="size-3.5 shrink-0" strokeWidth={1.9} />
          <span className="min-w-0 flex-1 truncate">待办</span>
          {filterProps.entryStats?.todoOpen ? (
            <em className="text-[12px] not-italic tabular-nums text-accent">
              {filterProps.entryStats.todoOpen}
            </em>
          ) : null}
        </button>

        {filterProps.filters.map((f) => {
          const n = builtinCount(f.id, filterProps.entryStats);
          const active = filterActive && filterProps.activeFilterId === f.id;
          const isDefault = filterProps.defaultFilterId === f.id;
          return (
            <div key={f.id} className="relative">
              <div
                role="button"
                tabIndex={0}
                title="双击可改名 / 编辑规则"
                data-testid="nav-item"
                data-nav-id={f.id}
                onClick={() => filterProps.onSelectFilter(f)}
                onDoubleClick={() => filterProps.onEditFilter(f)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    filterProps.onSelectFilter(f);
                  }
                }}
                className={cn(
                  itemBase,
                  "cursor-default",
                  active ? "bg-accent-tint text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                )}
              >
                <span className={cn(active ? "text-accent" : "text-ink-3")}>{filterIcon(f.icon || "memo")}</span>
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                {isDefault ? (
                  <em
                    title="启动时自动打开这个筛选器"
                    className="rounded-full border border-accent-line px-1 text-[10px] not-italic text-accent"
                  >
                    默认
                  </em>
                ) : null}
                {n !== null ? <em className="text-[12px] not-italic tabular-nums text-ink-3">{n}</em> : null}

                <Popover
                  open={menuFor === f.id}
                  onClose={() => setMenuFor(null)}
                  align="right"
                  closeOnMouseLeave
                  anchor={
                    <button
                      type="button"
                      title="更多"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuFor(menuFor === f.id ? null : f.id);
                      }}
                      className={cn(
                        "-mr-1 grid size-5 shrink-0 place-items-center rounded-xs text-ink-3 opacity-0 transition-opacity",
                        "group-hover:opacity-100 hover:bg-surface-3 hover:text-ink",
                        menuFor === f.id && "opacity-100",
                      )}
                    >
                      <MoreHorizontal className="size-3.5" />
                    </button>
                  }
                >
                  <MenuItem
                    onClick={() => {
                      setMenuFor(null);
                      filterProps.onEditFilter(f);
                    }}
                  >
                    编辑（改名 / 规则）
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setMenuFor(null);
                      props.onDuplicateFilter(f);
                    }}
                  >
                    复制为新筛选器
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      setMenuFor(null);
                      filterProps.onSetDefaultFilter(f);
                    }}
                  >
                    {isDefault ? "取消默认打开" : "设为默认打开"}
                  </MenuItem>
                  {f.deletable ? (
                    <MenuItem
                      danger
                      onClick={() => {
                        setMenuFor(null);
                        props.onDeleteFilter(f);
                      }}
                    >
                      删除
                    </MenuItem>
                  ) : null}
                </Popover>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={props.onNewFilter}
          title="用规则拼一个新筛选器"
          className="mt-0.5 flex w-full items-center gap-1.5 rounded-sm border border-dashed border-line px-2 py-1.5 text-[12.5px] text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
        >
          <Plus className="size-3.5" />
          新建筛选器
        </button>

        <SectionLabel>日历</SectionLabel>
        <Calendar
          selectedDay={filterProps.selectedDay}
          onPickDay={filterProps.onPickDay}
          query={activeQuery}
          liveSignal={props.liveSignal}
        />
      </div>

      <div className="flex flex-col gap-0.5 border-t border-line-soft p-2.5">
        <button
          type="button"
          data-testid="nav-capture"
          onClick={props.onToggleCapture}
          className={cn(itemBase, "text-ink-2 hover:bg-surface-2 hover:text-ink")}
        >
          {props.capturing ? <Pause className="size-3.5" strokeWidth={1.9} /> : <Play className="size-3.5" strokeWidth={1.9} />}
          <span>{props.capturing ? "暂停收集" : "继续收集"}</span>
        </button>
        <button
          type="button"
          data-testid="nav-settings"
          onClick={props.onOpenSettings}
          className={cn(
            itemBase,
            view === "settings" ? "bg-accent-tint text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
          )}
        >
          <Settings className="size-3.5" strokeWidth={1.9} />
          <span>设置</span>
          {props.syncActive ? (
            <Tooltip label="同步已开启" side="right">
              <RefreshCw className="ml-auto size-3 text-accent" strokeWidth={2} />
            </Tooltip>
          ) : null}
        </button>
      </div>
    </aside>
  );
}
