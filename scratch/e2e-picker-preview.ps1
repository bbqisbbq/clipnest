# 快速粘贴窗（picker）的肉眼验收：排序（最新在最上）+ 图片缩略图。
#
#   go build -o bin\clipnest-dev.exe .            # 先构建
#   pwsh -STA -File scratch\e2e-picker-preview.ps1 -Exe bin\clipnest-dev.exe
#
# 步骤：沙箱 APPDATA → 造 5 条数据（3 文本 + 2 图片，含一张 >512KB 的大图）
#      → 记事本当"原窗口"→ 按热键唤起 picker → 截 picker 窗口 → 杀掉进程。
# 产物：scratch\picker-preview.png（默认，可用 -Out 改）。
param(
    [string]$Exe = "E:\default\clipnest\bin\clipnest-dev.exe",
    [string]$Root = "E:\default\clipnest",
    [string]$Out = "E:\default\clipnest\scratch\picker-preview.png"
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;using System.Text;using System.Runtime.InteropServices;using System.Collections.Generic;
public class Pk2 {
  [DllImport("user32.dll")] public static extern bool EnumWindows(P cb, IntPtr l); public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint fl, UIntPtr e);
  [DllImport("shcore.dll")] public static extern int SetProcessDpiAwareness(int v);
  public struct RECT{public int L,T,R,B;}
  public static List<IntPtr> Windows(uint pid){ var list=new List<IntPtr>();
    EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid && IsWindowVisible(h)){RECT r;if(GetWindowRect(h,out r)){list.Add(h);}}return true;},IntPtr.Zero);return list; }
  public static void Key(byte vk, bool up){ keybd_event(vk,0,up?2u:0u,UIntPtr.Zero); }
  public static void Hot(byte letter){ Key(0x11,false);Key(0x10,false);Key(letter,false);Key(letter,true);Key(0x10,true);Key(0x11,true); }
  public static string Rect(IntPtr h){ RECT r; if(!GetWindowRect(h,out r)) return "?"; return (r.R-r.L)+"x"+(r.B-r.T)+"@"+r.L+","+r.T; }
  public static RECT Get(IntPtr h){ RECT r; GetWindowRect(h,out r); return r; }
}
'@
[Pk2]::SetProcessDpiAwareness(2) | Out-Null

$sandbox = Join-Path $Root "scratch\appdata-picker-preview"
$data = Join-Path $sandbox "ClipNest"
# 安装版叫 clipnest、开发版叫 clipnest-dev：只按 "clipnest" 精确匹配会漏掉后者，
# 上一轮没杀干净的开发版会抱着单实例锁，这一轮的新实例直接退出（看着像"没找到窗口"）。
Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'clipnest*' -or $_.ProcessName -eq 'notepad' } |
    ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 900
Remove-Item -Recurse -Force $sandbox -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $data | Out-Null
@{ capture = $true; syncEnabled = $false; showOnLaunch = $false; autoStart = $false
   updateCheck = $false; hotkey = "Ctrl+Shift+J"; captureHotkey = "Ctrl+Shift+N"
   shotHotkey = "Ctrl+Shift+F11"; pasteOnPick = $true } |
    ConvertTo-Json | Set-Content (Join-Path $data "settings.json") -Encoding UTF8

Push-Location $Root
go run ./scratch/seedpicker $data
Pop-Location

$env:APPDATA = $sandbox
$env:CLIPNEST_IDLE_DESTROY = '0'
try {
    $p = Start-Process -FilePath $Exe -PassThru
    Start-Sleep -Seconds 4
    $np = Start-Process notepad -PassThru
    Start-Sleep -Seconds 2
    [Pk2]::SetForegroundWindow($np.MainWindowHandle) | Out-Null
    Start-Sleep -Milliseconds 500

    [Pk2]::Hot(0x4A)
    Start-Sleep -Milliseconds 1800

    $wins = [Pk2]::Windows([uint32]$p.Id)
    $target = [IntPtr]::Zero
    foreach ($h in $wins) {
        $r = [Pk2]::Get($h)
        Write-Host ("窗口 {0}：{1}" -f $h, [Pk2]::Rect($h))
        # picker 是 468×424 逻辑像素（高 DPI 下会放大），主窗最小 900 宽
        if (($r.R - $r.L) -lt 900 -and ($r.B - $r.T) -gt 300) { $target = $h }
    }
    if ($target -eq [IntPtr]::Zero) { throw "没找到 picker 窗口" }
    $rect = [Pk2]::Get($target)
    $bmp = New-Object System.Drawing.Bitmap ($rect.R - $rect.L), ($rect.B - $rect.T)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($rect.L, $rect.T, 0, 0, $bmp.Size)
    $bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose(); $g.Dispose()
    Write-Host "截图：$Out（$([Pk2]::Rect($target))）"
}
finally {
    Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'clipnest*' -or $_.ProcessName -eq 'notepad' } |
        ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item Env:\CLIPNEST_IDLE_DESTROY -ErrorAction SilentlyContinue
    $env:APPDATA = "$env:USERPROFILE\AppData\Roaming"
}
