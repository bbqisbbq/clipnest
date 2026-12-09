import { FolderOpen, Trash2 } from "lucide-react";
import type { AppInfo } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import { Button } from "../../ui/button";
import { Section } from "./ui";

// 「数据与关于」分区：版本 / 占用 / 数据目录，以及清空历史、打开目录、退出。
// 只读 App 传来的元信息，不碰设置草稿，所以没有 patch。

export default function AboutSection({
  appInfo,
  storageBytes,
  onClearHistory,
  onOpenDataDir,
  onQuit,
}: {
  appInfo: AppInfo | null;
  storageBytes: number;
  onClearHistory: () => void;
  onOpenDataDir: () => void;
  onQuit: () => void;
}) {
  return (
    <Section title="数据与关于" desc="所有数据都在本机（SQLite 数据库），不同步时不会产生任何网络请求。">
      <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1.5 py-1 text-[12px]">
        <dt className="text-ink-3">版本</dt>
        <dd className="text-ink-2">v{appInfo?.version ?? "0.1.0"}</dd>
        <dt className="text-ink-3">数据占用</dt>
        <dd className="tabular-nums text-ink-2">{formatBytes(storageBytes)}</dd>
        <dt className="text-ink-3">数据目录</dt>
        <dd className="break-all font-mono text-[11px] text-ink-3">{appInfo?.dataDir ?? "-"}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-2 pt-2.5">
        <Button variant="ghost" size="sm" onClick={onOpenDataDir}>
          <FolderOpen className="size-3.5" />
          打开数据目录
        </Button>
        <Button variant="danger" size="sm" onClick={onClearHistory}>
          <Trash2 className="size-3.5" />
          清空未收藏的历史
        </Button>
        <Button variant="danger" size="sm" onClick={onQuit}>
          退出 ClipNest
        </Button>
      </div>
    </Section>
  );
}
