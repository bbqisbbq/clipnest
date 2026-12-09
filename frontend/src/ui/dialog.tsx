import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "../lib/utils";

// 全应用统一的确认 / 选择 / 输入弹窗。
//
// 历史：以前同一件事有四份实现（App 的 confirm 状态、详情页自己一套三分支、
// 筛选器弹窗第三套、还有 window.prompt —— 那个连主题都不跟）。现在只有一个
// provider，底座是 choose()（任意个按钮），confirm()/prompt() 都是它的薄封装，
// 所以"三向选择"不需要另开一套 UI。
//
// 新栈里换掉的只是外壳（Tailwind + motion）；API 与旧实现逐字一致，
// 调用方一行不用改。

export type DialogChoice = {
  key: string;
  label: string;
  /** ghost=次要、primary=推荐、danger=不可撤销 */
  kind?: "primary" | "ghost" | "danger";
};

export type ChooseOptions = { title?: string; message: ReactNode; choices: DialogChoice[] };

export type ConfirmOptions = {
  title?: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** 红色危险按钮（删除、清空这类不可撤销的操作） */
  danger?: boolean;
};

type PromptOptions = {
  title?: string;
  message?: ReactNode;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
};

type DialogApi = {
  choose: (o: ChooseOptions) => Promise<string | null>;
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  prompt: (o: PromptOptions) => Promise<string | null>;
};

const DialogContext = createContext<DialogApi | null>(null);

// 弹窗是否正开着。详情页的 Esc（"要放弃修改吗"）需要知道：
// 两边都监听 window keydown 且都不拦的话，按一次 Esc 会"关掉弹窗 + 又弹一个"。
let dialogOpen = false;
export function isDialogOpen(): boolean {
  return dialogOpen;
}

type Pending =
  | { kind: "choose"; opts: ChooseOptions; resolve: (v: string | null) => void }
  | { kind: "prompt"; opts: PromptOptions; resolve: (v: string | null) => void };

export function DialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState("");
  // 同时只显示一个：后来的排队，否则两层 backdrop 会叠在一起。
  const queue = useRef<Pending[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const enqueue = useCallback((p: Pending) => {
    setPending((cur) => {
      if (cur) {
        queue.current.push(p);
        return cur;
      }
      return p;
    });
  }, []);

  const finish = useCallback((result: string | null) => {
    setPending((cur) => {
      cur?.resolve(result);
      const next = queue.current.shift() ?? null;
      if (next && next.kind === "prompt") setValue(next.opts.initialValue ?? "");
      return next;
    });
  }, []);

  useEffect(() => {
    dialogOpen = pending !== null;
    if (pending?.kind === "prompt") {
      setValue(pending.opts.initialValue ?? "");
      // 等这一帧渲染完再聚焦，否则 input 还不存在
      window.setTimeout(() => inputRef.current?.select(), 30);
    }
  }, [pending]);

  const choose = useCallback(
    (o: ChooseOptions) => new Promise<string | null>((resolve) => enqueue({ kind: "choose", opts: o, resolve })),
    [enqueue],
  );

  const confirm = useCallback(
    async (o: ConfirmOptions) =>
      (await new Promise<string | null>((resolve) =>
        enqueue({
          kind: "choose",
          opts: {
            title: o.title,
            message: o.message,
            choices: [
              { key: "cancel", label: o.cancelLabel ?? "取消", kind: "ghost" },
              { key: "ok", label: o.confirmLabel ?? "确定", kind: o.danger ? "danger" : "primary" },
            ],
          },
          resolve,
        }),
      )) === "ok",
    [enqueue],
  );

  const prompt = useCallback(
    (o: PromptOptions) =>
      new Promise<string | null>((resolve) => {
        setValue(o.initialValue ?? "");
        enqueue({ kind: "prompt", opts: o, resolve });
      }),
    [enqueue],
  );

  useEffect(() => {
    if (!pending) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        finish(pending.kind === "prompt" ? null : null);
      }
      if (ev.key === "Enter" && pending.kind === "prompt") {
        ev.preventDefault();
        finish(value);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pending, value, finish]);

  const api: DialogApi = { choose, confirm, prompt };

  return (
    <DialogContext.Provider value={api}>
      {children}
      <AnimatePresence>
        {pending ? (
          <motion.div
            className="fixed inset-0 z-[140] flex items-center justify-center bg-black/55 p-6 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onClick={() => finish(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.99 }}
              transition={{ type: "spring", stiffness: 480, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="w-[min(420px,92vw)] overflow-hidden rounded-lg border border-line bg-surface-3 shadow-[0_28px_80px_-24px_rgba(0,0,0,0.8)]"
            >
              <div className="px-4 pt-3.5">
                {pending.opts.title ? (
                  <h3 className="mb-1.5 text-[13.5px] font-semibold text-ink">{pending.opts.title}</h3>
                ) : null}
                <div className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-2">
                  {"message" in pending.opts ? pending.opts.message : null}
                </div>
                {pending.kind === "prompt" ? (
                  <input
                    ref={inputRef}
                    value={value}
                    autoFocus
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={pending.opts.placeholder}
                    className="mt-2.5 h-8 w-full rounded-sm border border-line bg-void/50 px-2 text-[13px] text-ink placeholder:text-ink-3 focus:border-accent-line focus:outline-none"
                  />
                ) : null}
              </div>

              <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-line-soft bg-surface-2/40 px-4 py-2.5">
                {pending.kind === "prompt" ? (
                  <>
                    <DialogButton kind="ghost" onClick={() => finish(null)}>
                      取消
                    </DialogButton>
                    <DialogButton kind="primary" onClick={() => finish(value)}>
                      {pending.opts.confirmLabel ?? "确定"}
                    </DialogButton>
                  </>
                ) : (
                  pending.opts.choices.map((c) => (
                    <DialogButton key={c.key} kind={c.kind} onClick={() => finish(c.key)}>
                      {c.label}
                    </DialogButton>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </DialogContext.Provider>
  );
}

function DialogButton({
  kind,
  children,
  onClick,
}: {
  kind?: "primary" | "ghost" | "danger";
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center rounded-sm px-2.5 text-[12.5px] font-medium transition-colors",
        kind === "primary" && "bg-accent text-on-accent hover:brightness-110",
        kind === "danger" && "bg-danger text-on-accent hover:brightness-110",
        (!kind || kind === "ghost") && "border border-line text-ink-2 hover:border-line-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function useApi(): DialogApi {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error("Dialog hooks 必须在 DialogProvider 里使用");
  return ctx;
}

export function useConfirm() {
  return useApi().confirm;
}

export function useChoose() {
  return useApi().choose;
}

export function usePrompt() {
  return useApi().prompt;
}
