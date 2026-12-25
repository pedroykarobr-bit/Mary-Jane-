# Gera os ícones PNG (mesmo desenho de icons/icon.svg). Execute: powershell -File tools-gerar-icones.ps1
Add-Type -AssemblyName System.Drawing

function New-Icon([int]$size, [string]$path) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $s = $size / 512.0
  function P($x, $y) { New-Object System.Drawing.PointF([single]($x * $s), [single]($y * $s)) }
  function C([string]$hex) { [System.Drawing.ColorTranslator]::FromHtml($hex) }

  $rect = New-Object System.Drawing.RectangleF(0, 0, $size, $size)
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, (C '#ffb085'), (C '#ff6b8b'), 45.0)
  $g.FillRectangle($grad, $rect)

  $cream = New-Object System.Drawing.SolidBrush((C '#fff7f0'))
  $creamPen = New-Object System.Drawing.Pen((C '#fff7f0'), [single](14 * $s))
  $creamPen.LineJoin = 'Round'
  $pink = New-Object System.Drawing.SolidBrush((C '#ffb3c1'))
  $dark = New-Object System.Drawing.SolidBrush((C '#3a2a2a'))
  $darkPen = New-Object System.Drawing.Pen((C '#3a2a2a'), [single](7 * $s))
  $darkPen.StartCap = 'Round'; $darkPen.EndCap = 'Round'
  $whisk = New-Object System.Drawing.Pen((C '#c9b8ac'), [single](6 * $s))
  $whisk.StartCap = 'Round'; $whisk.EndCap = 'Round'

  $earL = @((P 112 270), (P 130 118), (P 250 185))
  $earR = @((P 400 270), (P 382 118), (P 262 185))
  $g.FillPolygon($cream, [System.Drawing.PointF[]]$earL); $g.DrawPolygon($creamPen, [System.Drawing.PointF[]]$earL)
  $g.FillPolygon($cream, [System.Drawing.PointF[]]$earR); $g.DrawPolygon($creamPen, [System.Drawing.PointF[]]$earR)
  $g.FillPolygon($pink, [System.Drawing.PointF[]]@((P 146 225), (P 150 150), (P 205 188)))
  $g.FillPolygon($pink, [System.Drawing.PointF[]]@((P 366 225), (P 362 150), (P 307 188)))

  $g.FillEllipse($cream, [single](106 * $s), [single](165 * $s), [single](300 * $s), [single](250 * $s))
  $g.FillEllipse($dark, [single](188 * $s), [single](261 * $s), [single](34 * $s), [single](48 * $s))
  $g.FillEllipse($dark, [single](290 * $s), [single](261 * $s), [single](34 * $s), [single](48 * $s))
  $white = [System.Drawing.Brushes]::White
  $g.FillEllipse($white, [single](205 * $s), [single](270 * $s), [single](12 * $s), [single](12 * $s))
  $g.FillEllipse($white, [single](307 * $s), [single](270 * $s), [single](12 * $s), [single](12 * $s))

  $nose = New-Object System.Drawing.SolidBrush((C '#ff6b8b'))
  $g.FillPolygon($nose, [System.Drawing.PointF[]]@((P 240 322), (P 272 322), (P 256 342)))
  $g.DrawLine($darkPen, (P 256 342), (P 256 358))
  $g.DrawBezier($darkPen, (P 256 358), (P 246 372), (P 230 372), (P 218 362))
  $g.DrawBezier($darkPen, (P 256 358), (P 266 372), (P 282 372), (P 294 362))

  $g.DrawLine($whisk, (P 150 330), (P 90 318)); $g.DrawLine($whisk, (P 150 348), (P 92 360))
  $g.DrawLine($whisk, (P 362 330), (P 422 318)); $g.DrawLine($whisk, (P 362 348), (P 420 360))

  $g.Dispose()
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

$dir = Join-Path $PSScriptRoot 'icons'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
New-Icon 180 (Join-Path $dir 'apple-touch-icon.png')
New-Icon 192 (Join-Path $dir 'icon-192.png')
New-Icon 512 (Join-Path $dir 'icon-512.png')
New-Icon 512 (Join-Path $dir 'icon-maskable-512.png')
Write-Host 'Ícones gerados em' $dir
