import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../lib/utils";

// 表单件：输入框 / 下拉 / 文本域 / 标签。
// 下拉用原生 <select> + appearance-none 自绘箭头 —— 弹层交给系统，
// 键盘、输入法、长列表滚动都免费继承平台行为（自绘下拉是这类工具最容易做歪的地方）。

const fieldBase =
  "h-7 w-full rounded-sm border border-line bg-void/45 px-2 text-[12.5px] text-ink " +
  "placeholder:text-ink-3 transition-colors focus:border-accent-line focus:bg-void/70 focus:outline-none " +
  "disabled:cursor-not-allowed disabled:opacity-50";

export const Input = React.forwardRef<HTMLInputElement, React.ComponentPropsWithoutRef<"input">>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(fieldBase, className)} {...props} />,
);
Input.displayName = "Input";

export const Select = React.forwardRef<HTMLSelectElement, React.ComponentPropsWithoutRef<"select">>(
  ({ className, children, ...props }, ref) => (
    <div className="relative inline-flex min-w-0">
      <select
        ref={ref}
        className={cn(fieldBase, "cursor-default appearance-none pr-6", className)}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 size-3 -translate-y-1/2 text-ink-3" />
    </div>
  ),
);
Select.displayName = "Select";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentPropsWithoutRef<"textarea">>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(fieldBase, "h-auto min-h-[60px] py-1.5 leading-relaxed", className)}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";

export function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("w-[52px] shrink-0 pt-1 text-[12px] text-ink-3", className)}>{children}</span>
  );
}

/** 一行"标签 + 控件"，表单里最常见的排布 */
export function FieldRow({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-2.5 py-1">
      <Label>{label}</Label>
      <div className="min-w-0 flex-1">{children}</div>
    </label>
  );
}
