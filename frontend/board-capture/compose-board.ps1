# 실제 앱 캡처 네 장으로 화면 보드(docs/ui/proposals/boards/<key>.png)를 만듭니다.
# 제목·한 줄 설명·화면 이름은 docs/ui/proposals/screens.json에서 읽습니다(보드 번호 n, 화면 id).
# 캡처는 board-capture 페이지를 390×844(2배 해상도 780×1688)로 띄워 찍은 JPG/PNG를 화면 id 이름(예: 11-01.jpg)으로 한 폴더에 둡니다.
#
#   powershell -ExecutionPolicy Bypass -File frontend/board-capture/compose-board.ps1 -Board 11 -Shots <캡처 폴더>
param(
  [Parameter(Mandatory = $true)][int]$Board,
  [Parameter(Mandatory = $true)][string]$Shots,
  [string]$CapturedOn = (Get-Date -Format 'yyyy-MM-dd')
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$proposals = Join-Path $root 'docs\ui\proposals'
$data = Get-Content (Join-Path $proposals 'screens.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$group = $data.groups | Where-Object { $_.n -eq $Board }
if (-not $group) { throw "screens.json에 보드 $Board 가 없어요." }
$screens = @($group.screens)
if ($screens.Count -ne 4) { throw "보드 $Board 의 화면이 4개가 아니에요($($screens.Count)개)." }

# 판 크기: 휴대폰 네 대(폭 380, 상태 줄 34 + 화면 822)와 위 제목 줄 · 아래 화면 이름표
$W = 1700; $H = 1080
$side = 40; $phoneW = 380; $statusH = 34; $screenH = 822; $phoneH = $statusH + $screenH
$gap = [int](($W - $side * 2 - $phoneW * 4) / 3)
$phoneTop = 112

$bmp = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.TextRenderingHint = 'AntiAliasGridFit'
$g.Clear([System.Drawing.Color]::White)

function Color($r, $gr, $b, $a = 255) { [System.Drawing.Color]::FromArgb($a, $r, $gr, $b) }
function Brush($c) { New-Object System.Drawing.SolidBrush $c }
function Font($size, $bold = $false) {
  $style = if ($bold) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular }
  New-Object System.Drawing.Font 'Malgun Gothic', $size, $style, ([System.Drawing.GraphicsUnit]::Pixel)
}
function RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure(); return $p
}

$ink = Brush (Color 32 37 43); $gray = Brush (Color 101 112 128); $coral = Brush (Color 239 54 91)
$pillBrush = Brush (Color 255 231 236); $divider = New-Object System.Drawing.Pen (Color 200 205 212), 2

# 머리줄: 로고 | Board NN · 제목 | 실제 앱 화면 · 날짜 | 한 줄 설명
$logo = [System.Drawing.Image]::FromFile((Join-Path $root 'frontend\public\assets\brand\brand-logo.png'))
$logoH = 58; $logoW = [int]($logo.Width * $logoH / $logo.Height)
$g.DrawImage($logo, $side, 22, $logoW, $logoH)
$x = $side + $logoW + 22
$g.DrawLine($divider, $x, 34, $x, 70); $x += 22
$title = 'Board {0:00} · {1}' -f $Board, $group.title
$titleFont = Font 34 $true
$g.DrawString($title, $titleFont, $ink, $x, 26)
$x += $g.MeasureString($title, $titleFont).Width + 12
$g.DrawLine($divider, $x, 34, $x, 70); $x += 20
$subFont = Font 19
$tag = "실제 앱 화면 · $CapturedOn"
$g.DrawString($tag, (Font 19 $true), $coral, $x, 40)
$x += $g.MeasureString($tag, (Font 19 $true)).Width + 10
$g.DrawLine($divider, $x, 34, $x, 70); $x += 20
# 한 줄 설명이 남은 폭보다 길면 글자를 줄여 한 줄에 맞춥니다.
$room = $W - $x - $side
$size = 19
while ($size -gt 13 -and $g.MeasureString($group.summary, (Font $size)).Width -gt $room) { $size-- }
$g.DrawString($group.summary, (Font $size), $gray, $x, (40 + (19 - $size) / 2))

# 휴대폰 네 대: 그림자 → 흰 바탕 → 상태 줄(9:41 · 신호 · 배터리) → 캡처 → 테두리, 아래 화면 이름표
$statusFont = Font 15 $true
$labelFont = Font 21 $true
$border = New-Object System.Drawing.Pen (Color 222 225 230), 2
for ($i = 0; $i -lt 4; $i++) {
  $s = $screens[$i]
  $px = $side + $i * ($phoneW + $gap); $py = $phoneTop
  for ($k = 1; $k -le 5; $k++) {
    $sp = RoundRect ($px - $k * 2) ($py - $k + 6) ($phoneW + $k * 4) ($phoneH + $k * 4) (34 + $k * 2)
    $sb = Brush (Color 32 37 43 6); $g.FillPath($sb, $sp); $sb.Dispose(); $sp.Dispose()
  }
  $frame = RoundRect $px $py $phoneW $phoneH 34
  $g.FillPath((Brush (Color 255 255 255)), $frame)
  $g.SetClip($frame)
  $g.DrawString('9:41', $statusFont, $ink, ($px + 26), ($py + 9))
  $bx = $px + $phoneW - 30
  $g.DrawRectangle((New-Object System.Drawing.Pen (Color 32 37 43), 1.5), ($bx - 22), ($py + 13), 20, 10)
  $g.FillRectangle($ink, ($bx - 20), ($py + 15), 14, 6)
  $g.FillRectangle($ink, ($bx), ($py + 16), 2, 4)
  for ($b = 0; $b -lt 4; $b++) { $g.FillRectangle($ink, ($bx - 52 + $b * 5), ($py + 21 - $b * 3), 3, (3 + $b * 3)) }
  $file = Get-ChildItem -Path $Shots -File | Where-Object { $_.BaseName -eq $s.id } | Select-Object -First 1
  if (-not $file) { throw "캡처가 없어요: $($s.id)" }
  $shot = [System.Drawing.Image]::FromFile($file.FullName)
  $g.DrawImage($shot, $px, ($py + $statusH), $phoneW, $screenH)
  $shot.Dispose()
  $g.ResetClip()
  $g.DrawPath($border, $frame); $frame.Dispose()

  $label = "$($s.id)  $($s.title)"
  $size = $g.MeasureString($label, $labelFont)
  $lw = $size.Width + 40; $lh = 46
  $lx = $px + ($phoneW - $lw) / 2; $ly = $py + $phoneH + 26
  $pill = RoundRect $lx $ly $lw $lh 23
  $g.FillPath($pillBrush, $pill); $pill.Dispose()
  $g.DrawString($label, $labelFont, $ink, ($lx + 20), ($ly + ($lh - $size.Height) / 2 + 1))
}

$out = Join-Path $proposals ("boards\{0}.png" -f $group.key)
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose(); $logo.Dispose()
"saved $out ($W x $H)"
