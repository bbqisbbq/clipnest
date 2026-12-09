import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

// 基础按钮。shadcn 的写法：变体用 cva 描述，样式全在类名里，没有 CSS 文件。
// 颜色一律取 token（bg-surface-2 / text-accent …），不写死任何色值 —— 切主题自动跟着走。

const button = cva(
  [
    "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap font-medium",
    "transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out",
    "disabled:pointer-events-none disabled:opacity-45",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-line",
    "active:translate-y-[0.5px]",
  ],
  {
    variants: {
      variant: {
        // 主按钮：实心强调色，字色跟 --on-accent（深色预设的强调色偏亮，白字只有 2.7:1）
        primary: "bg-accent text-on-accent hover:brightness-110",
        default: "border border-line bg-surface-2 text-ink hover:border-line-strong hover:bg-surface-3",
        ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink",
        outline: "border border-line text-ink-2 hover:border-line-strong hover:bg-surface-2 hover:text-ink",
        danger: "border border-danger/35 bg-danger/12 text-danger hover:bg-danger/20",
        link: "px-0 text-accent hover:underline",
      },
      size: {
        sm: "h-7 rounded-sm px-2.5 text-[12px]",
        md: "h-8 rounded-sm px-3 text-[13px]",
        lg: "h-9 rounded-md px-4 text-[13px]",
        icon: "size-7 rounded-sm",
        iconLg: "size-8 rounded-sm",
      },
    },
    defaultVariants: { variant: "default", size: "md" },
  },
);

export type ButtonProps = React.ComponentPropsWithoutRef<"button"> & VariantProps<typeof button>;

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button ref={ref} type={type} className={cn(button({ variant, size }), className)} {...props} />
  ),
);
Button.displayName = "Button";

export { button as buttonVariants };
