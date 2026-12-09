import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { AppInfo, Settings, SyncStatus, UpdateInfo } from "../../lib/api";
import CaptureSection from "./capture";
import OcrSection from "./ocr";
import SearchSection from "./search";
import InteractionSection from "./interaction";
import SyncSection from "./sync";
import SnippetsSection from "./snippets";
import AppearanceSection from "./appearance";
import EditorToolbarSection from "./editor-toolbar";
import UpdateSection from "./update";
import AboutSection from "./about";
import { cn } from "../../lib/utils";

// 设置页的编排者：草稿、自动保存、顶部状态条。各分区在 ./ 下，
// 这里不写任何分区的具体字段，免得又长回一个大文件。
//
// 保存策略（2.8.0 起，保持不变）：**没有保存按钮**。改一下就落盘，停手 400ms 写一次，
// 离开前补一次。只记"这次改过哪些字段"（touched），保存时合并到最新的服务端设置上
// —— 这样同步线程拉回来的对端设置、或侧栏刚设的默认筛选器不会被过期整对象覆盖。

const SAVE_DELAY_MS = 400;

type Status = { kind: "idle" | "saving" | "saved" | "error"; text?: string };

function clockLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default function SettingsView({
  settings,
  appInfo,
  storageBytes,
  syncStatus,
  onSave,
  onClose,
  backLabel,
  onClearHistory,
  onOpenDataDir,
  onQuit,
  onTestSync,
  onSyncNow,
  updateInfo,
  onCheckUpdate,
  onInstallUpdate,
  onOpenRelease,
}: {
  settings: Settings | null;
  appInfo: AppInfo | null;
  storageBytes: number;
  syncStatus: SyncStatus | null;
  /** 落盘（App 里是 useAppData 的 saveSettings），返回是否成功 */
  onSave: (next: Settings) => Promise<boolean>;
  onClose: () => void;
  backLabel: string;
  onClearHistory: () => void;
  onOpenDataDir: () => void;
  onQuit: () => void;
  onTestSync: () => Promise<string>;
  onSyncNow: () => void;
  updateInfo: UpdateInfo | null;
  onCheckUpdate: () => Promise<UpdateInfo>;
  onInstallUpdate: () => void;
  onOpenRelease: () => void;
}) {
  const [draft, setDraft] = useState<Settings | null>(settings);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // 这次编辑动过哪些字段（只合并这些，别的字段以服务端最新值为准）
  const touched = useRef<Partial<Settings>>({});
  const timer = useRef<number | null>(null);
  const saving = useRef(false);
  const settingsRef = useRef<Settings | null>(settings);
  settingsRef.current = settings;

  // 外部改了设置（侧栏设默认筛选器、同步拉回对端设置）：手上没有待保存的编辑才整体采纳
  useEffect(() => {
    if (!settings) return;
    if (saving.current || Object.keys(touched.current).length > 0) return;
    setDraft(settings);
  }, [settings]);

  const retry = useRef(0);

  const flush = useCallback(async () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    // 上一笔还在飞：等它落地再发，否则后发那笔会用旧快照把字段弹回去
    if (saving.current) {
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
      return;
    }
    const pending = touched.current;
    if (Object.keys(pending).length === 0) return;
    touched.current = {};
    saving.current = true;
    setStatus({ kind: "saving" });
    const ok = await onSave({ ...(settingsRef.current ?? ({} as Settings)), ...pending });
    saving.current = false;
    if (!ok) {
      // 失败：改动放回队列，并真的重试几次
      touched.current = { ...pending, ...touched.current };
      if (retry.current < 3) {
        retry.current += 1;
        setStatus({ kind: "error", text: `保存失败，正在重试（${retry.current}/3）` });
        timer.current = window.setTimeout(() => void flush(), 800 * retry.current);
      } else {
        setStatus({ kind: "error", text: "保存失败：改任意一项再试一次" });
      }
      return;
    }
    retry.current = 0;
    setStatus({ kind: "saved", text: `已自动保存 ${clockLabel()}` });
  }, [onSave]);

  const patch = useCallback(
    (p: Partial<Settings>) => {
      touched.current = { ...touched.current, ...p };
      setDraft((prev) => (prev ? { ...prev, ...p } : prev));
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  // 离开设置页（切视图 / 关窗口）之前，把还在防抖窗口里的改动补上
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = null;
      if (Object.keys(touched.current).length > 0) void flush();
    },
    [flush],
  );

  const statusText = useMemo(() => {
    switch (status.kind) {
      case "saving":
        return "保存中…";
      case "saved":
        return status.text ?? "已自动保存";
      case "error":
        return status.text ?? "保存失败";
      default:
        return "改动会自动保存";
    }
  }, [status]);

  if (!draft) {
    return (
      <main className="flex flex-1 items-center justify-center text-[12.5px] text-ink-3">
        正在加载设置…
      </main>
    );
  }

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-3 border-b border-line-soft px-[var(--read-pad)] py-2">
        <button
          type="button"
          onClick={onClose}
          title="关掉设置，回到刚才那一屏"
          className="flex items-center gap-1 rounded-sm px-1.5 py-1 text-[12.5px] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ArrowLeft className="size-3.5" />
          {backLabel}
        </button>
        <h2 className="text-[14px] font-semibold text-ink">设置</h2>
        <span
          className={cn(
            "ml-auto text-[11.5px]",
            status.kind === "saved" && "text-ok",
            status.kind === "error" && "text-danger",
            status.kind === "saving" && "text-ink-2",
            status.kind === "idle" && "text-ink-3",
          )}
        >
          {statusText}
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-[var(--read-pad)] py-3">
        <div className="mx-auto w-full max-w-[var(--read-w)]" data-testid="settings">
          <CaptureSection draft={draft} patch={patch} />
          <OcrSection draft={draft} patch={patch} />
          <SearchSection draft={draft} patch={patch} />
          <InteractionSection draft={draft} patch={patch} appInfo={appInfo} />
          <SyncSection
            draft={draft}
            patch={patch}
            settings={settings}
            syncStatus={syncStatus}
            onTestSync={onTestSync}
            onSyncNow={onSyncNow}
          />
          <SnippetsSection draft={draft} patch={patch} />
          <AppearanceSection draft={draft} patch={patch} />
          <EditorToolbarSection draft={draft} patch={patch} />
          <UpdateSection
            draft={draft}
            patch={patch}
            updateInfo={updateInfo}
            onCheckUpdate={onCheckUpdate}
            onInstallUpdate={onInstallUpdate}
            onOpenRelease={onOpenRelease}
          />
          <AboutSection
            appInfo={appInfo}
            storageBytes={storageBytes}
            onClearHistory={onClearHistory}
            onOpenDataDir={onOpenDataDir}
            onQuit={onQuit}
          />
        </div>
      </div>
    </main>
  );
}
