/** 召回文本归一化：去 CJK 之间空格、下划线转空格，让 OCR 结果与代码报错码可按同一形式检索。 */
function collapseCjkSpaces(input: string): string {
  return input.replace(/(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, '');
}

/** 用于写入 FTS 索引与对比的文本。 */
export function normalizeIndexText(input: string): string {
  if (!input) return '';
  return collapseCjkSpaces(
    input.replace(/\r\n?/g, '\n').replace(/[ \t\u3000]+/g, ' ').trim(),
  )
    .replace(/_/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** 用于查询的文本（与索引文本同一归一化规则）。 */
export function normalizeQueryText(input: string): string {
  return normalizeIndexText(input);
}

/** OCR 输出展示用文本：保留换行，清理 CJK 字符间多余空格。 */
export function normalizeOcrText(input: string): string {
  const lines = input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => collapseCjkSpaces(line.replace(/[ \t\u3000]+/g, ' ').trim()))
    .filter((line) => line.length > 0);
  return lines.join('\n').trim();
}
