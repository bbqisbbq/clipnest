import { useCallback, useState } from "react";
import Composer from "./composer";
import { ClipService } from "../../lib/api";
import type { ComposerDraft } from "../../hooks/useComposerDraft";

// 全局常驻的"记一条"输入区。
//
// 它住在 App 里而不是各视图里：输入框是四屏（全部内容 / 待办 / 设置 / 任意筛选器）
// 共用的同一件东西。以前挂在 EntriesView 内部 → 切到待办/设置输入框就消失，
// 草稿还被卸载清空。现在草稿在 useComposerDraft（落库），渲染在 App 最后一格。
//
// 分工：composer.tsx 只管"长什么样、怎么拖高"；这里管"存哪儿、存完通知谁"。

export default function ComposerDock({
  draft,
  onSaved,
  onNotify,
}: {
  draft: ComposerDraft;
  /** 存下一条之后：让时间线重载并贴底、刷新侧栏计数 */
  onSaved: () => void;
  onNotify: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = useCallback(
    async (content?: string) => {
      // content 由 Composer 从编辑器里直接读（state 可能落后一个 keystroke）
      const text = (content ?? draft.text).trim();
      if (!text) {
        setError("写点什么再保存");
        return;
      }
      setBusy(true);
      setError("");
      try {
        await ClipService.SaveEntry({ content: text, source: "manual", kind: "text" } as never);
        draft.reset();
        onNotify("已记下");
        onSaved();
      } catch (err) {
        setError(String(err));
      } finally {
        setBusy(false);
      }
    },
    [draft, onNotify, onSaved],
  );

  // 粘贴/拖入图片：存成附件，返回正文要写的 token，由编辑器自己插进光标处
  const pasteImage = useCallback(async (dataUrl: string) => {
    try {
      return await ClipService.SaveImage(dataUrl);
    } catch (err) {
      setError(String(err));
      return null;
    }
  }, []);

  return (
    <>
      {/* 重启后从库里读回草稿时说一句：不然用户会以为"我上次写的怎么还在" */}
      {draft.restored && draft.text.trim() ? (
        <p className="px-[calc(var(--read-pad)+4px)] pb-1 text-[11px] text-ink-3">已恢复上次未保存的草稿</p>
      ) : null}
      <Composer
        value={draft.text}
        onChange={draft.setText}
        onSave={(content) => void save(content)}
        onImageFile={pasteImage}
        busy={busy}
        error={error}
      />
    </>
  );
}
