import type { AppInfo, Settings } from "../../lib/api";
import HotkeyInput from "./hotkey-input";
import { Section, Row, Switch, type SettingsPatch } from "./ui";

// 「交互与启动」分区：三个快捷键、粘贴行为、弹窗透明度、开机自启。
// appInfo 只用来在自启提示里带上当前注册的命令行。

export default function InteractionSection({
  draft,
  patch,
  appInfo,
}: {
  draft: Settings;
  patch: SettingsPatch;
  appInfo: AppInfo | null;
}) {
  const transparency = draft.captureTransparency ?? 0;
  return (
    <Section title="交互与启动" desc="快速粘贴窗在光标处弹出，选中后直接粘进当前程序。">
      <Row label="快速粘贴快捷键" tip="点一下然后按下组合键即可录制；留空表示不注册全局快捷键。">
        <HotkeyInput value={draft.hotkey} onChange={(v) => patch({ hotkey: v })} />
      </Row>
      {/* 这个快捷键以前只存在于 settings 里：界面没入口，改它得手改 settings.json */}
      <Row
        label="「记一笔」快捷键"
        tip="在光标处弹出小编辑框，Enter 保存、Esc 关闭；留空表示不注册。撞上别的软件时保存会报错。"
      >
        <HotkeyInput value={draft.captureHotkey} onChange={(v) => patch({ captureHotkey: v })} />
      </Row>
      <Row
        label="截图快捷键"
        tip="按下后整屏冻结、拖动框选，松开就存成一条图片条目（顺手进剪贴板）。Esc 取消；留空表示不注册。"
      >
        <HotkeyInput value={draft.shotHotkey} onChange={(v) => patch({ shotHotkey: v })} />
      </Row>
      <Row label="截图后复制到剪贴板" tip="截完立刻能 Ctrl+V 粘出去。关掉则只存进历史，需要时在列表里点复制。">
        <Switch checked={draft.copyShotToClipboard} onChange={(v) => patch({ copyShotToClipboard: v })} />
      </Row>
      <Row
        label="「记一笔」弹窗透明"
        tip="弹窗窗口本身一直是透明的（只是四角透出桌面），这项调卡片底色的透明程度：越大越能看见背后的窗口。0% 是实心卡片；100% 卡片完全透掉，只剩文字和一圈细边。开启后窗口背后会有一层 Windows 的亚克力（Acrylic）合成层，自带模糊，所以看起来是磨砂玻璃而不是纯通透——这是 WebView2 上让半透明生效的唯一办法。超过 ~50% 后文字直接压在你背后的内容上，遇到花背景会看不清；浅色主题 + 背后是白文档时会白叠白，看不出区别。"
      >
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={transparency}
          aria-label="「记一笔」弹窗透明"
          onChange={(e) => patch({ captureTransparency: Number(e.target.value) })}
          className="h-1 w-[132px] cursor-pointer appearance-none rounded-full accent-[var(--accent)]"
        />
        <span className={`w-8 text-right text-[11.5px] tabular-nums ${transparency > 0 ? "text-ink-2" : "text-ink-3"}`}>
          {transparency > 0 ? `${transparency}%` : "关"}
        </span>
      </Row>
      <Row label="选中后自动粘贴" tip="关闭后只写入剪贴板，需要自己按 Ctrl+V。">
        <Switch checked={draft.pasteOnPick} onChange={(v) => patch({ pasteOnPick: v })} />
      </Row>
      <Row label="启动时打开管理窗口" tip="关闭则启动后只驻留托盘。">
        <Switch checked={draft.showOnLaunch} onChange={(v) => patch({ showOnLaunch: v })} />
      </Row>
      <Row
        label="开机自动启动"
        tip={
          appInfo?.autoStartTarget
            ? `登录 Windows 时自动运行（写入 HKCU\\...\\Run），以 --background 参数启动，只驻留托盘不弹窗。当前命令：${appInfo.autoStartTarget}`
            : "登录 Windows 时自动运行（写入 HKCU\\...\\Run），以 --background 参数启动，只驻留托盘不弹窗。"
        }
      >
        <Switch checked={draft.autoStart} onChange={(v) => patch({ autoStart: v })} />
      </Row>
    </Section>
  );
}
