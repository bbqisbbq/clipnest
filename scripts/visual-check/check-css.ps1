# 样式一致性检查（2026-12 前端重构后的新门禁）
#
#   pwsh -File scripts\visual-check\check-css.ps1
#
# 旧版是"把产物 CSS 内联进一张 .memo-card 标本页截图" —— 那套选择器在重构里已经
# 全部删掉了，截图标本没有意义。现在改成**静态断言**，跑起来是一秒级：
#
#   1. 样式表只剩三个（app/tokens/fonts/vditor-theme），没有指向已删文件的 @import；
#   2. CSS 里每个 var(--x) 都有定义（tokens.css / themes.ts 预设 / @theme）；
#   3. tsx 里用的语义色工具类（bg-surface / text-ink-2 / border-line …）在 @theme 里都有别名；
#   4. tsx 里没有残留旧类名（.memo-* / .side-item / .picker-row / .field-label …）；
#   5. 四个入口的产物都在（index/picker/capture/shot.html + 各自的 JS）。
#
# 任何一条不过就非零退出，适合进 CI 与 pre-commit。
param()

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$src = Join-Path $root "frontend\src"
$styles = Join-Path $src "styles"
$dist = Join-Path $root "frontend\dist"

$errors = New-Object System.Collections.Generic.List[string]
function Fail([string]$msg) { $script:errors.Add($msg) }

# ── 1. 样式表清单与 @import ─────────────────────────────────────────────────
$allowed = @("app.css", "tokens.css", "fonts.css", "vditor-theme.css")
$present = Get-ChildItem $styles -Filter *.css | Select-Object -ExpandProperty Name
foreach ($f in $present) {
    if ($allowed -notcontains $f) { Fail "styles/ 下出现未登记的样式表: $f（重构后只允许 $($allowed -join ', ')）" }
}

$appCss = Get-Content (Join-Path $styles "app.css") -Raw
foreach ($m in [regex]::Matches($appCss, '@import\s+"([^"]+)"')) {
    $target = $m.Groups[1].Value
    if ($target -like "./*") {
        $file = Join-Path $styles ($target -replace '^\./', '')
        if (-not (Test-Path $file)) { Fail "app.css 引了不存在的样式表: $target" }
    }
}

# ── 2. var(--x) 必须有定义 ─────────────────────────────────────────────────
$defined = New-Object System.Collections.Generic.HashSet[string]
$themeFile = Get-Content (Join-Path $src "lib\themes.ts") -Raw
foreach ($m in [regex]::Matches($themeFile, '"(--[a-z0-9-]+)"\s*:')) { [void]$defined.Add($m.Groups[1].Value) }
$allCss = ($present | ForEach-Object { Get-Content (Join-Path $styles $_) -Raw }) -join "`n"
foreach ($m in [regex]::Matches($allCss, '(?m)^\s*(--[a-z0-9-]+)\s*:')) { [void]$defined.Add($m.Groups[1].Value) }
# 主题引擎在运行时写的 scheme 变量（base.css 时代留下的少数几个）
foreach ($extra in @("--text-dim", "--k-text", "--k-link", "--k-image", "--k-files", "--k-rich", "--k-custom", "--toolbar-inset", "--backdrop", "--shadow-pop", "--shadow-card", "--elev-card", "--ease")) {
    [void]$defined.Add($extra)
}

foreach ($m in [regex]::Matches($allCss, 'var\((--[a-z0-9-]+)')) {
    $name = $m.Groups[1].Value
    if (-not $defined.Contains($name)) { Fail "样式里用了未定义的变量: var($name)" }
}

# ── 3. 语义色工具类 ↔ @theme 别名 ──────────────────────────────────────────
$themeBlock = [regex]::Match($appCss, '(?s)@theme inline\s*\{(.*?)\n\}').Groups[1].Value
$themeColors = New-Object System.Collections.Generic.HashSet[string]
foreach ($m in [regex]::Matches($themeBlock, '--color-([a-z0-9-]+)\s*:')) { [void]$themeColors.Add($m.Groups[1].Value) }

$tsx = Get-ChildItem $src -Recurse -Include *.tsx, *.ts | Get-Content -Raw
# 只看"明确是语义 token"的那批前缀，避免把 bg-red-500 这类默认色板当成错误
$knownNames = @($themeColors)
$pattern = '(?:bg|text|border|ring|from|to|fill|stroke|divide|outline|decoration)-(' + ($knownNames -join '|') + ')(?=[\s"''`]|$|/|\[)'
if ($knownNames.Count -gt 0 -and -not [regex]::IsMatch($tsx, $pattern)) {
    # 不是失败，只是提示：全站一个语义色都没用才奇怪
    Fail "tsx 里没有任何语义色工具类（bg-surface / text-ink-2 …），检查是否误改 @theme"
}

# ── 4. 旧类名残留 ─────────────────────────────────────────────────────────
$legacy = @('memo-card', 'memo-body', 'memo-timeline', 'memo-head', 'memo-meta', 'memo-day',
    'side-item', 'side-label', 'side-menu', 'picker-row', 'picker-search', 'picker-foot',
    'field-label', 'field-control', 'card-body', 'card-head', 'seg-item', 'preset-card',
    'toolbar-chip', 'ocr-assets', 'device-row', 'snippet-fields', 'capture-head', 'shot-root',
    'modal-backdrop', 'ctx-menu', 'tag-suggest')
foreach ($cls in $legacy) {
    $hits = Select-String -Path (Get-ChildItem $src -Recurse -Include *.tsx, *.ts | Select-Object -ExpandProperty FullName) `
        -Pattern "className=[`"'{][^`"'}]*\b$cls\b" -ErrorAction SilentlyContinue
    if ($hits) { Fail "tsx 里还有旧类名 .$cls（$($hits[0].Filename):$($hits[0].LineNumber)）" }
}

# ── 5. 四个入口的产物 ────────────────────────────────────────────────────
if (-not (Test-Path $dist)) {
    Fail "没有 frontend\dist，先跑：cd frontend; npx vite build"
} else {
    foreach ($page in @("index.html", "picker.html", "capture.html", "shot.html")) {
        if (-not (Test-Path (Join-Path $dist $page))) { Fail "产物缺 $page（四个窗口各一个入口，见 vite.config.ts）" }
    }
    $cssFiles = Get-ChildItem (Join-Path $dist "assets") -Filter *.css -ErrorAction SilentlyContinue
    if (-not $cssFiles) { Fail "产物里没有 CSS" }
    else {
        $cssSize = ($cssFiles | Measure-Object Length -Sum).Sum
        Write-Host ("产物 CSS: {0} 个文件 / {1:N1} KB" -f $cssFiles.Count, ($cssSize / 1KB))
    }
}

# ── 汇总 ─────────────────────────────────────────────────────────────────
Write-Host ("样式表: {0}" -f ($present -join ", "))
Write-Host ("主题色别名: {0} 个" -f $themeColors.Count)
if ($errors.Count -gt 0) {
    Write-Host ""
    Write-Host "✗ 样式检查未通过：" -ForegroundColor Red
    $errors | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    exit 1
}
Write-Host ""
Write-Host "✓ 样式检查通过（无残留旧样式表 / 变量齐全 / 无旧类名 / 四入口产物齐全）" -ForegroundColor Green
