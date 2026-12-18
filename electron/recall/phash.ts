export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const HASH_SIZE = 32;
const LOW_FREQ = 8;

function buildCosTable(): Float64Array {
  const table = new Float64Array(HASH_SIZE * HASH_SIZE);
  for (let u = 0; u < HASH_SIZE; u += 1) {
    for (let x = 0; x < HASH_SIZE; x += 1) {
      table[u * HASH_SIZE + x] = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * HASH_SIZE));
    }
  }
  return table;
}

const COS_TABLE = buildCosTable();

/**
 * 感知哈希（pHash）：32×32 灰度 → 二维 DCT → 取左上 8×8 低频系数（去 DC）→ 与中位数比较得到 64-bit。
 * 输出 16 位十六进制字符串；汉明距离越小越相似（≤6 视为重复截图）。
 */
export function computePHash(image: RgbaImage): string {
  const { width, height, data } = image;
  if (width <= 0 || height <= 0) return '0'.repeat(16);

  // 1) 灰度 + 32×32 区域平均采样
  const gray = new Float64Array(HASH_SIZE * HASH_SIZE);
  for (let y = 0; y < HASH_SIZE; y += 1) {
    const sy0 = Math.floor((y * height) / HASH_SIZE);
    const sy1 = Math.max(sy0 + 1, Math.ceil(((y + 1) * height) / HASH_SIZE));
    for (let x = 0; x < HASH_SIZE; x += 1) {
      const sx0 = Math.floor((x * width) / HASH_SIZE);
      const sx1 = Math.max(sx0 + 1, Math.ceil(((x + 1) * width) / HASH_SIZE));
      let sum = 0;
      let count = 0;
      for (let sy = sy0; sy < sy1 && sy < height; sy += 1) {
        for (let sx = sx0; sx < sx1 && sx < width; sx += 1) {
          const idx = (sy * width + sx) * 4;
          sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          count += 1;
        }
      }
      gray[y * HASH_SIZE + x] = count > 0 ? sum / count : 0;
    }
  }

  // 2) 行方向 DCT
  const rows = new Float64Array(HASH_SIZE * HASH_SIZE);
  for (let y = 0; y < HASH_SIZE; y += 1) {
    for (let u = 0; u < HASH_SIZE; u += 1) {
      let sum = 0;
      for (let x = 0; x < HASH_SIZE; x += 1) {
        sum += gray[y * HASH_SIZE + x] * COS_TABLE[u * HASH_SIZE + x];
      }
      rows[y * HASH_SIZE + u] = sum;
    }
  }

  // 3) 列方向 DCT，仅保留 8×8 低频（跳过 DC）
  const coeffs: number[] = [];
  for (let v = 0; v < LOW_FREQ; v += 1) {
    for (let u = 0; u < LOW_FREQ; u += 1) {
      if (v === 0 && u === 0) continue;
      let sum = 0;
      for (let y = 0; y < HASH_SIZE; y += 1) {
        sum += rows[y * HASH_SIZE + u] * COS_TABLE[v * HASH_SIZE + y];
      }
      coeffs.push(sum);
    }
  }

  // 4) 与中位数比较生成 64 位
  const sorted = [...coeffs].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  let bits = '';
  for (const value of coeffs) {
    bits += value > median ? '1' : '0';
  }
  bits = bits.padEnd(64, '0').slice(0, 64);
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}
