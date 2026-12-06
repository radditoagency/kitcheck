export type Severity = 'off' | 'info' | 'warning' | 'error';

export interface Options {
  /** The site has Elementor Pro. Turns off the deps/pro rule. */
  pro?: boolean;
  /** Oldest Elementor version the files must work with, such as "3.21". */
  target?: string | null;
  /** Hosts media may load from without a warning. Subdomains are included. */
  allowHosts?: string[];
  /** Widget types you know are installed, so deps/addon skips them. */
  knownWidgets?: string[];
  /** Widget type prefixes you know are installed, such as "acme-". */
  knownWidgetPrefixes?: string[];
  /** Change rule severities, for example { "assets/insecure": "off" }. */
  rules?: Record<string, Severity | 'warn'>;
}

export interface LintOptions extends Options {
  /** Folder that relative paths are resolved from. Defaults to process.cwd(). */
  cwd?: string;
}

export interface LintTextOptions extends Options {
  /** Name to show in reports. Defaults to "input.json". */
  filename?: string;
}

export interface Finding {
  ruleId: string;
  severity: Exclude<Severity, 'off'>;
  message: string;
  /** JSON pointer to the problem, such as "/content/0/elements/1". */
  pointer: string;
  /** Short label for the element, such as "heading 2b8d0f4". */
  element?: string;
  line?: number;
  column?: number;
}

export interface FileResult {
  /** File name as shown in reports. Files inside a ZIP look like "kit.zip:templates/home.json". */
  file: string;
  format: 'template' | 'clipboard' | 'element-data' | 'kit-manifest' | 'other' | null;
  findings: Finding[];
  stats: {
    elements: number;
    widgets: Record<string, number>;
    needsPro: boolean;
    addonWidgets: string[];
  } | null;
}

export interface LintResult {
  files: FileResult[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

export interface RuleInfo {
  id: string;
  severity: Exclude<Severity, 'off'>;
  description: string;
}

/** Check .json files, folders and .zip archives. Use "-" to read standard input. */
export function lint(inputs: string[], options?: LintOptions): Promise<LintResult>;

/** Check a single JSON string. */
export function lintText(text: string, options?: LintTextOptions): LintResult;

/** Every rule kitcheck knows, with its default severity. */
export const rules: readonly RuleInfo[];

/** Find .kitcheckrc.json, .kitcheckrc, kitcheck.config.json or a "kitcheck" key in package.json. */
export function findConfig(cwd: string): Promise<{ path: string; config: Options } | null>;

export class UsageError extends Error {}
