import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import MarkdownSurface, { type MarkdownSurfaceHandle } from "../../components/MarkdownSurface";
import SnippetFields from "./snippet-fields";
import PrivacyToggle from "../../shell/privacy-toggle";
import { entryClipboardPayload } from "../../lib/entryClipboard";
import { ClipService, type Entry } from "../../lib/api";
import { isDialogOpen, useChoose, useConfirm } from "../../ui/dialog";
import { SNIPPET_VARS } from "../../lib/snippetTemplate";
import { Button } from "../../ui/button";
import { Input } from "../../ui/field";
import { cn } from "../../lib/utils";

// 条目详情：占右侧整块区域，不是一个浮层。
//
// 为什么不是弹窗：编辑长内容时要同时看到"我改的是哪一条、属于哪个筛选器、什么时候收的"，
// 还要能随时点左边的列表换一条。浮层把上下文全遮住，Esc/返回的行为也和应用导航不是一个模型。
//
// 分工：列表与滚动位置留在 timeline（它不卸载），这里只管一条内容 ——
// 草稿、脏标记、保存、能力开关、删除。

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function sourceLabel(e: Entry): string {
  if (e.source === "clipboard") return e.sourceApp ? `采集自 ${e.sourceApp}` : "采集自剪贴板";
  if (e.source === "import") return "导入";
  return "手写";
}

export default function Detail({
  entry,
  backLabel,
  onBack,
  onSaved,
  onDeleted,
  onNotify,
  onDirtyChange,
}: {
  entry: Entry;
  /** 面包屑上的来源，用当前筛选器名 */
  backLabel: string;
  onBack: () => void;
  onSaved: (next: Entry) => void;
  onDeleted: () => void;
  onNotify: (msg: string) => void;
  /** 把「有未保存修改」告诉 App：它要管侧栏切筛选器时的拦截 */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const editorRef = useRef<MarkdownSurfaceHandle | null>(null);

  const [draft, setDraft] = useState(entry.content);
  // base 是判脏基线，默认取库里的原值；编辑器就绪后换成**编辑器自己的规范化值**
  // （Vditor 载入时会整理行尾/表格/[X]，与库里的字节可能不同）。不做这一步，
  // 什么都没改点返回也会被判成"有未保存修改"。
  const [base, setBase] = useState(entry.content);
  const [actions, setActions] = useState<string[]>(entry.actions ?? []);
  const [trigger, setTrigger] = useState(entry.triggerKey ?? "");
  const [title, setTitle] = useState(entry.title ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const choose = useChoose();
  const confirmDialog = useConfirm();

  // 切换条目时重置草稿
  useEffect(() => {
    setDraft(entry.content);
    setBase(entry.content);
    setActions(entry.actions ?? []);
    setTrigger(entry.triggerKey ?? "");
    setTitle(entry.title ?? "");
    setError("");
    setSavedAt("");
  }, [entry.id, entry.content, entry.actions, entry.triggerKey, entry.title]);

  const dirty = useMemo(() => {
    const sameActions = JSON.stringify([...actions].sort()) === JSON.stringify([...(entry.actions ?? [])].sort());
    return draft !== base || trigger !== (entry.triggerKey ?? "") || title !== (entry.title ?? "") || !sameActions;
  }, [draft, base, actions, trigger, title, entry]);

  // 编辑器重建（工具栏设置变了会重建）时也会回调 onReady：只有还干净才刷新基线，
  // 否则会把用户正在编辑的内容当成"已保存"抹掉脏标记。
  const pristine = useRef({ draft, base });
  pristine.current = { draft, base };
  const onEditorReady = useCallback((canonical: string) => {
    const p = pristine.current;
    if (p.draft !== p.base) return;
    setBase(canonical);
    setDraft(canonical);
  }, []);

  // 脏标记回调放进 ref：props 每次渲染都是新对象，直接进依赖会每帧都调
  const dirtyCb = useRef(onDirtyChange);
  dirtyCb.current = onDirtyChange;
  useEffect(() => {
    dirtyCb.current?.(dirty);
  }, [dirty]);

  const save = useCallback(async () => {
    const content = (editorRef.current?.getValue() ?? draft).trim();
    if (!content) {
      setError("内容不能为空");
      return;
    }
    setBusy(true);
    setError("");
    try {
      // 先取库里的最新值再覆盖：这份 entry 是打开详情时的快照，期间可能同步拉回了
      // 对端修改，整行回写会把它们抹掉。
      const fresh = await ClipService.GetEntry(entry.id);
      const titleChanged = title !== (entry.title ?? "");
      const nextTitle = title.trim();
      const saved = await ClipService.SaveEntry({
        ...fresh,
        content,
        actions,
        triggerKey: trigger.trim(),
        title: nextTitle,
        titleSource: titleChanged ? (nextTitle ? "user" : "") : (fresh.titleSource ?? ""),
      } as never);
      setDraft(saved.content);
      setBase(saved.content);
      setActions(saved.actions ?? []);
      setTrigger(saved.triggerKey ?? "");
      setTitle(saved.title ?? "");
      setSavedAt(timeLabel(saved.updatedAt));
      onSaved(saved);
      // IR 模式会把正文按 Markdown 规范重排（设计文档 3.2.2）。第一次保存时说一句，
      // 免得用户以为内容是别人改的。
      onNotify(content !== saved.content ? "已保存（格式已按 Markdown 规范整理）" : "已保存");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }, [actions, draft, entry, title, trigger, onSaved, onNotify]);

  // 片段设置保存后重新读一条：以前回调里传的是编辑前的 entry，会把刚配好的字段写回旧值
  const reloadEntry = useCallback(async () => {
    try {
      onSaved(await ClipService.GetEntry(entry.id));
    } catch (err) {
      onNotify(`刷新失败：${String(err)}`);
    }
  }, [entry.id, onSaved, onNotify]);

  const copyOcr = useCallback(
    async (text: string) => {
      try {
        await ClipService.CopyPlainText(text);
        onNotify("识别文字已复制");
      } catch (err) {
        onNotify(`复制失败：${String(err)}`);
      }
    },
    [onNotify],
  );

  const runOcr = useCallback(
    async (id: string) => {
      setBusy(true);
      try {
        const text = await ClipService.OcrEntry(id, true);
        onNotify(text ? `识别完成：${text.length} 个字` : "这张图里没识别出文字");
        await reloadEntry();
      } catch (err) {
        onNotify(`识别失败：${String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [onNotify, reloadEntry],
  );

  const remove = useCallback(async () => {
    try {
      await ClipService.DeleteEntry(entry.id);
      onNotify("已删除");
      onDeleted();
    } catch (err) {
      setError(String(err));
    }
  }, [entry.id, onNotify, onDeleted]);

  // 离开时若未保存：三向选择（继续编辑 / 保存并返回 / 放弃修改）
  const requestBack = useCallback(async () => {
    if (!dirty) {
      onBack();
      return;
    }
    const choice = await choose({
      message: "这条内容有未保存的修改，怎么处理？",
      choices: [
        { key: "cancel", label: "继续编辑", kind: "ghost" },
        { key: "save", label: "保存并返回", kind: "primary" },
        { key: "discard", label: "放弃修改", kind: "danger" },
      ],
    });
    if (choice === "save") {
      await save();
      onBack();
    } else if (choice === "discard") {
      onBack();
    }
  }, [dirty, onBack, choose, save]);

  const requestDelete = useCallback(async () => {
    if (!(await confirmDialog({ message: "删除这条内容？这条操作不可撤销。", danger: true, confirmLabel: "确认删除" }))) return;
    await remove();
  }, [confirmDialog, remove]);

  const toggleAction = (name: string) =>
    setActions((prev) => (prev.includes(name) ? prev.filter((a) => a !== name) : [...prev, name]));

  const pasteImage = useCallback(async (dataUrl: string) => {
    try {
      return await ClipService.SaveImage(dataUrl);
    } catch (err) {
      setError(String(err));
      return null;
    }
  }, []);

  // Ctrl+S 保存 / Esc 返回：编辑区自己会吞键盘，所以监听挂在 window 上
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
        return;
      }
      if (e.key === "Escape") {
        // 有弹窗挡在前面（三向选择）时不接管：以前两边都处理 Esc，
        // 一次按键会"关掉弹窗 + 又弹一个"。
        if (isDialogOpen()) return;
        e.preventDefault();
        void requestBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, requestBack]);

  return (
    <section className="absolute inset-0 z-30 flex flex-col bg-bg" data-testid="detail">
      <header className="flex shrink-0 items-center gap-3 border-b border-line-soft px-[var(--read-pad)] py-2">
        <button
          type="button"
          onClick={() => void requestBack()}
          title="返回列表（Esc）"
          className="flex items-center gap-1 rounded-sm px-1.5 py-1 text-[12.5px] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ArrowLeft className="size-3.5" />
          {backLabel}
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-3">
          {timeLabel(entry.createdAt)} · {sourceLabel(entry)}
          {entry.copyCount ? ` · 复制 ${entry.copyCount} 次` : ""}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          {savedAt ? <span className="text-[11px] text-ok">已保存 {savedAt}</span> : null}
          {dirty ? <span className="text-[11px] text-warn">未保存</span> : null}
          <PrivacyToggle />
          <Button variant="primary" size="sm" onClick={() => void save()} disabled={busy || !dirty}>
            {busy ? "保存中…" : dirty ? "保存" : "已保存"}
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_332px] overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-col overflow-hidden px-[var(--read-pad)] pt-3">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <MarkdownSurface
              ref={editorRef}
              preset="detail"
              value={draft}
              onChange={setDraft}
              onReady={onEditorReady}
              onSave={() => void save()}
              onEscape={requestBack}
              onImageFile={pasteImage}
              autoFocus
              placeholder="内容支持 Markdown；写 #标签 归类，写 - [ ] 一件事 就会进待办"
            />
          </div>

          {/* 片段模板变量：展开成文本时才替换，普通条目用不上 */}
          {actions.includes("snippet") || trigger !== "" ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line-soft py-2">
              <span className="text-[11px] text-ink-3">模板变量</span>
              {SNIPPET_VARS.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  title={v.hint}
                  onClick={() => editorRef.current?.insert(v.token)}
                  className="rounded-xs border border-line px-1.5 py-0.5 font-mono text-[10.5px] text-ink-2 transition-colors hover:border-accent-line hover:bg-accent-tint hover:text-accent"
                >
                  {v.label}
                </button>
              ))}
            </div>
          ) : null}

          {error ? (
            <p className="mb-2 mt-1 rounded-sm bg-danger/10 px-2 py-1.5 text-[12px] text-danger">{error}</p>
          ) : null}
        </div>

        <aside className="min-h-0 overflow-y-auto border-l border-line-soft px-3 py-3">
          <Block title="标题">
            <Input
              value={title}
              maxLength={60}
              placeholder="留空则自动取正文的第一个 # 标题"
              onChange={(e) => setTitle(e.target.value)}
            />
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
              {entry.titleSource === "auto"
                ? "自动：来自正文的第一个一级标题（正文改了会跟着变）"
                : title.trim()
                  ? "手写：正文再改也不会覆盖"
                  : "当前没有标题"}
            </p>
          </Block>

          {entry.kind === "image" ? (
            <Block title="图里的文字（OCR）">
              {entry.ocrState === "done" ? (
                entry.ocrText ? (
                  <>
                    <p className="max-h-[180px] overflow-y-auto whitespace-pre-wrap rounded-sm bg-void/40 p-2 text-[12px] leading-relaxed text-ink-2">
                      {entry.ocrText}
                    </p>
                    <button
                      type="button"
                      onClick={() => void copyOcr(entry.ocrText ?? "")}
                      className="mt-1.5 text-[12px] text-accent hover:underline"
                    >
                      复制识别文字
                    </button>
                  </>
                ) : (
                  <p className="text-[11.5px] text-ink-3">这张图里没识别出文字。</p>
                )
              ) : entry.ocrState === "pending" ? (
                <p className="text-[11.5px] text-ink-3">正在识别…</p>
              ) : entry.ocrState === "unsupported" ? (
                <p className="text-[11.5px] leading-relaxed text-ink-3">
                  这台机器没有可用的 OCR 引擎（缺语言包，或 PowerShell 被执行策略禁用）。
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => void runOcr(entry.id)}
                  className="text-[12px] text-accent hover:underline"
                >
                  {entry.ocrState === "failed" ? "上次识别失败，再试一次" : "识别这张图里的文字"}
                </button>
              )}
            </Block>
          ) : null}

          <Block title="能力">
            <label className="flex cursor-default items-center gap-1.5 text-[12px] text-ink-2">
              <input
                type="checkbox"
                checked={actions.includes("clipboard")}
                onChange={() => toggleAction("clipboard")}
                className="size-3.5 accent-[var(--accent)]"
              />
              剪贴板（出现在快速粘贴列表）
            </label>
            <label className="mt-1 flex cursor-default items-center gap-1.5 text-[12px] text-ink-2">
              <input
                type="checkbox"
                checked={actions.includes("snippet") || trigger !== ""}
                onChange={() => {
                  toggleAction("snippet");
                  if (actions.includes("snippet")) setTrigger("");
                }}
                className="size-3.5 accent-[var(--accent)]"
              />
              片段（可用缩写触发）
            </label>
            {actions.includes("snippet") || trigger !== "" ? (
              <div className="mt-1.5 flex items-center gap-2">
                <span className="w-[28px] text-[11.5px] text-ink-3">缩写</span>
                <Input placeholder="例如 addr-" value={trigger} onChange={(e) => setTrigger(e.target.value)} className="font-mono" />
              </div>
            ) : null}
          </Block>

          {entry.triggerKey || trigger ? (
            <Block title="片段设置">
              <SnippetFields
                entry={{ ...entry, triggerKey: trigger }}
                onSaved={() => void reloadEntry()}
                onNotify={onNotify}
              />
            </Block>
          ) : null}

          <Block title="元信息">
            <dl className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-2 gap-y-1 text-[11.5px]">
              <dt className="text-ink-3">创建</dt>
              <dd className="truncate text-ink-2">{timeLabel(entry.createdAt)}</dd>
              <dt className="text-ink-3">更新</dt>
              <dd className="truncate text-ink-2">{timeLabel(entry.updatedAt)}</dd>
              <dt className="text-ink-3">类型</dt>
              <dd className="truncate text-ink-2">{entry.kind}</dd>
              {entry.title ? (
                <>
                  <dt className="text-ink-3">标题</dt>
                  <dd className="truncate text-ink-2">{entry.title}</dd>
                </>
              ) : null}
              {entry.hash ? (
                <>
                  <dt className="text-ink-3">哈希</dt>
                  <dd className="truncate font-mono text-[10.5px] text-ink-3">{entry.hash}</dd>
                </>
              ) : null}
            </dl>
          </Block>

          <Block title="操作" danger>
            <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-[12px]">
              <button
                type="button"
                className="text-ink-2 transition-colors hover:text-accent"
                onClick={() =>
                  void (async () => {
                    try {
                      // 传渲染好的 HTML：图文混排的条目要靠它图文一起粘贴出去
                      const payload = entryClipboardPayload(entry.content);
                      await ClipService.CopyEntry(entry.id, payload.html, payload.plain);
                      onNotify("已复制到剪贴板");
                    } catch (err) {
                      onNotify(`复制失败：${String(err)}`);
                    }
                  })()
                }
              >
                复制内容
              </button>
              <button
                type="button"
                className="text-ink-2 transition-colors hover:text-accent"
                onClick={() =>
                  void (async () => {
                    try {
                      await ClipService.OpenEntry(entry.id);
                    } catch (err) {
                      onNotify(`打开失败：${String(err)}`);
                    }
                  })()
                }
              >
                用系统默认程序打开
              </button>
              <button
                type="button"
                className="text-ink-2 transition-colors hover:text-accent"
                onClick={async () => {
                  const next = await ClipService.SetEntryArchived(entry.id, !entry.archived);
                  onSaved(next);
                  onNotify(next.archived ? "已归档" : "已恢复");
                }}
              >
                {entry.archived ? "取消归档" : "归档"}
              </button>
              <button type="button" className="text-danger hover:underline" onClick={() => void requestDelete()}>
                删除这条
              </button>
            </div>
          </Block>
        </aside>
      </div>
    </section>
  );
}

function Block({ title, children, danger }: { title: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <section
      className={cn(
        "mb-2.5 rounded-sm border p-2.5",
        danger ? "border-danger/20 bg-danger/5" : "border-line-soft bg-surface/60",
      )}
    >
      <h4 className="mb-1.5 text-[11px] font-semibold tracking-wide text-ink-3">{title}</h4>
      {children}
    </section>
  );
}
