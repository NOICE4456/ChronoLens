import fs from 'node:fs';

export interface Logger {
  info: (message: string, meta?: unknown) => void;
  warn: (message: string, meta?: unknown) => void;
  error: (message: string, meta?: unknown) => void;
}

function serializeMeta(meta: unknown): string {
  if (meta === undefined) return '';
  if (meta instanceof Error) return ` ${meta.stack ?? meta.message}`;
  try {
    return ` ${JSON.stringify(meta)}`;
  } catch {
    return ` ${String(meta)}`;
  }
}

export function createLogger(logPath?: string): Logger {
  const write = (level: 'INFO' | 'WARN' | 'ERROR', message: string, meta?: unknown) => {
    const line = `[${new Date().toISOString()}] [${level}] ${message}${serializeMeta(meta)}`;
    if (level === 'ERROR') console.error(line);
    else console.log(line);
    if (!logPath) return;
    try {
      fs.appendFileSync(logPath, `${line}\n`, 'utf8');
    } catch {
      // 日志写入失败不影响主流程
    }
  };
  return {
    info: (message, meta) => write('INFO', message, meta),
    warn: (message, meta) => write('WARN', message, meta),
    error: (message, meta) => write('ERROR', message, meta),
  };
}
