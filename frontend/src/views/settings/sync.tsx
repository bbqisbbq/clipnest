import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ClipService } from "../../lib/api";
import type { Settings, SyncPanel, SyncStatus } from "../../lib/api";
import { formatBytes, formatDateTime } from "../../lib/format";
import { Button } from "../../ui/button";
import { Input } from "../../ui/field";
import { Badge } from "../../ui/kbd";
import { cn } from "../../lib/utils";
import { Section, Row, Switch, type SettingsPatch } from "./ui";

// 「云同步」分区：WebDAV 连接参数、同步间隔、设备包面板。
// 面板数据（panel）与「测试连接」结果（testing / testResult）是本分区专有状态；
// draft 与落盘由 settings-view 管（自动保存，没有撤销）。

export default function SyncSection({
  draft,
  patch,
  settings,
  syncStatus,
  onTestSync,
  onSyncNow,
}: {
  draft: Settings;
  patch: SettingsPatch;
  /** 已保存的设置（按钮可用性按已保存值判断，与原来语义一致） */
  settings: Settings | null;
  syncStatus: SyncStatus | null;
  onTestSync: () => Promise<string>;
  onSyncNow: () => void;
}) {
  const [panel, setPanel] = useState<SyncPanel | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState("");

  // 设备面板：进设置页拉一次，每次同步结束再刷新
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const next = await ClipService.GetSyncPanel();
        if (alive) setPanel(next);
      } catch {
        /* 未配置同步时忽略 */
      }
    })();
    return () => {
      alive = false;
    };
  }, [syncStatus?.lastSync, syncStatus?.inProgress]);

  const runTest = async () => {
    setTesting(true);
    setTestResult("");
    try {
      setTestResult(await onTestSync());
    } catch (err) {
      setTestResult(`失败：${String(err)}`);
    } finally {
      setTesting(false);
    }
  };

  const lastSync = syncStatus?.lastSync ? formatDateTime(syncStatus.lastSync) : "从未同步";
  // 远端有没有"别的设备"：只有本机一个包时，同步成功也不代表数据在流动
  const peerCount = (panel?.devices ?? []).filter((d) => !d.self).length;

  return (
    <Section title="云同步（WebDAV · 每台机器一个包）" desc="把整份历史打成自己的一个 zip 包，按内容哈希与其他机器合并。">
      <Row label="启用同步" tip="开启后会定时拉取并上传；同一内容在多台机器上会合并为一条。">
        <Switch checked={draft.syncEnabled} onChange={(v) => patch({ syncEnabled: v })} />
      </Row>
      <Row label="服务器地址" tip="WebDAV 目录，例如 https://dav.jianguoyun.com/dav/ClipNest 。" stacked>
        <Input
          value={draft.syncUrl}
          placeholder="https://dav.example.com/dav/ClipNest"
          onChange={(e) => patch({ syncUrl: e.target.value })}
          className="w-full"
        />
      </Row>
      <div className="grid grid-cols-2 gap-2 py-1">
        <label className="flex flex-col gap-1">
          <span className="text-[11.5px] text-ink-3">用户名</span>
          <Input value={draft.syncUser} onChange={(e) => patch({ syncUser: e.target.value })} className="w-full" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1 text-[11.5px] text-ink-3">
            密码
            <span className="text-ink-3/70" title="明文保存在本机配置文件中，请勿使用主账号密码。">
              （明文存本机）
            </span>
          </span>
          <Input
            type="password"
            value={draft.syncPass}
            onChange={(e) => patch({ syncPass: e.target.value })}
            className="w-full"
          />
        </label>
      </div>

      <Row
        label="自动同步间隔"
        tip="分钟，默认 120；0 = 只在手动点击时同步，最多 1440（一天）。同步包现在是全量的（库里所有条目），所以间隔不必太密：本机内容没变化时不会重复上传。"
      >
        <input
          type="number"
          min={0}
          max={1440}
          step={30}
          value={draft.syncIntervalMin}
          onChange={(e) => patch({ syncIntervalMin: Number(e.target.value) || 0 })}
          className="h-7 w-[88px] rounded-sm border border-line bg-void/45 px-2 text-right font-mono text-[12px] text-ink focus:border-accent-line focus:outline-none"
        />
        <span className="text-[11.5px] text-ink-3">分钟</span>
      </Row>
      <Row
        label="同步设置项"
        tip="把采集开关、快捷键、粘贴行为与外观一起同步（不含本机专属项：WebDAV 地址/密码、开机自启、启动即显示）。改设置时以最近修改的那台机器为准。"
      >
        <Switch checked={draft.syncSettings} onChange={(v) => patch({ syncSettings: v })} disabled={!draft.syncEnabled} />
      </Row>

      <div className="flex flex-wrap items-center gap-2 pt-2.5">
        <Button variant="ghost" size="sm" onClick={() => void runTest()} disabled={testing}>
          {testing ? "测试中…" : "测试连接"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onSyncNow}
          disabled={!draft.syncEnabled || syncStatus?.inProgress || !settings}
        >
          <RefreshCw className={cn("size-3.5", syncStatus?.inProgress && "animate-spin")} />
          {syncStatus?.inProgress ? "同步中…" : "立即同步"}
        </Button>
        <span className="text-[11.5px] text-ink-3">
          {syncStatus?.lastError ? (
            <span className="text-danger">{syncStatus.lastError}</span>
          ) : (
            <>
              <span>{lastSync}</span>
              {syncStatus?.lastResult ? <span>· {syncStatus.lastResult}</span> : null}
              {syncStatus?.devices ? (
                <span>{syncStatus.devices > 1 ? `· ${syncStatus.devices} 台设备` : "· 只有本机"}</span>
              ) : null}
            </>
          )}
        </span>
      </div>
      {testResult ? (
        <p className="mt-1.5 rounded-sm bg-void/40 px-2 py-1.5 text-[11px] text-ink-2">{testResult}</p>
      ) : null}

      {/* panel.message 以前只写进状态、从来没人渲染：列目录失败、目录里有认不出的文件、
          "隔壁目录里也有 clipnest_data（地址填错一层）"全都被吞掉了。 */}
      {panel?.message ? (
        <p className="mt-1.5 rounded-sm bg-warn/10 px-2 py-1.5 text-[11px] leading-relaxed text-warn">{panel.message}</p>
      ) : null}

      {panel && (panel.devices ?? []).length > 0 ? (
        <div className="mt-2 overflow-hidden rounded-sm border border-line-soft">
          <div className="grid grid-cols-[minmax(0,1.4fr)_72px_116px_56px_minmax(0,1fr)] gap-2 border-b border-line-soft bg-surface-2/60 px-2 py-1 text-[10.5px] text-ink-3">
            <span>设备</span>
            <span>包大小</span>
            <span>最后更新</span>
            <span>记录</span>
            <span>本轮拉取</span>
          </div>
          {(panel.devices ?? []).map((d) => (
            <div
              key={d.name}
              className={cn(
                "grid grid-cols-[minmax(0,1.4fr)_72px_116px_56px_minmax(0,1fr)] items-center gap-2 border-b border-line-soft/50 px-2 py-1 text-[11px] last:border-b-0",
                d.self ? "bg-accent-tint/40" : "",
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-ink-2" title={d.name}>
                  {d.device}
                </span>
                {d.self ? <Badge tone="accent">本机</Badge> : null}
              </span>
              <span className="font-mono text-[10.5px] tabular-nums text-ink-3">{formatBytes(d.bytes)}</span>
              <span className="text-[10.5px] text-ink-3">{d.updatedAt ? formatDateTime(String(d.updatedAt)) : "—"}</span>
              <span className="tabular-nums text-ink-3">{d.items ? d.items : "—"}</span>
              <span className="text-[10.5px] text-ink-3">
                {d.pulledNew || d.pulledUpdated || d.deleted
                  ? `${d.pulledNew} 新增 / ${d.pulledUpdated} 更新${d.deleted ? ` / ${d.deleted} 删除` : ""}`
                  : "—"}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {panel?.configured && peerCount === 0 ? (
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">
          远端目前只有本机这一个包，没有可拉取的内容。另一台机器上也要在「设置 → 云同步」里打开同步、填
          <strong className="text-ink-2">同一个</strong>
          目录与账号，并点一次「立即同步」——它的包出现在上面这张表里之后，这边才会拉到东西。如果那边已经点过却仍不出现，先在那台机器上用「测试连接」看是连上了还是报错。
        </p>
      ) : null}

      {panel?.last?.at ? (
        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">
          上次同步 {formatDateTime(String(panel.last.at))} · 耗时 {panel.last.durationMs} ms · 拉取{" "}
          {panel.last.pulledNew} 新增 / {panel.last.pulledUpdated} 更新
          {panel.last.deletedLocal ? ` / ${panel.last.deletedLocal} 删除` : ""} ·{" "}
          {panel.last.pushed ? `上传 ${formatBytes(panel.last.pushedBytes)}` : "未上传"}
          {panel.last.note ? `（${panel.last.note}）` : ""}
          {panel.last.settingsPulled ? " · 采纳远端设置" : ""}
          {panel.last.settingsPushed ? " · 已上传设置" : ""}
        </p>
      ) : null}
    </Section>
  );
}
