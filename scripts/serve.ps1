<#
  Local preview server. No Node or Python needed.

    powershell -ExecutionPolicy Bypass -File scripts\serve.ps1
    # then open http://localhost:8080/

  Add -Lan to also serve to phones and other devices on your home network.
  That needs two one-time steps in an administrator PowerShell (the script
  prints them if they're missing):

    netsh http add urlacl url=http://+:8080/ user=$env:USERDOMAIN\$env:USERNAME
    New-NetFirewallRule -DisplayName "Bartender preview" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Any

  It writes data/cocktails/index.json again on every request for that file,
  so new cocktail files show up when you refresh the page.
#>
param([int]$Port = 8080, [switch]$Lan)

$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\') + '\'
$cocktailDir = Join-Path $root 'data\cocktails'
$utf8 = New-Object Text.UTF8Encoding $false

function Update-CocktailIndex {
    $files = @(Get-ChildItem -Path $cocktailDir -Filter '*.yaml' -File | Sort-Object Name | ForEach-Object { $_.Name })
    $json = if ($files.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject $files }
    [IO.File]::WriteAllText((Join-Path $cocktailDir 'index.json'), $json, $utf8)
}

$mime = @{
    '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
    '.js'   = 'text/javascript; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
    '.yaml' = 'text/yaml; charset=utf-8'; '.yml' = 'text/yaml; charset=utf-8'
    '.md'   = 'text/markdown; charset=utf-8'; '.svg' = 'image/svg+xml'
    '.png'  = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'
    '.webp' = 'image/webp'; '.gif' = 'image/gif'; '.avif' = 'image/avif'; '.ico' = 'image/x-icon'
}

Update-CocktailIndex
$listener = New-Object Net.HttpListener
$listener.Prefixes.Add($(if ($Lan) { "http://+:$Port/" } else { "http://localhost:$Port/" }))
try {
    $listener.Start()
} catch [Net.HttpListenerException] {
    if (-not $Lan) { throw }
    Write-Warning "Windows didn't allow listening on the network. Run these once in an administrator PowerShell, then try again:"
    Write-Host "  netsh http add urlacl url=http://+:$Port/ user=$env:USERDOMAIN\$env:USERNAME"
    Write-Host "  New-NetFirewallRule -DisplayName 'Bartender preview' -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Any"
    exit 1
}
Write-Host "Serving $root at http://localhost:$Port/  (Ctrl+C to stop)"
if ($Lan) {
    $ips = Get-NetIPAddress -AddressFamily IPv4 -PrefixOrigin Dhcp -ErrorAction SilentlyContinue | ForEach-Object IPAddress
    foreach ($ip in $ips) { Write-Host "  On your network: http://${ip}:$Port/" }
    Write-Host "  By name:         http://$($env:COMPUTERNAME):$Port/"
}

try {
    while ($listener.IsListening) {
        $task = $listener.GetContextAsync()
        while (-not $task.AsyncWaitHandle.WaitOne(250)) { }   # lets Ctrl+C stop the server
        $ctx = $task.GetAwaiter().GetResult()
        $res = $ctx.Response
        try {
            $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
            if ($rel -eq '' -or $rel.EndsWith('/')) { $rel += 'index.html' }
            if ($rel -eq 'data/cocktails/index.json') { Update-CocktailIndex }

            $path = [IO.Path]::GetFullPath((Join-Path $root $rel))
            if ($path.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $path -PathType Leaf)) {
                $bytes = [IO.File]::ReadAllBytes($path)
                $type = $mime[[IO.Path]::GetExtension($path).ToLower()]
                $res.ContentType = if ($type) { $type } else { 'application/octet-stream' }
                $res.Headers['Cache-Control'] = 'no-store'
                $res.ContentLength64 = $bytes.Length
                $res.OutputStream.Write($bytes, 0, $bytes.Length)
            } else {
                $res.StatusCode = 404
            }
            Write-Host ("{0} /{1}" -f $res.StatusCode, $rel)
        } catch {
            $res.StatusCode = 500
            Write-Warning $_
        } finally {
            $res.Close()
        }
    }
} finally {
    $listener.Stop()
}
