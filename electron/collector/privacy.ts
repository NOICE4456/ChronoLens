/** 活跃窗口的无害元数据快照（仅进程名、窗口标题、PID；不读取窗口内容）。 */
export interface ActiveWindowSnapshot {
  process: string;
  title: string;
  pid?: number;
}

export interface RedactResult {
  text: string;
  /** 命中规则次数（所有规则合计）。 */
  hits: number;
  /** 命中的规则 ID 列表。 */
  ruleIds: string[];
}

/** 默认密码管理器 / 凭据管理进程黑名单（小写匹配，额外黑名单来自用户配置）。 */
export const DEFAULT_BLACKLIST_PROCESSES: readonly string[] = [
  'keepass',
  'keepassxc',
  'keepassx',
  'keepass2',
  '1password',
  'bitwarden',
  'lastpass',
  'dashlane',
  'enpass',
  'roboform',
  'keeper',
  'nordpass',
  'protonpass',
  'authenticator',
];

/** 隐身 / 无痕 / 隐私浏览窗口标题特征。 */
export const BLOCKED_WINDOW_TITLE_RE =
  /(无痕|隐身|隐私浏览|私密浏览|inprivate|incognito|private browsing)/i;

/** 敏感文件名（凭据、密钥、环境变量、浏览器凭证库等），文件监听只存元数据并命中即拦截。 */
export const SENSITIVE_FILE_RE =
  /(?:^|[\\/])(?:\.env(?:\.[^\\/]*)?|\.npmrc|\.pypirc|\.netrc|id_rsa(?:\.pub)?|id_ed25519(?:\.pub)?|credentials?(?:\.[^\\/]*)?|secrets?(?:\.[^\\/]*)?|passwords?(?:\.[^\\/]*)?|[^\\/]*\.(?:pem|key|p12|pfx|keystore|jks)|cookies\.sqlite|login data[^\\/]*)$/i;

export function normalizeProcessName(raw: string): string {
  const base = raw.trim().split(/[\\/]/).pop() ?? '';
  return base.replace(/\.(exe|app|bin)$/i, '').trim().toLowerCase();
}

export function isProcessBlacklisted(
  processName: string,
  extraBlacklist: readonly string[] = [],
): boolean {
  const name = normalizeProcessName(processName);
  if (!name) return false;
  const rules = [...DEFAULT_BLACKLIST_PROCESSES, ...extraBlacklist]
    .map((item) => normalizeProcessName(item))
    .filter((item) => item.length >= 3);
  return rules.some((rule) => name === rule || name.includes(rule));
}

export function isWindowBlocked(
  snapshot: ActiveWindowSnapshot | null | undefined,
  extraBlacklist: readonly string[] = [],
): boolean {
  if (!snapshot) return false;
  if (isProcessBlacklisted(snapshot.process, extraBlacklist)) return true;
  return BLOCKED_WINDOW_TITLE_RE.test(snapshot.title ?? '');
}

export function isSensitiveFilePath(filePath: string): boolean {
  return SENSITIVE_FILE_RE.test(filePath);
}

interface RedactionRule {
  id: string;
  re: RegExp;
  replace: string;
}

/**
 * 文本脱敏规则：只保留结构、把敏感值替换为 [已脱敏]。
 * 顺序从强特征（私钥块 / 已知前缀 Token）到通用 key=value 凭据。
 */
const REDACTION_RULES: readonly RedactionRule[] = [
  {
    id: 'pem-private-key',
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replace: '[已脱敏:私钥]',
  },
  {
    id: 'authorization-bearer',
    re: /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi,
    replace: '$1[已脱敏]',
  },
  {
    id: 'jwt',
    re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replace: '[已脱敏:JWT]',
  },
  {
    id: 'api-key-prefix',
    re: /\b(?:sk|pk|rk)-(?:live-|test-|proj-)?[A-Za-z0-9_-]{12,}\b/g,
    replace: '[已脱敏]',
  },
  {
    id: 'github-token',
    re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/g,
    replace: '[已脱敏]',
  },
  {
    id: 'slack-token',
    re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
    replace: '[已脱敏]',
  },
  {
    id: 'aws-access-key',
    re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replace: '[已脱敏]',
  },
  {
    id: 'google-api-key',
    re: /\bAIza[0-9A-Za-z_-]{30,}\b/g,
    replace: '[已脱敏]',
  },
  {
    id: 'url-credential',
    re: /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi,
    replace: '$1$2:[已脱敏]@',
  },
  {
    id: 'url-sensitive-query',
    re: /([?&](?:token|access_token|refresh_token|id_token|key|api_key|apikey|secret|password|passwd|pwd|auth|authorization|session|sessionid|sig|signature)=)[^&#\s]+/gi,
    replace: '$1[已脱敏]',
  },
  {
    id: 'kv-credential',
    re: /((?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|auth[_-]?token|session[_-]?id)\s*[:=]\s*["']?)([^\s"'`,;&}\])]{3,})/gi,
    replace: '$1[已脱敏]',
  },
];

export function redactText(input: string): RedactResult {
  if (!input) return { text: input, hits: 0, ruleIds: [] };
  let text = input;
  let hits = 0;
  const ruleIds = new Set<string>();
  for (const rule of REDACTION_RULES) {
    const matches = text.match(rule.re);
    if (!matches || matches.length === 0) continue;
    hits += matches.length;
    ruleIds.add(rule.id);
    text = text.replace(rule.re, rule.replace);
  }
  return { text, hits, ruleIds: [...ruleIds] };
}

/** 截断过长文本，控制在隐私预算内。 */
export function clipText(input: string, maxChars: number): { text: string; truncated: boolean } {
  if (input.length <= maxChars) return { text: input, truncated: false };
  return { text: `${input.slice(0, maxChars)}…`, truncated: true };
}

export function sanitizeWhitespace(input: string): string {
  return input.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
}
