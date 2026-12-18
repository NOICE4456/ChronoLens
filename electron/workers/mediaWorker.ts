import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { decode as decodeJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';
import encodeWebp from '@jsquash/webp/encode.js';
import * as webpEncoder from '@jsquash/webp/encode.js';
import { simd } from 'wasm-feature-detect';
import { computePHash, type RgbaImage } from '../recall/phash';
import { normalizeOcrText } from '../recall/text';

interface WorkerRequest {
  id: number;
  type: 'process-image' | 'ocr';
  payload: Record<string, unknown>;
}

interface WorkerReply {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface UtilityParentPort {
  on(event: 'message', listener: (event: unknown) => void): void;
  postMessage(message: WorkerReply): void;
}

const parentPort = (process as unknown as { parentPort?: UtilityParentPort }).parentPort;

const WIN_OCR_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  '$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]',
  '$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]',
  '$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime]',
  '$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType=WindowsRuntime]',
  '$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]',
  '$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime]',
  '$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]',
  "$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
  'function Await($WinRtTask, $ResultType) {',
  '  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)',
  '  $netTask = $asTask.Invoke($null, @($WinRtTask))',
  '  $netTask.Wait(-1) | Out-Null',
  '  $netTask.Result',
  '}',
  '$path = $env:CHRONOLENS_OCR_IMAGE',
  "$langTag = $env:CHRONOLENS_OCR_LANG",
  "if (-not $langTag) { $langTag = 'zh-Hans-CN' }",
  '$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])',
  '$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])',
  '$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])',
  '$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])',
  '$engine = $null',
  'try { $lang = New-Object Windows.Globalization.Language($langTag); $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang) } catch {}',
  'if ($null -eq $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }',
  "if ($null -eq $engine) { Write-Output '__OCR_ENGINE_UNAVAILABLE__'; exit 3 }",
  '$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])',
  "Write-Output '__OCR_START__'",
  'Write-Output $result.Text',
  "Write-Output '__OCR_END__'",
].join('\n');

interface OcrOutcome {
  ok: boolean;
  text?: string;
  engine?: string;
  error?: string;
}

interface ProcessImageOutcome {
  width: number;
  height: number;
  phash: string;
  webpBytes: number;
  originalBytes: number;
}

function decodeImage(filePath: string): RgbaImage {
  const ext = path.extname(filePath).toLowerCase();
  const buffer = fs.readFileSync(filePath);
  if (ext === '.jpg' || ext === '.jpeg') {
    const decoded = decodeJpeg(buffer, {
      useTArray: true,
      formatAsRGBA: true,
      colorTransform: true,
    });
    const data = new Uint8ClampedArray(decoded.data.length);
    data.set(decoded.data);
    return { width: decoded.width, height: decoded.height, data };
  }
  const png = PNG.sync.read(buffer);
  const data = new Uint8ClampedArray(png.width * png.height * 4);
  data.set(png.data.subarray(0, data.length));
  return { width: png.width, height: png.height, data };
}

function downscale(image: RgbaImage, maxDimension: number): RgbaImage {
  const longest = Math.max(image.width, image.height);
  if (longest <= maxDimension) return image;
  const scale = maxDimension / longest;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const { width: sw, height: sh, data: src } = image;
  for (let y = 0; y < height; y += 1) {
    const fy = ((y + 0.5) * sh) / height - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = Math.max(0, Math.min(1, fy - y0));
    for (let x = 0; x < width; x += 1) {
      const fx = ((x + 0.5) * sw) / width - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = Math.max(0, Math.min(1, fx - x0));
      const di = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const p00 = src[(y0 * sw + x0) * 4 + c];
        const p10 = src[(y0 * sw + x1) * 4 + c];
        const p01 = src[(y1 * sw + x0) * 4 + c];
        const p11 = src[(y1 * sw + x1) * 4 + c];
        const top = p00 + (p10 - p00) * wx;
        const bottom = p01 + (p11 - p01) * wx;
        data[di + c] = Math.round(top + (bottom - top) * wy);
      }
      data[di + 3] = 255;
    }
  }
  return { width, height, data };
}

let webpReady: Promise<void> | null = null;

async function ensureWebp(): Promise<void> {
  if (!webpReady) {
    webpReady = (async () => {
      const useSimd = await simd().catch(() => true);
      const wasmFile = useSimd ? 'webp_enc_simd.wasm' : 'webp_enc.wasm';
      const wasmPath = path.join(__dirname, 'assets', wasmFile);
      const wasmBinary = fs.readFileSync(wasmPath);
      await webpEncoder.init({ wasmBinary });
    })();
  }
  return webpReady;
}

async function processImage(payload: Record<string, unknown>): Promise<ProcessImageOutcome> {
  const inputPath = String(payload.inputPath ?? '');
  const outputPath = String(payload.outputPath ?? '');
  const quality = Math.max(20, Math.min(95, Number(payload.quality) || 72));
  const maxDimension = Math.max(320, Number(payload.maxDimension) || 1920);
  if (!inputPath || !outputPath) throw new Error('process-image requires inputPath and outputPath');

  const decoded = decodeImage(inputPath);
  if (decoded.width <= 0 || decoded.height <= 0) throw new Error('empty image');
  const phash = computePHash(decoded);
  const scaled = downscale(decoded, maxDimension);

  await ensureWebp();
  const encoded = await encodeWebp(
    { data: scaled.data, width: scaled.width, height: scaled.height },
    { quality },
  );
  const webpBuffer = Buffer.from(encoded);
  if (webpBuffer.length < 12 || webpBuffer.subarray(0, 4).toString('ascii') !== 'RIFF') {
    throw new Error('webp encoding failed');
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, webpBuffer);
  return {
    width: scaled.width,
    height: scaled.height,
    phash,
    webpBytes: webpBuffer.length,
    originalBytes: fs.statSync(inputPath).size,
  };
}

function runWindowsOcr(imagePath: string): OcrOutcome {
  try {
    const encoded = Buffer.from(WIN_OCR_SCRIPT, 'utf16le').toString('base64');
    const result = spawnSync(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        encoded,
      ],
      {
        encoding: 'utf8',
        timeout: 25000,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
        env: {
          ...process.env,
          CHRONOLENS_OCR_IMAGE: imagePath,
          CHRONOLENS_OCR_LANG: process.env.CHRONOLENS_OCR_LANG || 'zh-Hans-CN',
        },
      },
    );
    const stdout = String(result.stdout ?? '');
    const stderr = String(result.stderr ?? '');
    if (stdout.includes('__OCR_ENGINE_UNAVAILABLE__')) {
      return { ok: false, error: 'Windows OCR 引擎不可用（缺少语言包）', engine: 'windows-ocr' };
    }
    const start = stdout.indexOf('__OCR_START__');
    const end = stdout.indexOf('__OCR_END__');
    if (result.status !== 0 || start < 0 || end < 0) {
      return {
        ok: false,
        engine: 'windows-ocr',
        error: (stderr || stdout || `ocr exit ${result.status}`).trim().slice(0, 300),
      };
    }
    const text = stdout.slice(start + '__OCR_START__'.length, end);
    return { ok: true, text: normalizeOcrText(text), engine: 'windows-ocr' };
  } catch (error) {
    return {
      ok: false,
      engine: 'windows-ocr',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function runTesseractOcr(imagePath: string): OcrOutcome {
  try {
    const result = spawnSync(
      'tesseract',
      [imagePath, 'stdout', '-l', 'chi_sim+eng'],
      { encoding: 'utf8', timeout: 20000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    );
    if (result.status !== 0 || !result.stdout) {
      return {
        ok: false,
        engine: 'tesseract',
        error: (String(result.stderr ?? '') || 'tesseract unavailable').trim().slice(0, 300),
      };
    }
    return { ok: true, text: normalizeOcrText(String(result.stdout)), engine: 'tesseract' };
  } catch (error) {
    return {
      ok: false,
      engine: 'tesseract',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function runOcr(payload: Record<string, unknown>): OcrOutcome {
  const imagePath = String(payload.imagePath ?? '');
  if (!imagePath || !fs.existsSync(imagePath)) {
    return { ok: false, error: 'OCR 输入图片不存在' };
  }
  // 优先系统原生能力（Windows.Media.Ocr），失败时按需回退 tesseract CLI
  if (process.platform === 'win32') {
    const native = runWindowsOcr(imagePath);
    if (native.ok) return native;
    const fallback = runTesseractOcr(imagePath);
    if (fallback.ok) return fallback;
    return { ok: false, engine: 'windows-ocr', error: native.error ?? fallback.error };
  }
  return runTesseractOcr(imagePath);
}

let queue: Promise<void> = Promise.resolve();

function handleMessage(raw: unknown): void {
  const event = raw as { data?: unknown } | undefined;
  const message = (
    event && typeof event === 'object' && 'data' in event && event.data
      ? event.data
      : raw
  ) as WorkerRequest;
  if (!message || typeof message.id !== 'number' || typeof message.type !== 'string') return;
  queue = queue
    .then(async () => {
      try {
        if (message.type === 'process-image') {
          const result = await processImage(message.payload ?? {});
          parentPort?.postMessage({ id: message.id, ok: true, result });
        } else if (message.type === 'ocr') {
          const result = runOcr(message.payload ?? {});
          parentPort?.postMessage({ id: message.id, ok: true, result });
        } else {
          parentPort?.postMessage({ id: message.id, ok: false, error: 'unknown job type' });
        }
      } catch (error) {
        parentPort?.postMessage({
          id: message.id,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })
    .catch(() => undefined);
}

if (!parentPort) {
  // 独立运行（非 utilityProcess）时退出，避免挂起
  process.exit(1);
} else {
  parentPort.on('message', handleMessage);
}
