import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 类名合并：后者覆盖前者的同类工具类（tailwind-merge 认 Tailwind v4 语法）。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
