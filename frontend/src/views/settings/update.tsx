import { useState } from "react";
import type { Settings, UpdateInfo } from "../../lib/api";
import { Button } from "../../ui/button";
import { Section, Row, Switch, type SettingsPatch } from "./ui";

// 「更新」分区：自动检查开关、手动检查 / 安装 / 打开发布页。
// checking 是本分区专有状态；updateInfo 由 App 传入（顶部提示条也要用）。

export default function UpdateSection({
  draft,
  patch,
  updateInfo,
  onCheckUpdate,
  onInstallUpdate,
  onOpenRelease,
}: {
  draft: Settings;
  patch: SettingsPatch;
  updateInfo: UpdateInfo | null;
  onCheckUpdate: () => Promise<UpdateInfo>;
  onInstallUpdate: () => void;
  onOpenRelease: () => void;
}) {
  const [checking, setChecking] = useState(false);

  const runCheckUpdate = async () => {
    setChecking(true);
    try {
      await onCheckUpdate();
    } finally {
      setChecking(false);
    }
  };

  return (
    <Section title="更新" desc="从 GitHub Releases 检查新版本，下载后静默安装并重启。">
      <Row label="自动检查更新" tip="启动 8 秒后检查一次 GitHub 上的最新发布。发现新版本会在窗口顶部提示。">
        <Switch checked={draft.updateCheck} onChange={(v) => patch({ updateCheck: v })} />
      </Row>
      <div className="flex flex-wrap items-center gap-2 pt-2.5">
        <Button variant="ghost" size="sm" onClick={() => void runCheckUpdate()} disabled={checking}>
          {checking ? "检查中…" : "检查更新"}
        </Button>
        <Button variant="primary" size="sm" onClick={onInstallUpdate} disabled={!updateInfo?.available}>
          下载并安装
        </Button>
        <Button variant="ghost" size="sm" onClick={onOpenRelease}>
          打开发布页
        </Button>
        <span className="text-[11.5px] text-ink-3">
          {updateInfo?.error ? (
            <span className="text-danger">{updateInfo.error}</span>
          ) : updateInfo?.available ? (
            <span className="text-ok">
              发现 v{updateInfo.version}（当前 v{updateInfo.current}）
            </span>
          ) : updateInfo?.checked ? (
            <span>已是最新（v{updateInfo.current}）</span>
          ) : (
            <span>尚未检查</span>
          )}
        </span>
      </div>
    </Section>
  );
}
