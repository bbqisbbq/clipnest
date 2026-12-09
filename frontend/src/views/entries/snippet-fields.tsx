import { useEffect, useState } from "react";
import { ClipService, type Entry } from "../../lib/api";
import { Button } from "../../ui/button";
import { Input } from "../../ui/field";
import { cn } from "../../lib/utils";

// 片段的额外编辑项。统一类型下片段没有自己的页面，
// 但它的"编辑入口"确实和手写备忘不同 —— 这里就是那个差异的落点。

export default function SnippetFields({
  entry,
  onSaved,
  onNotify,
}: {
  entry: Entry;
  onSaved: () => void;
  onNotify: (msg: string) => void;
}) {
  const [trigger, setTrigger] = useState(entry.triggerKey ?? "");
  const [caseSensitive, setCaseSensitive] = useState(!!entry.caseSensitive);
  const [keepTrigger, setKeepTrigger] = useState(!!entry.keepTrigger);
  const [apps, setApps] = useState((entry.apps ?? []).join(", "));
  const [excludeApps, setExcludeApps] = useState((entry.excludeApps ?? []).join(", "));
  const [group, setGroup] = useState(entry.groupName ?? "");
  const [busy, setBusy] = useState(false);

  // 切换到另一条时重置表单
  useEffect(() => {
    setTrigger(entry.triggerKey ?? "");
    setCaseSensitive(!!entry.caseSensitive);
    setKeepTrigger(!!entry.keepTrigger);
    setApps((entry.apps ?? []).join(", "));
    setExcludeApps((entry.excludeApps ?? []).join(", "));
    setGroup(entry.groupName ?? "");
  }, [entry.id, entry.triggerKey, entry.caseSensitive, entry.keepTrigger, entry.apps, entry.excludeApps, entry.groupName]);

  const save = async () => {
    setBusy(true);
    try {
      // 只交这几个字段：以前是 `SaveEntry({...entry, ...})` 整行回写，
      // 详情页里那份 entry 可能已经过期（正文改过没存、同步拉回了对端修改），
      // 一保存就把内容/标签/置顶一起盖回去。
      await ClipService.SetSnippetFields(entry.id, {
        trigger: trigger.trim(),
        caseSensitive,
        keepTrigger,
        apps: splitCsv(apps),
        excludeApps: splitCsv(excludeApps),
        groupName: group.trim(),
      });
      onNotify("片段设置已保存");
      onSaved();
    } catch (err) {
      onNotify(`保存失败：${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1.5 rounded-sm border border-line-soft bg-void/25 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="w-[42px] shrink-0 text-[11.5px] text-ink-3" title="在任意输入框里打这个缩写，就会展开成这条内容">
          缩写
        </label>
        <Input
          placeholder="例如 addr-"
          value={trigger}
          onChange={(e) => setTrigger(e.target.value)}
          className="w-[132px] font-mono"
        />
        <Check
          checked={caseSensitive}
          onChange={setCaseSensitive}
          label="区分大小写"
          title="区分大小写时，Addr- 和 addr- 算两个"
        />
        <Check checked={keepTrigger} onChange={setKeepTrigger} label="保留缩写" title="展开后是否保留你打的缩写本身" />
        <Button variant="primary" size="sm" onClick={() => void save()} disabled={busy} className="ml-auto">
          {busy ? "保存中…" : "保存片段设置"}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="w-[42px] shrink-0 text-[11.5px] text-ink-3" title="只在列出的程序里展开（留空 = 全部）">
          仅在此
        </label>
        <Input placeholder="wechat.exe, chrome.exe" value={apps} onChange={(e) => setApps(e.target.value)} className="w-[160px]" />
        <label className="w-[28px] shrink-0 text-[11.5px] text-ink-3" title="在这些程序里不展开">
          排除
        </label>
        <Input placeholder="keepass.exe" value={excludeApps} onChange={(e) => setExcludeApps(e.target.value)} className="w-[132px]" />
        <label className="w-[28px] shrink-0 text-[11.5px] text-ink-3">分组</label>
        <Input placeholder="例如 话术" value={group} onChange={(e) => setGroup(e.target.value)} className="w-[110px]" />
      </div>
    </div>
  );
}

function Check({
  checked,
  onChange,
  label,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  title?: string;
}) {
  return (
    <label title={title} className={cn("flex cursor-default items-center gap-1 text-[11.5px] text-ink-2")}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-3.5 accent-[var(--accent)]"
      />
      {label}
    </label>
  );
}

function splitCsv(text: string): string[] {
  return text
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
