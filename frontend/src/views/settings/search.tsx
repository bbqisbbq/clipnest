import { useCallback, useEffect, useState } from "react";
import { Events } from "../../lib/runtime";
import type { EmbedProgress, EmbedStatus, Settings } from "../../lib/api";
import { ClipService, EventNames } from "../../lib/api";
import { Button } from "../../ui/button";
import { cn } from "../../lib/utils";
import { Section, Row, Switch, type SettingsPatch } from "./ui";

// 「搜索」分区：语义搜索的开关与资源。
//
// 这个功能对用户是**不可见的** —— 主界面搜索框一点没变，只是搜得更到
// （"云端传不上去"也能找到那条同步失败的笔记）。所以设置里需要一处能解释它、
// 也能关掉它的地方（有人就是要精确匹配）。

export default function SearchSection({ draft, patch }: { draft: Settings; patch: SettingsPatch }) {
  const [status, setStatus] = useState<EmbedStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<EmbedProgress | null>(null);
  const [error, setError] = useState("");

  const check = useCallback(async () => {
    try {
      setStatus(await ClipService.EmbedStatus());
    } catch (err) {
      setStatus({
        enabled: false,
        ready: false,
        compiled: false,
        done: 0,
        pending: 0,
        failed: 0,
        reason: String(err),
      });
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  // 下载进度由后端推事件（23MB 在慢网要几十秒）
  useEffect(() => {
    const off = Events.On(EventNames.EmbedProgress, (ev) => {
      const p = ev.data as EmbedProgress | null;
      if (!p) return;
      setProgress(p);
      if (p.stage === "done") {
        setBusy(false);
        void check();
      }
    });
    return () => off();
  }, [check]);

  // 编码队列跑起来后进度会一直变：只在"有活没干完"时轮询，干完就停
  // （不做一个永远开着的定时器）。
  useEffect(() => {
    if (!status?.pending) return;
    const t = window.setInterval(() => void check(), 3000);
    return () => window.clearInterval(t);
  }, [status?.pending, check]);

  const openAssets = async () => {
    setBusy(true);
    try {
      await ClipService.OpenEmbedAssetsDir();
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    setBusy(true);
    setError("");
    setProgress({ stage: "download", received: 0, total: 0, text: "正在连接…" });
    try {
      await ClipService.DownloadEmbedAssets();
      await check();
    } catch (err) {
      setError(`下载失败：${String(err)}`);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  };

  const percent =
    progress && progress.total > 0 && progress.stage === "download"
      ? Math.min(100, Math.round((progress.received * 100) / progress.total))
      : null;

  const compiled = status?.compiled ?? true;
  const enabled = draft.embedSearch ?? true;

  return (
    <Section
      title="搜索"
      desc="除了按字面找，还能按意思找 —— 「记住过的那段 nginx 配置」这种记不清原话的搜索也能命中。全在本机算，不联网。"
    >
      <Row
        label="语义搜索"
        tip="打开后，搜索框会同时走两条路：字面匹配（原来那套）+ 向量相似度，按名次融合排序。实测：一批「记不住原话」的查询里，字面命中 0%，向量能把三分之二的目标排进前五。关掉就是纯字面搜索。"
      >
        <Switch checked={enabled} onChange={(v) => patch({ embedSearch: v })} />
      </Row>

      {enabled ? (
        <Row
          label="语义模型"
          stacked
          tip="bge-small-zh-v1.5（INT8，约 23MB）+ onnxruntime。一键下载会校验 SHA256 后解压到数据目录的 embed/ 下；也可以自己把 onnxruntime.dll、embed_model.onnx、embed_vocab.txt 放进去再点「重新检查」。模型会话不常驻：闲置五分钟后自动释放，下次用到再加载（0.25 秒）。"
        >
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "max-w-full truncate rounded-full border px-1.5 py-0.5 text-[11px]",
                  status?.ready ? "border-ok/30 bg-ok/10 text-ok" : "border-warn/35 bg-warn/10 text-warn",
                )}
              >
                {status === null
                  ? "正在检查…"
                  : !compiled
                    ? "这个构建没带引擎（需要 Windows + cgo）"
                    : status.ready
                      ? `已就绪 · 已索引 ${status.done} 条${status.pending ? `，还有 ${status.pending} 条在编` : ""}${status.failed ? `，${status.failed} 条失败` : ""}`
                      : status.reason || "资源不全"}
              </span>
              {status?.ready ? null : (
                <Button variant="primary" size="sm" onClick={() => void download()} disabled={busy || !compiled}>
                  {busy ? "下载中…" : "一键下载（23 MB）"}
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => void openAssets()} disabled={busy}>
                打开资源目录
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void check()} disabled={busy}>
                重新检查
              </Button>
            </div>
            {progress && !status?.ready ? (
              <p className="text-[11px] text-ink-3">
                {progress.text}
                {percent !== null ? `（${percent}%）` : ""}
              </p>
            ) : null}
            {error ? <p className="text-[11px] text-danger">{error}</p> : null}
          </div>
        </Row>
      ) : null}

      <Row
        label="向量留在本机"
        tip="向量是本机派生物：不进同步包、不参与内容哈希。换台机器装上同一个模型会自动重算（每条约 6 毫秒），不需要同步那 5MB。"
      >
        <span className="text-[11.5px] text-ink-3">不随同步包外传</span>
      </Row>
    </Section>
  );
}
