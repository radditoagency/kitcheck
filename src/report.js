// Output formats: "pretty" for people, "json" for tools, "github" for
// GitHub Actions annotations.

export const FORMATS = ['pretty', 'json', 'github'];

export function format(result, name, opts = {}) {
  switch (name) {
    case 'json':
      return `${JSON.stringify(result, null, 2)}\n`;
    case 'github':
      return github(result, opts);
    default:
      return pretty(result, opts);
  }
}

function pretty(result, { color = false, quiet = false } = {}) {
  const paint = (code) => (text) => (color ? `\u001b[${code}m${text}\u001b[0m` : text);
  const red = paint('31');
  const yellow = paint('33');
  const blue = paint('34');
  const dim = paint('2');
  const bold = paint('1');
  const green = paint('32');
  const label = { error: red('error'), warning: yellow('warn '), info: blue('info ') };

  const lines = [];
  for (const file of result.files) {
    const findings = quiet ? file.findings.filter((f) => f.severity === 'error') : file.findings;
    if (findings.length === 0) continue;
    lines.push('', bold(file.file));
    for (const f of findings) {
      const where = f.line ? `${f.line}:${f.column}` : '';
      const el = f.element ? dim(`[${f.element}] `) : '';
      lines.push(`  ${dim(where.padEnd(8))} ${label[f.severity]}  ${el}${f.message}  ${dim(f.ruleId)}`);
    }
  }

  const checked = result.files.length;
  const total = result.errorCount + result.warningCount + result.infoCount;
  lines.push('');
  if (total === 0) {
    lines.push(green(`✓ ${checked} file(s) checked, no problems found.`));
  } else {
    const parts = [
      result.errorCount && red(`${result.errorCount} error(s)`),
      result.warningCount && yellow(`${result.warningCount} warning(s)`),
      result.infoCount && blue(`${result.infoCount} info`),
    ].filter(Boolean);
    lines.push(`${parts.join(', ')} in ${checked} file(s) checked.`);
  }
  return `${lines.join('\n')}\n`;
}

function github(result, { quiet = false } = {}) {
  const command = { error: 'error', warning: 'warning', info: 'notice' };
  const lines = [];
  for (const file of result.files) {
    // A file inside a ZIP has no path in the repository, so annotate the ZIP.
    const [path, inner] = splitZipPath(file.file);
    for (const f of file.findings) {
      if (quiet && f.severity !== 'error') continue;
      const props = [`file=${escapeProperty(path)}`];
      if (f.line && !inner) props.push(`line=${f.line}`, `col=${f.column}`);
      props.push(`title=${escapeProperty(`kitcheck ${f.ruleId}`)}`);
      const prefix = inner ? `${inner}: ` : '';
      const el = f.element ? `[${f.element}] ` : '';
      lines.push(`::${command[f.severity]} ${props.join(',')}::${escapeData(`${prefix}${el}${f.message}`)}`);
    }
  }
  lines.push(`kitcheck: ${result.errorCount} error(s), ${result.warningCount} warning(s), ${result.infoCount} info.`);
  return `${lines.join('\n')}\n`;
}

function splitZipPath(display) {
  const match = /^(.*?\.zip):(.+)$/i.exec(display);
  return match ? [match[1], match[2]] : [display, null];
}

function escapeData(value) {
  return value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

function escapeProperty(value) {
  return escapeData(value).replaceAll(':', '%3A').replaceAll(',', '%2C');
}
