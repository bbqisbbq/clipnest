import { Eye, EyeOff } from "lucide-react";
import { togglePrivacyMode, usePrivacyMode } from "../lib/privacyMode";
import { noDrag } from "../lib/window";
import { cn } from "../lib/utils";

// 隐私模式的开关：三个写字的地方（详情 / 记一条 / 快速输入窗）各放一个，
// 共用同一份状态（lib/privacyMode.ts）。
//
// 语义：打开后"只有光标所在的段落可读"，其余段落融进背景。纯视觉，
// 不影响保存、也不影响已保存的内容。

export default function PrivacyToggle({ className, size = 14 }: { className?: string; size?: number }) {
  const on = usePrivacyMode();
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        void togglePrivacyMode();
      }}
      // 拖动区里的按钮必须显式声明不参与拖动（Capture 的抬头条就是拖动区）
      style={noDrag}
      title={
        on
          ? "隐私模式：已开启（只有光标所在段落可读）。点击关闭"
          : "隐私模式：只有光标所在的段落保持可读，其余段落融进背景。纯视觉，不影响保存"
      }
      aria-pressed={on}
      aria-label="隐私模式"
      className={cn(
        "grid size-6 place-items-center rounded-xs transition-colors",
        on ? "bg-accent-tint text-accent" : "text-ink-3 hover:bg-surface-3 hover:text-ink-2",
        className,
      )}
    >
      {on ? <EyeOff size={size} /> : <Eye size={size} />}
    </button>
  );
}
