import { useMemo } from "react";
import { Check } from "lucide-react";
import type { Settings } from "../../lib/api";
import { THEME_PRESETS, checkContrast, presetByID } from "../../lib/themes";
import { Textarea } from "../../ui/field";
import { cn } from "../../lib/utils";
import { Section, Row, Segmented, type SettingsPatch } from "./ui";

// 「外观」分区：深浅方案、配色预设、自定义 CSS，外加一个对比度自检。
// 对比度（WCAG AA 4.5:1）按当前草稿选中的预设现算 —— 把原来写在单测里的检查
// 变成界面提示，切预设立刻能看到结果。

export default function AppearanceSection({ draft, patch }: { draft: Settings; patch: SettingsPatch }) {
  const contrast = useMemo(() => checkContrast(presetByID(draft.themePreset).tokens), [draft.themePreset]);

  return (
    <Section title="外观" desc="配色预设 + 可选的深浅方案 + 你自己的 CSS。三者叠加生效，改动会自动保存。">
      <Row label="深浅" tip="跟随系统会随 Windows 的深色/浅色设置自动切换；选了预设时以预设的明暗为准。">
        <Segmented
          value={(draft.theme ?? "system") as "system" | "dark" | "light"}
          onChange={(v) => patch({ theme: v })}
          options={[
            { v: "system", label: "跟随系统" },
            { v: "dark", label: "深色" },
            { v: "light", label: "浅色" },
          ]}
        />
      </Row>

      <div className="py-2">
        <div className="mb-1.5 text-[12.5px] text-ink-2">配色预设</div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(148px,1fr))] gap-2">
          {THEME_PRESETS.map((preset) => {
            const on = (draft.themePreset ?? "default-dark") === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => patch({ themePreset: preset.id })}
                title={preset.note}
                className={cn(
                  "flex flex-col gap-1.5 rounded-sm border p-2 text-left transition-colors",
                  on ? "border-accent-line bg-accent-tint" : "border-line-soft hover:border-line",
                )}
              >
                <span
                  className="flex h-9 items-center gap-1 rounded-xs px-2"
                  style={{ background: preset.tokens["--bg"] }}
                >
                  <i className="size-2.5 rounded-full" style={{ background: preset.tokens["--surface-2"] }} />
                  <i className="size-2.5 rounded-full" style={{ background: preset.tokens["--text"] }} />
                  <i className="size-2.5 rounded-full" style={{ background: preset.tokens["--accent"] }} />
                  {on ? <Check className="ml-auto size-3 text-accent" /> : null}
                </span>
                <span className="text-[12px] text-ink">{preset.name}</span>
                <span className="line-clamp-2 text-[10.5px] leading-snug text-ink-3">{preset.note}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="py-2">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[12.5px] text-ink-2">自定义 CSS</span>
          <button
            type="button"
            onClick={() => patch({ themeCustomCss: "" })}
            className="text-[11.5px] text-ink-3 transition-colors hover:text-ink-2"
          >
            清空
          </button>
        </div>
        <Textarea
          rows={5}
          placeholder={":root { --accent: #ff7a59; }\n.side { border-right: 1px solid var(--accent-line); }"}
          value={draft.themeCustomCss ?? ""}
          onChange={(e) => patch({ themeCustomCss: e.target.value })}
          className="w-full font-mono text-[11.5px]"
        />
        <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
          只作用于本机。为安全起见会自动去掉 @import 与远程 url()；可用变量见预设里那些 -- 开头的名字。
        </p>
      </div>

      {contrast.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 border-t border-line-soft pt-2">
          {contrast.map((c) => (
            <span
              key={c.label}
              className={cn(
                "rounded-full border px-1.5 py-0.5 text-[10.5px] tabular-nums",
                c.ok ? "border-ok/30 bg-ok/10 text-ok" : "border-warn/35 bg-warn/10 text-warn",
              )}
            >
              {c.ok ? "✓" : "!"} {c.label} {c.ratio}:1
            </span>
          ))}
        </div>
      ) : null}
    </Section>
  );
}
