# 打 Android APK（本机专用：Windows 宿主 + MI 8 真机验收）
#
#   pwsh -File scripts\build-android.ps1                 # 出 APK
#   pwsh -File scripts\build-android.ps1 -Reinstall      # 出完直接 adb install -r
#
# 为什么要这个脚本，而不是直接 `mygo build -platform android`：
#
# 1. **mygo 0.10.0 的 Android 模板缺 `gradlew.bat`**。模板里只有 POSIX 的 `gradlew`，
#    而 CLI 在 Windows 上会去 fork `.mygo\android\gradlew.bat` —— 它自己不会生成，
#    于是每次干净构建都失败在 `fork/exec ...: The system cannot find the file specified`。
#    这里在调 CLI **之前**先把 `.mygo\android\` 建出来并放一份 batch 包装脚本
#    （CLI 同步模板时不删多余文件，所以这份会一直留着）。
#
# 2. **这台手机（MI 8 / Android 10 / WebView 83）没有 DOCUMENT_START_SCRIPT**。
#    MyGo 靠它把 `window.mygo` 这个 bridge 注入页面；注不进去，页面就是一片黑 +
#    `mygo: runtime not found`。退路是在 `onPageStarted` 里手动 evaluateJavascript
#    同一份脚本。Kotlin 宿主在 mygo 模块的 `internal/mobile/android`，而 CLI 把模板
#    **编进二进制**（embed），所以补丁打在模块副本上、再用这份副本编一个 CLI。
#    `.mygo-fork\mygo` 就是那份副本（gitignore），本脚本负责"没有就创建、有就校验"。
param(
    [string]$Root = (Split-Path -Parent $PSScriptRoot),
    [switch]$Reinstall,
    [string]$MyGoVersion = "v0.10.0"
)
$ErrorActionPreference = "Stop"
$fork = Join-Path $Root ".mygo-fork\mygo"
$kt = Join-Path $fork "internal\mobile\android\mygo\src\main\java\dev\mygo\WebWindow.kt"
$cliDir = Join-Path $env:TEMP "mygo-cli-tool"
$cli = Join-Path $cliDir "mygo.exe"

Write-Host "=== 1. 准备打了补丁的 mygo 副本（$MyGoVersion）==="
if (-not (Test-Path $kt)) {
    $src = Join-Path (go env GOMODCACHE) "github.com\egoist\mygo@$MyGoVersion"
    if (-not (Test-Path $src)) { throw "找不到 $src：先 go mod download github.com/egoist/mygo@$MyGoVersion" }
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $fork) | Out-Null
    Copy-Item $src $fork -Recurse -Force
    Get-ChildItem -Recurse $fork -File | ForEach-Object { $_.IsReadOnly = $false }
    Write-Host "   已从模块缓存复制"
}
$text = Get-Content $kt -Raw
if ($text -notmatch 'fallbackScripts') {
    $field = @'
    private var scripts = ArrayList<ScriptHandler>()
'@
    $text = $text.Replace($field, @'
    private var scripts = ArrayList<ScriptHandler>()
    /** 老 WebView 上没有 DOCUMENT_START_SCRIPT 时的退路：这些脚本在 onPageStarted 手动注入。 */
    private var fallbackScripts: List<String> = emptyList()
'@)
    $text = $text.Replace(@'
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        for ((i, src) in sources.withIndex()) {
'@, @'
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            // 老 WebView（Android 10 出厂自带的 83 就没有）拿不到 addDocumentStartJavaScript，
            // bridge 脚本从不下发 → 页面白屏 + "runtime not found"。退路：记下来，
            // 在 onPageStarted（页面脚本执行之前）用 evaluateJavascript 灌进去。
            fallbackScripts = sources.mapIndexed { i, src ->
                var js = src
                val f = flags.getOrElse(i) { "" }
                if (f.contains('e')) js = "document.readyState==='loading'?document.addEventListener('DOMContentLoaded',function(){$js},{once:true}):(function(){$js})();"
                if (!f.contains('a')) js = "if(window===window.top){$js}"
                js
            }
            return
        }
        fallbackScripts = emptyList()
        for ((i, src) in sources.withIndex()) {
'@)
    $text = $text.Replace(@'
        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            Go.send(Event.navigationStarted(id, url))
'@, @'
        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            // 老 WebView 的退路：页面自己的脚本还没跑，在这里把 bridge 灌进去。
            for (js in fallbackScripts) view.evaluateJavascript(js, null)
            Go.send(Event.navigationStarted(id, url))
'@)
    Set-Content $kt -Value $text -NoNewline -Encoding utf8
    Write-Host "   已打 onPageStarted 补丁"
}
else { Write-Host "   补丁已在" }

Write-Host "=== 2. 预置 gradlew.bat（模板只有 POSIX 的 gradlew）==="
$proj = Join-Path $Root ".mygo\android"
New-Item -ItemType Directory -Force -Path $proj | Out-Null
$bat = Join-Path $proj "gradlew.bat"
if (-not (Test-Path $bat)) {
    $gradleBat = @'
@if "%DEBUG%"=="" @echo off
setlocal
set DIRNAME=%~dp0
if "%DIRNAME%"=="" set DIRNAME=.
set APP_HOME=%DIRNAME%
if defined JAVA_HOME goto findJavaFromJavaHome
set JAVA_EXE=java.exe
%JAVA_EXE% -version >NUL 2>&1
if %ERRORLEVEL% equ 0 goto execute
echo ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH. 1>&2
goto fail
:findJavaFromJavaHome
set JAVA_HOME=%JAVA_HOME:"=%
set JAVA_EXE=%JAVA_HOME%/bin/java.exe
if exist "%JAVA_EXE%" goto execute
echo ERROR: JAVA_HOME is set to an invalid directory: %JAVA_HOME% 1>&2
goto fail
:execute
set CLASSPATH=%APP_HOME%\gradle\wrapper\gradle-wrapper.jar
"%JAVA_EXE%" -Xmx64m -Xms64m %JAVA_OPTS% %GRADLE_OPTS% "-Dorg.gradle.appname=gradlew" -classpath "%CLASSPATH%" org.gradle.wrapper.GradleWrapperMain %*
if %ERRORLEVEL% neq 0 goto fail
endlocal
exit /b 0
:fail
exit /b 1
'@
    Set-Content $bat -Value $gradleBat -NoNewline -Encoding ascii
    Write-Host "   已写 .mygo\android\gradlew.bat"
}

Write-Host "=== 3. 编 CLI（从补丁副本）==="
New-Item -ItemType Directory -Force -Path $cliDir | Out-Null
Set-Content (Join-Path $cliDir "go.mod") -Value @"
module mygocli

go 1.27.3

require github.com/egoist/mygo $MyGoVersion

replace github.com/egoist/mygo => $fork
"@ -NoNewline
Set-Content (Join-Path $cliDir "tools.go") -Value @"
//go:build tools

package mygocli

import _ "github.com/egoist/mygo/cmd/mygo"
"@ -NoNewline
Push-Location $cliDir
try {
    go mod tidy 2>&1 | Out-Null
    go build -o $cli github.com/egoist/mygo/cmd/mygo
    if ($LASTEXITCODE -ne 0) { throw "编 CLI 失败" }
    Write-Host "   $cli"
}
finally { Pop-Location }

Write-Host "=== 4. mygo build -platform android ==="
$env:ANDROID_HOME = "C:\Android"
$env:ANDROID_SDK_ROOT = "C:\Android"
$env:JAVA_HOME = "D:\Tools\jdk21\jdk-21.0.12.1+1"
Push-Location $Root
try {
    & $cli build -platform android $Root
    if ($LASTEXITCODE -ne 0) { throw "mygo build 失败" }
}
finally { Pop-Location }

$apk = Join-Path $Root "dist\android\clipnest-2.14.0.apk"
if (Test-Path $apk) {
    Write-Host ("=== 产物：{0}（{1:N0} MB）===" -f $apk, ((Get-Item $apk).Length / 1MB))
    if ($Reinstall) {
        $adb = "C:\Android\platform-tools\adb.exe"
        & $adb install -r -t $apk
    }
}
