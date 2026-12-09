import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import FilterRuleEditor, { FILTER_ICONS } from "./filter-rule-editor";
import { ClipService, type EntryFilter, type EntryQuery, type FilterGroup } from "../../lib/api";
import { useConfirm } from "../../ui/dialog";
import { Button } from "../../ui/button";
import { Input } from "../../ui/field";
import { Badge } from "../../ui/kbd";
import { cn } from "../../lib/utils";

// 筛选器编辑弹窗：改名/换图标、编辑 and/or/not 规则、实时看"命中几条"。
// 内置筛选器的规则不给改 —— query 是代码里的扁平字段，想改语义就"复制为新筛选器"。

function emptyRule(): FilterGroup {
  return { op: "and", conditions: [{ field: "tag", op: "is", value: "" }] };
}

export default function FilterDialog({
  filter,
  isNew,
  onClose,
  onSaved,
  onDeleted,
  onNotify,
}: {
  filter: EntryFilter;
  isNew: boolean;
  onClose: () => void;
  onSaved: (f: EntryFilter) => void;
  onDeleted: (id: string) => void;
  onNotify: (msg: string) => void;
}) {
  const [name, setName] = useState(filter.name);
  const [icon, setIcon] = useState(filter.icon || "memo");
  const [rule, setRule] = useState<FilterGroup>(filter.query?.rule ?? emptyRule());
  const [fields, setFields] = useState<Awaited<ReturnType<typeof ClipService.GetFilterFields>>>([]);
  const [hits, setHits] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmDialog = useConfirm();

  const ruleDisabled = filter.builtin && !isNew;
  const timer = useRef<number | null>(null);

  useEffect(() => {
    void ClipService.GetFilterFields()
      .then((f) => setFields(f ?? []))
      .catch((err) => setError(String(err)));
  }, []);

  const previewQuery = useMemo<EntryQuery>(
    () => ({ ...(filter.query ?? {}), rule: ruleDisabled ? filter.query?.rule ?? null : rule }) as EntryQuery,
    [filter.query, rule, ruleDisabled],
  );

  // 命中数：输入停下 300ms 再查，别每敲一个字查一次库
  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void ClipService.CountEntriesWith(previewQuery)
        .then((n) => setHits(Number(n) || 0))
        .catch(() => setHits(null));
    }, 300);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [previewQuery]);

  const save = useCallback(async () => {
    if (!name.trim()) {
      setError("名称不能为空");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await ClipService.SaveFilter({
        ...filter,
        id: isNew ? "" : filter.id,
        name: name.trim(),
        icon,
        query: previewQuery,
      } as never);
      onSaved(saved);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }, [filter, icon, isNew, name, onSaved, previewQuery]);

  const remove = useCallback(async () => {
    try {
      await ClipService.DeleteFilter(filter.id);
      onNotify(`已删除筛选器「${filter.name}」`);
      onDeleted(filter.id);
    } catch (err) {
      setError(String(err));
    }
  }, [filter.id, filter.name, onDeleted, onNotify]);

  // 关窗前确认：手滑点遮罩/按 Esc 不该把刚拼好的规则整份丢掉
  const dirty =
    name.trim() !== (filter.name ?? "").trim() ||
    icon !== (filter.icon || "memo") ||
    (!!isNew && (rule.conditions?.length ?? 0) > 0);

  const requestClose = useCallback(async () => {
    if (!dirty) {
      onClose();
      return;
    }
    if (await confirmDialog({ message: "这份筛选器还没保存，确定放弃修改？", danger: true, confirmLabel: "放弃修改" })) {
      onClose();
    }
  }, [dirty, confirmDialog, onClose]);

  // Esc 关闭（和遮罩点击走同一套判断）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[135] flex items-center justify-center bg-black/55 p-6 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.12 }}
        onClick={() => void requestClose()}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="filter-dialog-title"
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
          className="flex max-h-[86vh] w-[min(560px,94vw)] flex-col overflow-hidden rounded-lg border border-line bg-surface-3 shadow-[0_30px_90px_-28px_rgba(0,0,0,0.85)]"
        >
          <header className="flex items-center gap-2 border-b border-line-soft px-4 py-2.5">
            <h3 id="filter-dialog-title" className="text-[13.5px] font-semibold text-ink">
              {isNew ? "新建筛选器" : "编辑筛选器"}
            </h3>
            {filter.builtin ? <Badge>内置</Badge> : null}
            <button
              type="button"
              onClick={() => void requestClose()}
              title="关闭"
              className="ml-auto grid size-6 place-items-center rounded-xs text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            <div className="flex items-start gap-2.5">
              <span className="w-[52px] shrink-0 pt-1.5 text-[12px] text-ink-3">名称</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：本周未完成的工作"
                autoFocus
              />
            </div>

            <div className="mt-2.5 flex items-start gap-2.5">
              <span className="w-[52px] shrink-0 pt-1 text-[12px] text-ink-3">图标</span>
              <div className="flex flex-wrap gap-1">
                {FILTER_ICONS.map((it) => (
                  <button
                    key={it.name}
                    type="button"
                    onClick={() => setIcon(it.name)}
                    title={it.name}
                    className={cn(
                      "grid size-7 place-items-center rounded-sm border transition-colors",
                      icon === it.name
                        ? "border-accent-line bg-accent-tint text-accent"
                        : "border-line-soft text-ink-3 hover:border-line hover:text-ink-2",
                    )}
                  >
                    {it.icon}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2.5">
              <span className="w-[52px] shrink-0 pt-1 text-[12px] text-ink-3">规则</span>
              <div className="min-w-0 flex-1">
                {ruleDisabled ? (
                  <p className="mb-1.5 rounded-sm bg-surface-2/60 px-2 py-1.5 text-[11.5px] leading-relaxed text-ink-3">
                    内置筛选器的规则由代码固定，不能改。想按自己的条件来，用侧栏这一项的
                    <b className="text-ink-2"> ⋯ → 复制为新筛选器</b>。
                  </p>
                ) : null}
                <FilterRuleEditor group={rule} fields={fields ?? []} onChange={setRule} disabled={ruleDisabled} />
              </div>
            </div>

            <div className="mt-3 flex items-center gap-1.5 rounded-sm border border-line-soft bg-void/30 px-2.5 py-1.5 text-[12px] text-ink-3">
              命中 <b className="tabular-nums text-ink">{hits === null ? "…" : hits}</b> 条
              {hits === 0 ? <span className="text-ink-3/80">（条件可能太严，或还没这类内容）</span> : null}
            </div>

            {error ? <p className="mt-2 rounded-sm bg-danger/10 px-2 py-1.5 text-[12px] text-danger">{error}</p> : null}
          </div>

          <footer className="flex items-center gap-2 border-t border-line-soft px-4 py-2.5">
            {!isNew && filter.deletable ? (
              <button
                type="button"
                className="text-[12px] text-danger transition-colors hover:underline"
                onClick={() =>
                  void (async () => {
                    if (
                      await confirmDialog({
                        message: `删除筛选器「${filter.name}」？条目本身不受影响。`,
                        danger: true,
                        confirmLabel: "确认删除",
                      })
                    ) {
                      await remove();
                    }
                  })()
                }
              >
                删除这个筛选器
              </button>
            ) : null}
            <span className="flex-1" />
            <Button variant="ghost" onClick={onClose}>
              取消
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={busy}>
              {busy ? "保存中…" : "保存"}
            </Button>
          </footer>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
