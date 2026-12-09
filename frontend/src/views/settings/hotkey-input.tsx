import { useCallback, useEffect, useRef, useState } from "react";
import { Circle } from "lucide-react";
import { cn } from "../../lib/utils";

// 快捷键录制器：点一下然后按组合键，不用手打 "Ctrl+Shift+V"。
// 产出的格式是 accelerator（Ctrl/Alt/Shift/Super + 主键），与 Go 侧
// GlobalShortcut.Register 直接兼容 —— 这里的映射表不能动。

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "OS", "AltGraph"]);

function mainKey(e: KeyboardEvent): string {
  const k = e.key;
  if (k.length === 1) return /[a-z]/i.test(k) ? k.toUpperCase() : k;
  switch (k) {
    case " ":
      return "Space";
    case "Escape":
      return "Escape";
    case "Enter":
      return "Return";
    case "Tab":
      return "Tab";
    case "Backspace":
      return "Backspace";
    case "Delete":
      return "Delete";
    case "Insert":
      return "Insert";
    case "Home":
      return "Home";
    case "End":
      return "End";
    case "PageUp":
      return "PageUp";
    case "PageDown":
      return "PageDown";
    case "ArrowUp":
      return "Up";
    case "ArrowDown":
      return "Down";
    case "ArrowLeft":
      return "Left";
    case "ArrowRight":
      return "Right";
    default:
      return k;
  }
}

export default function HotkeyInput({
  value,
  onChange,
  allowEmpty = true,
}: {
  value: string;
  onChange: (accelerator: string) => void;
  /** 允许清空（留空 = 不注册全局快捷键） */
  allowEmpty?: boolean;
}) {
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState("");
  const boxRef = useRef<HTMLButtonElement>(null);

  const stop = useCallback(() => {
    setRecording(false);
    setHint("");
  }, []);

  useEffect(() => {
    if (!recording) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        stop();
        return;
      }
      // 退格/删除 = 清空（留空表示不注册）
      if ((e.key === "Backspace" || e.key === "Delete") && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (allowEmpty) {
          onChange("");
          stop();
        }
        return;
      }
      // 只按了修饰键：等主键
      if (MODIFIER_KEYS.has(e.key)) {
        setHint("再按一个主键…");
        return;
      }

      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Ctrl");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");
      if (e.metaKey) parts.push("Super");
      // 没有修饰键的单键不做全局快捷键（会抢掉正常输入）
      if (parts.length === 0) {
        setHint("请至少带一个 Ctrl / Alt / Shift");
        return;
      }
      parts.push(mainKey(e));
      onChange(parts.join("+"));
      stop();
    };

    // 录制时吞掉 keyup，避免被其它监听器当成一次输入
    const onKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [recording, onChange, allowEmpty, stop]);

  const start = () => {
    setRecording(true);
    setHint("按下组合键…（Esc 取消，Backspace 清空）");
    boxRef.current?.focus();
  };

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <button
        ref={boxRef}
        type="button"
        onClick={recording ? stop : start}
        title="点击后按下组合键即可录制"
        className={cn(
          "inline-flex h-7 min-w-[132px] items-center justify-center gap-1.5 rounded-sm border px-2 font-mono text-[12px] transition-colors",
          recording
            ? "border-accent-line bg-accent-tint text-accent"
            : "border-line bg-void/45 text-ink-2 hover:border-line-strong",
        )}
      >
        {recording ? (
          <>
            <Circle className="size-2 animate-pulse fill-current" />
            录制中
          </>
        ) : (
          <span className={value ? "" : "text-ink-3"}>{value || "未设置"}</span>
        )}
      </button>
      {allowEmpty && value && !recording ? (
        <button
          type="button"
          onClick={() => onChange("")}
          title="清空"
          className="text-[11.5px] text-ink-3 transition-colors hover:text-ink-2"
        >
          清空
        </button>
      ) : null}
      {recording && hint ? <span className="text-[11px] text-accent">{hint}</span> : null}
    </div>
  );
}
