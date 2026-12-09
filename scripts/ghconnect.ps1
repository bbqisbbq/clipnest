# 本地 CONNECT 转发：127.0.0.1:8443 → 140.82.114.4:443
#
# 为什么需要它：这台机器上 Clash TUN 的 DNS 把 github.com 投到 fake-ip（198.18.0.101），
# 而那条规则指向的节点对 github.com 握手失败（schannel: failed to receive handshake）。
# 实测直连真实 IP 正常（curl --resolve github.com:443:140.82.114.4 → 200），
# 所以这里做一个"把 CONNECT 一律打到真实 IP"的裸转发：git 仍按 URL 发 SNI=github.com，
# 我们只负责把字节搬到真 IP 上，TLS 端到端不变、不降级校验。
#
# 用法：pwsh -File scratch\ghconnect.ps1 -Port 8443 -Upstream 140.82.114.4
# 然后：git -c http.proxy=http://127.0.0.1:8443 push origin main --tags
param(
    [int]$Port = 8443,
    [string]$Upstream = "140.82.114.4",
    [int]$UpstreamPort = 443
)

$ErrorActionPreference = "Stop"
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
Write-Host "CONNECT 转发已启动：127.0.0.1:$Port -> ${Upstream}:${UpstreamPort}"

while ($true) {
    $client = $listener.AcceptTcpClient()
    $null = $client.NoDelay = $true
    try {
        $stream = $client.GetStream()
        # 读 CONNECT 请求头（读到 \r\n\r\n 为止）
        $buf = New-Object byte[] 1
        $sb = New-Object System.Text.StringBuilder
        while ($true) {
            $n = $stream.Read($buf, 0, 1)
            if ($n -le 0) { break }
            [void]$sb.Append([char]$buf[0])
            if ($sb.Length -ge 4 -and $sb.ToString().EndsWith("`r`n`r`n")) { break }
            if ($sb.Length -gt 8192) { break }
        }
        $first = ($sb.ToString() -split "`r`n")[0]
        if (-not $first) { $client.Close(); continue }

        $upstream = [System.Net.Sockets.TcpClient]::new()
        $upstream.NoDelay = $true
        $upstream.Connect($Upstream, $UpstreamPort)
        $upStream = $upstream.GetStream()
        $ok = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 Connection Established`r`n`r`n")
        $stream.Write($ok, 0, $ok.Length)
        $stream.Flush()
        Write-Host ("  隧道: " + $first)

        $t1 = $stream.CopyToAsync($upStream)
        $t2 = $upStream.CopyToAsync($stream)
        [System.Threading.Tasks.Task]::WaitAny(@($t1, $t2)) | Out-Null
        $upstream.Close()
    } catch {
        Write-Host ("  失败: " + $_.Exception.Message)
    } finally {
        $client.Close()
    }
}
