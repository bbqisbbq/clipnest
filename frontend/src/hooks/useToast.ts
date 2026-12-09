import { useCallback } from "react";
import { toast } from "sonner";

// 通知：一处入口，底层是 sonner（挂载点在 App 里，见 ui 的 Toaster）。
// 组件照旧拿 `notify` 这个函数当 prop，不改调用方签名。
//
// 为什么不再自己写：原来的实现是一段状态 + 一个 2.6s 定时器，一次只能显示一条，
// 连续两条通知会互相顶掉；sonner 自带堆叠、悬停暂停、无障碍播报，且样式能接我们的 token。

export function useToast() {
  const notify = useCallback((text: string) => {
    toast(text);
  }, []);

  return { notify };
}
