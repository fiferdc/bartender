<#
  Reconciles bottle photos with data/bar.yaml. Safe to run any time; it only fills gaps.

    powershell -ExecutionPolicy Bypass -File scripts\sync-images.ps1          # fill gaps
    powershell -ExecutionPolicy Bypass -File scripts\sync-images.ps1 -Force   # re-download every image that has a URL

  What it does:
    1. Adds a blank entry to data/image-sources.yaml for every bar bottle that doesn't have one.
    2. Downloads each URL in image-sources.yaml to images/bottles/<id>.<ext> (only if that file is missing).
    3. Makes a display copy of each photo in images/bottles/sm/: cropped to the bottle (empty
       margins removed, so it fills the card) and at most 720px tall.
       Originals are never changed. Small copies are remade when the original is newer.
    4. Sets "image:" in data/bar.yaml for every bottle that has a local photo.
    5. Lists bottles still without a photo (with a Total Wine search link to find one),
       source entries for bottles no longer in the bar, and photos no bottle uses.

  Finding a URL: open the search link, open the product, right-click the bottle photo,
  choose "Copy image address", and paste it after the bottle's id in data/image-sources.yaml.
  A photo you took yourself works too: save it as images/bottles/<id>.jpg and leave the URL blank.
#>
param([switch]$Force)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$barPath = Join-Path $root 'data\bar.yaml'
$srcPath = Join-Path $root 'data\image-sources.yaml'
$imgDir = Join-Path $root 'images\bottles'
$utf8 = New-Object Text.UTF8Encoding $false
$exts = '.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif'
$typeExt = @{ 'image/jpeg' = '.jpg'; 'image/png' = '.png'; 'image/webp' = '.webp'; 'image/avif' = '.avif'; 'image/gif' = '.gif' }

# ---- bar.yaml: bottle ids and names, in file order ----
$bar = [IO.File]::ReadAllLines($barPath, $utf8)
$bottles = [ordered]@{}
$cur = $null
foreach ($line in $bar) {
    if ($line -match '^  - id:\s*(\S+)\s*$') { $cur = $Matches[1]; $bottles[$cur] = $cur }
    elseif ($cur -and $line -match '^    name:\s*(.+?)\s*$') { $bottles[$cur] = $Matches[1].Trim('"', "'") ; $cur = $null }
}

# ---- image-sources.yaml: add blank entries for new bottles ----
if (-not (Test-Path $srcPath)) {
    [IO.File]::WriteAllText($srcPath, @"
# Where each bottle's photo comes from: bar id: image URL.
# Run scripts\sync-images.ps1 after editing. It downloads anything missing into images/bottles/.
# Leave a URL blank if you'll add your own photo as images/bottles/<id>.jpg.

"@, $utf8)
}
$srcLines = [Collections.Generic.List[string]]::new([IO.File]::ReadAllLines($srcPath, $utf8))
$sources = [ordered]@{}
foreach ($line in $srcLines) {
    if ($line -match '^([a-z0-9]+(?:-[a-z0-9]+)*):\s*(.*?)\s*$') { $sources[$Matches[1]] = $Matches[2].Trim('"', "'") }
}
$added = @($bottles.Keys | Where-Object { -not $sources.Contains($_) })
foreach ($id in $added) { $srcLines.Add("${id}:"); $sources[$id] = '' }
if ($added.Count) { [IO.File]::WriteAllLines($srcPath, $srcLines, $utf8) }

function Get-LocalImage($id) {
    foreach ($e in $exts) { $p = Join-Path $imgDir "$id$e"; if (Test-Path -LiteralPath $p) { return $p } }
}

# ---- download ----
$downloaded = @(); $failed = @()
$headers = @{ 'User-Agent' = 'BartenderImageSync/0.1 (personal project)' }
foreach ($id in $bottles.Keys) {
    $url = $sources[$id]
    if (-not $url) { continue }
    $existing = Get-LocalImage $id
    if ($existing -and -not $Force) { continue }
    $tmp = Join-Path $imgDir "$id.download"
    try {
        $res = Invoke-WebRequest -UseBasicParsing -Headers $headers -TimeoutSec 30 -Uri $url -OutFile $tmp -PassThru
        $type = ($res.Headers['Content-Type'] -split ';')[0].Trim().ToLower()
        $ext = $typeExt[$type]
        if (-not $ext) { Remove-Item -LiteralPath $tmp; throw "not an image (Content-Type: $type)" }
        if ($existing) { Remove-Item -LiteralPath $existing }
        Move-Item -LiteralPath $tmp -Destination (Join-Path $imgDir "$id$ext") -Force
        $downloaded += $id
    } catch {
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp }
        $failed += "$id  ($($_.Exception.Message))"
    }
    Start-Sleep -Milliseconds 500
}

# ---- small copies for the list view ----
Add-Type -AssemblyName System.Drawing
$smDir = Join-Path $imgDir 'sm'
$smMax = 720  # longest side of the trimmed copy; the bottle is tall, so this is its height

# Separates the bottle from a product shot's background. Background is anything reachable from
# the photo's edges that is transparent, near-white, or close to the corners' colour (so a light
# grey studio backdrop works too). It's erased to transparent and the bottle's bounding box is
# returned. Compiled because a per-pixel loop in PowerShell is far too slow.
if (-not ('BottleCut' -as [type])) {
    Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class BottleCut {
    public static Rectangle Clean(Bitmap src) {
        int w = src.Width, h = src.Height;
        var rect = new Rectangle(0, 0, w, h);
        var data = src.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int stride = data.Stride;
        var px = new byte[stride * h];
        Marshal.Copy(data.Scan0, px, 0, px.Length);

        // Reference backdrop colour: the average of the four corners, if they're opaque.
        int[] cx = { 0, w - 1, 0, w - 1 }, cy = { 0, 0, h - 1, h - 1 };
        int rb = 0, rg = 0, rr = 0, opaque = 0;
        for (int k = 0; k < 4; k++) {
            int i = cy[k] * stride + cx[k] * 4;
            if (px[i + 3] > 200) { rb += px[i]; rg += px[i + 1]; rr += px[i + 2]; opaque++; }
        }
        bool hasRef = opaque > 0;
        if (hasRef) { rb /= opaque; rg /= opaque; rr /= opaque; }
        const int tol = 14;

        Func<int, bool> isBg = (i) =>
            px[i + 3] <= 24
            || (px[i] > 242 && px[i + 1] > 242 && px[i + 2] > 242)
            || (hasRef && Math.Abs(px[i] - rb) <= tol && Math.Abs(px[i + 1] - rg) <= tol && Math.Abs(px[i + 2] - rr) <= tol);

        // Flood fill from every edge pixel through background-like pixels.
        var bg = new bool[w * h];
        var stack = new Stack<int>();
        for (int x = 0; x < w; x++) { stack.Push(x); stack.Push((h - 1) * w + x); }
        for (int y = 0; y < h; y++) { stack.Push(y * w); stack.Push(y * w + w - 1); }
        while (stack.Count > 0) {
            int p = stack.Pop();
            if (bg[p]) continue;
            int x = p % w, y = p / w;
            if (!isBg(y * stride + x * 4)) continue;
            bg[p] = true;
            if (x > 0) stack.Push(p - 1);
            if (x < w - 1) stack.Push(p + 1);
            if (y > 0) stack.Push(p - w);
            if (y < h - 1) stack.Push(p + w);
        }

        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int i = y * stride + x * 4;
                if (bg[y * w + x]) {
                    // Transparent white: blends into the white card, and stays white if saved as JPEG.
                    px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = 0;
                    continue;
                }
                if (x < minX) minX = x; if (x > maxX) maxX = x;
                if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
        }
        Marshal.Copy(px, 0, data.Scan0, px.Length);
        src.UnlockBits(data);
        if (maxX < 0) return rect;
        return Rectangle.FromLTRB(minX, minY, maxX + 1, maxY + 1);
    }
}
'@
}
if (-not (Test-Path -LiteralPath $smDir)) { New-Item -ItemType Directory -Path $smDir | Out-Null }

function New-SmallImage([string]$src, [string]$dst) {
    $ext = [IO.Path]::GetExtension($src).ToLower()
    # System.Drawing can't read webp/avif; those are copied as-is.
    if ($ext -notin '.jpg', '.jpeg', '.png', '.gif') { Copy-Item -LiteralPath $src -Destination $dst -Force; return }
    $fs = [IO.File]::OpenRead($src)
    try {
        $img = New-Object Drawing.Bitmap ([Drawing.Image]::FromStream($fs))
        # Crop to the bottle plus a 2% margin so anti-aliased edges aren't clipped.
        $r = [BottleCut]::Clean($img)
        $m = [int][Math]::Ceiling([Math]::Max($r.Width, $r.Height) * 0.02)
        $r = [Drawing.Rectangle]::FromLTRB([Math]::Max(0, $r.Left - $m), [Math]::Max(0, $r.Top - $m),
            [Math]::Min($img.Width, $r.Right + $m), [Math]::Min($img.Height, $r.Bottom + $m))
        $scale = [Math]::Min([double]1, [double]$smMax / [Math]::Max($r.Width, $r.Height))
        $w = [Math]::Max(1, [int][Math]::Round($r.Width * $scale))
        $h = [Math]::Max(1, [int][Math]::Round($r.Height * $scale))
        $bmp = New-Object Drawing.Bitmap $w, $h, ([Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'
        $g.PixelOffsetMode = 'HighQuality'; $g.CompositingQuality = 'HighQuality'
        $attr = New-Object Drawing.Imaging.ImageAttributes
        $attr.SetWrapMode([Drawing.Drawing2D.WrapMode]::TileFlipXY)  # no dark fringe at the edges
        $g.DrawImage($img, (New-Object Drawing.Rectangle 0, 0, $w, $h), $r.X, $r.Y, $r.Width, $r.Height, 'Pixel', $attr)
        if ($ext -in '.jpg', '.jpeg') {
            $codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
            $p = New-Object Drawing.Imaging.EncoderParameters 1
            $p.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]82)
            $bmp.Save($dst, $codec, $p)
        } else {
            $bmp.Save($dst, [Drawing.Imaging.ImageFormat]::Png)  # keeps transparency
        }
        $g.Dispose(); $bmp.Dispose(); $img.Dispose()
    } finally { $fs.Dispose() }
}

$resized = 0
foreach ($id in $bottles.Keys) {
    $img = Get-LocalImage $id
    if (-not $img) { continue }
    $dst = Join-Path $smDir ([IO.Path]::GetFileName($img))
    if ($Force -or -not (Test-Path -LiteralPath $dst) -or (Get-Item -LiteralPath $img).LastWriteTime -gt (Get-Item -LiteralPath $dst).LastWriteTime) {
        New-SmallImage $img $dst; $resized++
    }
}
# Small copies are generated, so ones without an original are just removed.
Get-ChildItem -LiteralPath $smDir -File | Where-Object { -not (Test-Path -LiteralPath (Join-Path $imgDir $_.Name)) } | Remove-Item

# ---- bar.yaml: set image: for every bottle with a local photo ----
$out = [Collections.Generic.List[string]]::new()
$linked = 0
$i = 0
while ($i -lt $bar.Count) {
    $line = $bar[$i]
    if ($line -notmatch '^  - id:\s*(\S+)\s*$') { $out.Add($line); $i++; continue }
    # One bottle block: its "- id:" line plus the indented lines after it.
    $id = $Matches[1]
    $block = [Collections.Generic.List[string]]::new(); $block.Add($line); $i++
    while ($i -lt $bar.Count -and $bar[$i] -match '^    ') { $block.Add($bar[$i]); $i++ }

    $img = Get-LocalImage $id
    if ($img) {
        $want = "    image: images/bottles/$([IO.Path]::GetFileName($img))"
        $at = -1; for ($j = 0; $j -lt $block.Count; $j++) { if ($block[$j] -match '^    image:') { $at = $j } }
        if ($at -ge 0) {
            if ($block[$at] -ne $want) { $block[$at] = $want; $linked++ }
        } else {
            $after = 0; for ($j = 0; $j -lt $block.Count; $j++) { if ($block[$j] -match '^    (name|manufacturer|type|abv|origin|upc):') { $after = $j } }
            $block.Insert($after + 1, $want); $linked++
        }
    }
    $out.AddRange($block)
}
if ($linked) { [IO.File]::WriteAllLines($barPath, $out, $utf8) }

# ---- report ----
$missing = @($bottles.Keys | Where-Object { -not (Get-LocalImage $_) })
$stale = @($sources.Keys | Where-Object { -not $bottles.Contains($_) })
$orphans = @(Get-ChildItem -LiteralPath $imgDir -File | Where-Object { $exts -contains $_.Extension.ToLower() -and -not $bottles.Contains($_.BaseName) } | ForEach-Object Name)

Write-Host ""
Write-Host "Bottles: $($bottles.Count)   with photo: $($bottles.Count - $missing.Count)   downloaded now: $($downloaded.Count)   small copies made: $resized   bar.yaml updated: $linked"
if ($added.Count) { Write-Host "Added $($added.Count) new bottle(s) to data/image-sources.yaml." }
if ($failed.Count) { Write-Host "`nDownloads that failed:" -ForegroundColor Yellow; $failed | ForEach-Object { Write-Host "  $_" } }
if ($missing.Count) {
    Write-Host "`nStill need a photo (paste an image URL into data/image-sources.yaml):" -ForegroundColor Cyan
    foreach ($id in $missing) {
        $q = [uri]::EscapeDataString($bottles[$id])
        Write-Host ("  {0,-34} https://www.totalwine.com/search/all?text={1}" -f $id, $q)
    }
}
if ($stale.Count) { Write-Host "`nIn image-sources.yaml but not in the bar (safe to delete):"; $stale | ForEach-Object { Write-Host "  $_" } }
if ($orphans.Count) { Write-Host "`nPhotos no bottle uses:"; $orphans | ForEach-Object { Write-Host "  images/bottles/$_" } }
