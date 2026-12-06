#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { lint, rules } from '../src/index.js';
import { findConfig, loadConfigFile, resolveOptions, UsageError } from '../src/config.js';
import { format, FORMATS } from '../src/report.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const HELP = `kitcheck ${pkg.version}
Check Elementor templates, copied elements and template kits before you import them.

Usage
  kitcheck [options] <file.json | folder | kit.zip>...
  kitcheck [options] -            read JSON from standard input

Options
  --pro                    The site has Elementor Pro (stops Pro warnings)
  --target <version>       Oldest Elementor version the files must work with
  --allow-host <host>      Host that media may load from (repeat for more)
  --known-widget <type>    Widget type you know is installed (repeat for more)
  --rule <id>=<severity>   Set a rule to off, info, warning or error
  --format <name>          pretty, json or github (github is the default in GitHub Actions)
  --quiet                  Show errors only
  --strict                 Fail on warnings as well as errors
  --max-warnings <n>       Fail when there are more than n warnings
  --config <file>          Use this config file
  --no-config              Ignore .kitcheckrc.json and package.json settings
  --list-rules             List every rule and exit
  -v, --version            Print the version
  -h, --help               Show this help

Exit codes: 0 no failures, 1 problems found, 2 bad usage or crash.
Docs: ${pkg.homepage ?? 'see README.md'}
`;

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) return void process.stdout.write(HELP);
  if (args.version) return void process.stdout.write(`${pkg.version}\n`);
  if (args.listRules) return void process.stdout.write(listRules());
  if (args.inputs.length === 0) throw new UsageError('Give at least one file, folder or ZIP to check. Run kitcheck --help for usage.');

  let fileConfig = null;
  if (args.config) fileConfig = await loadConfigFile(args.config);
  else if (args.useConfig) fileConfig = (await findConfig(process.cwd()))?.config ?? null;

  const cliOptions = {
    pro: args.pro || undefined,
    target: args.target,
    allowHosts: args.allowHosts,
    knownWidgets: args.knownWidgets,
    rules: args.rules,
  };
  const options = resolveOptions(fileConfig, cliOptions);
  const result = await lint(args.inputs, { ...options, cwd: process.cwd() });

  const outputFormat = args.format ?? (process.env.GITHUB_ACTIONS === 'true' ? 'github' : 'pretty');
  const color = Boolean(process.stdout.isTTY) && !('NO_COLOR' in process.env);
  process.stdout.write(format(result, outputFormat, { color, quiet: args.quiet }));

  const tooManyWarnings =
    (args.strict && result.warningCount > 0) ||
    (args.maxWarnings !== null && result.warningCount > args.maxWarnings);
  return result.errorCount > 0 || tooManyWarnings ? 1 : 0;
}

function parseArgs(argv) {
  const args = {
    inputs: [],
    allowHosts: [],
    knownWidgets: [],
    rules: {},
    pro: false,
    target: undefined,
    format: undefined,
    quiet: false,
    strict: false,
    maxWarnings: null,
    config: null,
    useConfig: true,
    listRules: false,
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    if (arg === '--') {
      args.inputs.push(...argv.slice(i + 1));
      break;
    }
    let inline = null;
    if (arg.startsWith('--') && arg.includes('=')) {
      [arg, inline] = [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)];
    }
    const value = () => {
      if (inline !== null) return inline;
      const next = argv[++i];
      if (next === undefined) throw new UsageError(`${arg} needs a value`);
      return next;
    };
    switch (arg) {
      case '--pro': args.pro = true; break;
      case '--target': args.target = value(); break;
      case '--allow-host': args.allowHosts.push(value()); break;
      case '--known-widget': args.knownWidgets.push(value()); break;
      case '--rule': {
        const spec = value();
        const at = spec.lastIndexOf('=');
        if (at < 1) throw new UsageError(`--rule needs id=severity, for example --rule assets/insecure=off`);
        args.rules[spec.slice(0, at)] = spec.slice(at + 1);
        break;
      }
      case '--format': {
        args.format = value();
        if (!FORMATS.includes(args.format)) throw new UsageError(`--format must be one of ${FORMATS.join(', ')}`);
        break;
      }
      case '--quiet': args.quiet = true; break;
      case '--strict': args.strict = true; break;
      case '--max-warnings': {
        const n = Number(value());
        if (!Number.isInteger(n) || n < 0) throw new UsageError('--max-warnings needs a whole number of 0 or more');
        args.maxWarnings = n;
        break;
      }
      case '--config': args.config = value(); break;
      case '--no-config': args.useConfig = false; break;
      case '--list-rules': args.listRules = true; break;
      case '-h':
      case '--help': args.help = true; break;
      case '-v':
      case '--version': args.version = true; break;
      default:
        if (arg.startsWith('-') && arg !== '-') throw new UsageError(`Unknown option ${arg}. Run kitcheck --help for usage.`);
        args.inputs.push(arg);
    }
  }
  return args;
}

function listRules() {
  const width = Math.max(...rules.map((r) => r.id.length));
  const lines = rules.map((r) => `${r.id.padEnd(width)}  ${r.severity.padEnd(7)}  ${r.description}`);
  return `${lines.join('\n')}\n`;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code ?? 0;
  },
  (err) => {
    if (err instanceof UsageError) {
      process.stderr.write(`kitcheck: ${err.message}\n`);
    } else {
      process.stderr.write(`kitcheck crashed: ${err.stack ?? err}\nPlease report this at ${pkg.bugs?.url ?? 'the project issue tracker'}.\n`);
    }
    process.exitCode = 2;
  },
);
