import { useEffect } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

// 图片查看器：点条目里的图片弹出大图。Esc / 点背景 都能关。
// 共享元素（layoutId）留给详情页那套；这里是独立的一层，从卡片直接跳过来。

export default function Lightbox({ src, alt, onClose }: { src: string; alt?: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <AnimatePresence>
      <motion.div
        role="dialog"
        aria-modal="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        onClick={onClose}
        className="fixed inset-0 z-[130] flex items-center justify-center bg-black/72 p-8 backdrop-blur-[2px]"
      >
        <motion.img
          src={src}
          alt={alt ?? ""}
          initial={{ scale: 0.97, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          onClick={onClose}
          className="max-h-full max-w-full rounded-md border border-line object-contain shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)]"
        />
        <button
          type="button"
          onClick={onClose}
          title="关闭（Esc）"
          className="absolute right-4 top-4 grid size-8 place-items-center rounded-sm border border-line bg-surface-2/80 text-ink-2 backdrop-blur transition-colors hover:bg-surface-3 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
