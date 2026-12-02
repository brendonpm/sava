# Manda o GIF do quadrinho para o tablet (item "Atualizar GIF" da bandeja).
# Lê %USERPROFILE%\SavaTablet\GifTablet.gif, reduz cada quadro ao tamanho do quadrinho e envia uma
# folha PNG com os quadros em grade + o tempo de cada um. O tablet só toca os quadros: o
# decodificador de GIF do Android 4.0 falha com muitos arquivos. Sem o arquivo, tira o quadrinho.
# Devolve uma frase com o resultado (mostrada no balão da bandeja).
param(
  [string]$Gif = (Join-Path $env:USERPROFILE 'SavaTablet\GifTablet.gif'),
  [int]$Port = 47800,
  [int]$Box = 120,        # lado máximo do quadro em pixels (o quadrinho tem ~96 px na tela)
  [int]$MaxFrames = 240
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function Send-Body([byte[]]$data, [string]$query) {
  $req = [System.Net.WebRequest]::Create("http://127.0.0.1:$Port/gif$query")
  $req.Proxy = $null
  $req.Method = 'POST'
  $req.ContentType = 'image/png'
  $req.Timeout = 30000
  $req.ContentLength = $data.Length
  $s = $req.GetRequestStream(); $s.Write($data, 0, $data.Length); $s.Close()
  $req.GetResponse().Close()
}

if (-not (Test-Path -LiteralPath $Gif)) {
  Send-Body ([byte[]]@()) ''
  return 'Sem GifTablet.gif na pasta: quadrinho removido do tablet.'
}

$img = [System.Drawing.Image]::FromFile((Resolve-Path -LiteralPath $Gif).Path)
try {
  $dim = New-Object System.Drawing.Imaging.FrameDimension($img.FrameDimensionsList[0])
  $total = $img.GetFrameCount($dim)
  # Muitos quadros: pula alguns (mantendo o tempo total) para caber na memória do tablet.
  $step = [math]::Max(1, [math]::Ceiling($total / $MaxFrames))
  $s = [math]::Min(1.0, $Box / [math]::Max($img.Width, $img.Height))
  $w = [math]::Max(1, [int][math]::Round($img.Width * $s)); $h = [math]::Max(1, [int][math]::Round($img.Height * $s))
  $delays = $null
  try { $delays = $img.GetPropertyItem(0x5100).Value } catch {}  # 4 bytes por quadro, em 1/100 s

  $idx = @(for ($i = 0; $i -lt $total; $i += $step) { $i })
  $n = $idx.Count
  $cols = [math]::Max(1, [math]::Min($n, [math]::Floor(2048 / $w)))
  $rows = [math]::Ceiling($n / $cols)
  $sheet = New-Object System.Drawing.Bitmap(($cols * $w), ($rows * $h), [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($sheet)
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.PixelOffsetMode = 'Half'
  $ms = New-Object System.Collections.Generic.List[int]
  for ($k = 0; $k -lt $n; $k++) {
    $i = $idx[$k]
    [void]$img.SelectActiveFrame($dim, $i)
    $g.DrawImage($img, (New-Object System.Drawing.Rectangle((($k % $cols) * $w), ([math]::Floor($k / $cols) * $h), $w, $h)))
    $sum = 0
    for ($j = $i; $j -lt [math]::Min($total, $i + $step); $j++) {
      $d = if ($delays -and $delays.Length -ge ($j + 1) * 4) { [BitConverter]::ToInt32($delays, $j * 4) * 10 } else { 100 }
      if ($d -lt 20) { $d = 100 }  # como os navegadores: tempo 0/10 ms vira 100 ms
      $sum += $d
    }
    $ms.Add($sum)
  }
  $g.Dispose()
  $buf = New-Object IO.MemoryStream
  $sheet.Save($buf, [System.Drawing.Imaging.ImageFormat]::Png)
  $sheet.Dispose()
} finally { $img.Dispose() }

Send-Body $buf.ToArray() ("?w=$w&h=$h&n=$n&cols=$cols&d=" + ($ms -join ','))
$kb = [math]::Round($buf.Length / 1KB)
return "GIF enviado ao tablet ($n quadros, $w x $h, $kb KB)."
