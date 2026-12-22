import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const buildDir = path.join(rootDir, 'build');
const sourceLogo = path.join(rootDir, 'public', 'assets', 'isf_logo.jpg');
const iconPng = path.join(buildDir, 'icon.png');
const iconIco = path.join(buildDir, 'icon.ico');

function hasValidFile(filePath, minBytes = 1024) {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).size >= minBytes;
  } catch {
    return false;
  }
}

function generateWithImageMagick() {
  const tool =
    spawnSync('which', ['magick'], { encoding: 'utf-8' }).status === 0
      ? 'magick'
      : spawnSync('which', ['convert'], { encoding: 'utf-8' }).status === 0
        ? 'convert'
        : null;

  if (!tool) return false;

  const resPng = spawnSync(
    tool,
    [
      sourceLogo,
      '-alpha', 'set',
      '-fuzz', '12%',
      '-fill', 'none',
      '-draw', 'color 0,0 floodfill',
      '-draw', 'color 399,0 floodfill',
      '-draw', 'color 0,399 floodfill',
      '-draw', 'color 399,399 floodfill',
      '-trim', '+repage',
      '-resize', '472x472',
      '-background', 'none',
      '-gravity', 'center',
      '-extent', '512x512',
      `PNG32:${iconPng}`,
    ],
    { stdio: 'inherit' }
  );

  if (resPng.status !== 0 || !hasValidFile(iconPng)) return false;

  const resIco = spawnSync(
    tool,
    [
      iconPng,
      '-define', 'icon:auto-resize=256,128,64,48,32,24,16',
      iconIco,
    ],
    { stdio: 'inherit' }
  );

  return resIco.status === 0 && hasValidFile(iconIco);
}

function generateWithWindowsPowerShell() {
  if (process.platform !== 'win32') return false;

  const tmpScript = path.join(os.tmpdir(), `gen-isf-icons-${Date.now()}.ps1`);
  const esc = (p) => p.replace(/'/g, "''");

  // Creates a 512x512 PNG and a PNG-compressed 256x256 ICO (supported by Windows Vista+ and electron-builder)
  const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$srcPath = '${esc(sourceLogo)}'
$pngOut  = '${esc(iconPng)}'
$icoOut  = '${esc(iconIco)}'

$src = [System.Drawing.Image]::FromFile($srcPath)

function New-SquarePng([System.Drawing.Image]$img, [int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  $margin = [int]($size * 0.04)
  $avail = $size - ($margin * 2)
  $ratio = [Math]::Min($avail / $img.Width, $avail / $img.Height)
  $w = [int]($img.Width * $ratio)
  $h = [int]($img.Height * $ratio)
  $x = [int](($size - $w) / 2)
  $y = [int](($size - $h) / 2)

  $g.DrawImage($img, $x, $y, $w, $h)
  $g.Dispose()
  return $bmp
}

$bmp512 = New-SquarePng -img $src -size 512
$bmp512.Save($pngOut, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp512.Dispose()

$sizes = @(256, 128, 64, 48, 32, 16)
$pngBuffers = @()
foreach ($s in $sizes) {
  $b = New-SquarePng -img $src -size $s
  $ms = New-Object System.IO.MemoryStream
  $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
  $pngBuffers += ,($ms.ToArray())
  $ms.Dispose()
}
$src.Dispose()

$fs = [System.IO.File]::Create($icoOut)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$sizes.Count)

$offset = 6 + (16 * $sizes.Count)
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]
  $data = $pngBuffers[$i]
  $dim = if ($s -ge 256) { [byte]0 } else { [byte]$s }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$data.Length)
  $bw.Write([uint32]$offset)
  $offset += $data.Length
}
foreach ($data in $pngBuffers) {
  $bw.Write($data)
}
$bw.Flush()
$bw.Close()
$fs.Close()
`;

  fs.writeFileSync(tmpScript, Buffer.from('\uFEFF' + psScript, 'utf8'));
  try {
    const res = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpScript],
      { stdio: 'inherit' }
    );
    return res.status === 0 && hasValidFile(iconPng) && hasValidFile(iconIco);
  } finally {
    if (fs.existsSync(tmpScript)) {
      fs.unlinkSync(tmpScript);
    }
  }
}

export function ensureIcons() {
  if (hasValidFile(iconPng) && hasValidFile(iconIco)) {
    return true;
  }

  if (!fs.existsSync(sourceLogo)) {
    throw new Error(`Missing source logo: ${sourceLogo}`);
  }

  fs.mkdirSync(buildDir, { recursive: true });

  console.log('[Icons] Generating build/icon.png and build/icon.ico from public/assets/isf_logo.jpg...');
  if (generateWithImageMagick() || generateWithWindowsPowerShell()) {
    console.log('[Icons] Successfully generated build/icon.png and build/icon.ico');
    return true;
  }

  throw new Error(
    'Failed to generate build/icon.png and build/icon.ico automatically. Install ImageMagick or run on Windows.'
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  try {
    ensureIcons();
  } catch (err) {
    console.error('[Icons] Error:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
