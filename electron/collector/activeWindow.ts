import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import readline from 'node:readline';
import type { Logger } from '../logger';
import type { ActiveWindowSnapshot } from './privacy';

export interface ActiveWindowCollectorOptions {
  logger: Logger;
  onSnapshot: (snapshot: ActiveWindowSnapshot) => void;
  pollIntervalMs?: number;
}

const POWERSHELL_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class ChronoLensActiveWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
'@
while ($true) {
  try {
    $h = [ChronoLensActiveWindow]::GetForegroundWindow()
    $sb = New-Object System.Text.StringBuilder 512
    [void][ChronoLensActiveWindow]::GetWindowText($h, $sb, 512)
    $procId = 0
    [void][ChronoLensActiveWindow]::GetWindowThreadProcessId($h, [ref]$procId)
    $procName = ''
    if ($procId -gt 0) {
      $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
      if ($p) { $procName = $p.ProcessName }
    }
    $line = @{ process = $procName; title = $sb.ToString(); pid = [int]$procId } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($line)
    [Console]::Out.Flush()
  } catch {}
  Start-Sleep -Milliseconds 1500
}
`;

const OSASCRIPT_SOURCE = `tell application "System Events"
  set frontApp to first application process whose frontmost is true
  set appName to name of frontApp
  try
    set winTitle to name of front window of frontApp
  on error
    set winTitle to ""
  end try
  return appName & tab & winTitle
end tell`;

function parseSnapshotLine(line: string): ActiveWindowSnapshot | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const data = JSON.parse(trimmed) as {
      process?: unknown;
      title?: unknown;
      pid?: unknown;
    };
    const processName = typeof data.process === 'string' ? data.process.trim() : '';
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    const pid = typeof data.pid === 'number' ? data.pid : undefined;
    if (!processName && !title) return null;
    return { process: processName, title, ...(pid ? { pid } : {}) };
  } catch {
    return null;
  }
}

function runCommand(command: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 1500 }, (error, stdout) => {
      resolve(error ? '' : String(stdout).trim());
    });
  });
}

/**
 * 活跃窗口元数据采集：只读进程名 / 窗口标题 / PID，按平台采用轻量适配：
 * - Windows：常驻 PowerShell 进程（P/Invoke user32）逐行输出 JSON
 * - macOS：osascript 轮询 System Events
 * - Linux：xdotool + /proc/<pid>/comm
 */
export class ActiveWindowCollector {
  private readonly logger: Logger;
  private readonly onSnapshot: ActiveWindowCollectorOptions['onSnapshot'];
  private readonly pollIntervalMs: number;

  private stopped = true;
  private available = false;
  private child: ChildProcess | null = null;
  private restartTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private polling = false;
  private warnedMissing = false;

  constructor(options: ActiveWindowCollectorOptions) {
    this.logger = options.logger;
    this.onSnapshot = options.onSnapshot;
    this.pollIntervalMs = options.pollIntervalMs ?? 2000;
  }

  isAvailable(): boolean {
    return this.available;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    if (process.platform === 'win32') {
      this.startWindowsProvider();
    } else if (process.platform === 'darwin') {
      this.pollTimer = setInterval(() => this.pollDarwin(), this.pollIntervalMs);
      this.pollTimer.unref?.();
      this.pollDarwin();
    } else {
      this.pollTimer = setInterval(() => void this.pollLinux(), this.pollIntervalMs);
      this.pollTimer.unref?.();
      void this.pollLinux();
    }
  }

  stop(): void {
    this.stopped = true;
    this.available = false;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.child) {
      const child = this.child;
      this.child = null;
      child.removeAllListeners();
      try {
        child.kill();
      } catch {
        // ignore kill failures
      }
    }
  }

  private startWindowsProvider(): void {
    if (this.stopped) return;
    const encoded = Buffer.from(POWERSHELL_SCRIPT, 'utf16le').toString('base64');
    let child: ChildProcess;
    try {
      child = spawn(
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
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      );
    } catch (error) {
      this.logger.warn('Active window provider failed to spawn', {
        error: String(error),
      });
      this.scheduleRestart();
      return;
    }
    this.child = child;
    let stderrTail = '';
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderrTail = `${stderrTail}${String(chunk)}`.slice(-400);
    });
    if (child.stdout) {
      const lines = readline.createInterface({ input: child.stdout });
      lines.on('line', (line) => {
        if (this.stopped) return;
        const snapshot = parseSnapshotLine(line);
        if (!snapshot) return;
        this.available = true;
        this.onSnapshot(snapshot);
      });
    }
    child.on('error', (error) => {
      this.logger.warn('Active window provider error', { error: String(error) });
      this.available = false;
    });
    child.on('exit', (code) => {
      if (this.child === child) this.child = null;
      this.available = false;
      if (this.stopped) return;
      this.logger.warn('Active window provider exited, restarting', {
        code,
        stderr: stderrTail.trim() || undefined,
      });
      this.scheduleRestart();
    });
  }

  private scheduleRestart(): void {
    if (this.stopped || this.restartTimer) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (process.platform === 'win32') this.startWindowsProvider();
    }, 8000);
    this.restartTimer.unref?.();
  }

  private pollDarwin(): void {
    if (this.stopped) return;
    execFile(
      '/usr/bin/osascript',
      ['-e', OSASCRIPT_SOURCE],
      { timeout: 1800 },
      (error, stdout) => {
        if (error || this.stopped) return;
        const text = String(stdout).trim();
        if (!text) return;
        const [appName, ...rest] = text.split('\t');
        const processName = (appName ?? '').trim();
        const title = rest.join('\t').trim();
        if (!processName && !title) return;
        this.available = true;
        this.onSnapshot({ process: processName, title });
      },
    );
  }

  private async pollLinux(): Promise<void> {
    if (this.stopped || this.polling) return;
    this.polling = true;
    try {
      const title = await runCommand('xdotool', ['getactivewindow', 'getwindowname']);
      const pidText = await runCommand('xdotool', ['getactivewindow', 'getwindowpid']);
      if (this.stopped) return;
      if (!title && !pidText) {
        if (!this.warnedMissing) {
          this.warnedMissing = true;
          this.logger.warn('Active window collection unavailable: xdotool not found');
        }
        this.available = false;
        return;
      }
      let processName = '';
      let pid: number | undefined;
      if (/^\d+$/.test(pidText)) {
        pid = Number(pidText);
        try {
          processName = fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
        } catch {
          processName = '';
        }
      }
      this.available = true;
      this.onSnapshot({ process: processName, title, ...(pid ? { pid } : {}) });
    } finally {
      this.polling = false;
    }
  }
}
