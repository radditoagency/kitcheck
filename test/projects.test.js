import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { lint } from '../src/index.js';
import { readZip } from '../src/zip.js';
import { container, makeZip, ruleIds, template, widget } from './helpers.js';

const run = promisify(execFile);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cli = path.join(root, 'bin', 'kitcheck.js');

const manifest = (extra = {}) =>
  JSON.stringify({
    manifest_version: '1.0.1',
    title: 'Kit',
    page_builder: 'elementor',
    required_plugins: [{ name: 'Elementor', file: 'elementor/elementor.php' }],
    templates: [
      { name: 'Home', source: 'templates/home.json', screenshot: 'screenshots/home.jpg' },
      { name: 'About', source: 'templates/about.json', screenshot: 'screenshots/about.jpg' },
    ],
    ...extra,
  });

async function tempDir() {
  return mkdtemp(path.join(tmpdir(), 'kitcheck-'));
}

test('readZip reads stored and deflated entries', () => {
  const big = 'x'.repeat(500);
  const entries = readZip(makeZip({ 'a.txt': 'hi', 'dir/b.txt': big }));
  assert.deepEqual(entries.map((e) => e.name), ['a.txt', 'dir/b.txt']);
  assert.equal(entries[0].read().toString(), 'hi');
  assert.equal(entries[1].read().toString(), big);
  assert.throws(() => readZip(Buffer.from('not a zip at all, definitely not')), /Not a ZIP/);
});

test('checks a kit folder and its manifest', async () => {
  const dir = await tempDir();
  await mkdir(path.join(dir, 'templates'));
  await mkdir(path.join(dir, 'screenshots'));
  await writeFile(path.join(dir, 'manifest.json'), manifest());
  await writeFile(path.join(dir, 'templates', 'home.json'), template([container([widget('form')])]));
  await writeFile(path.join(dir, 'screenshots', 'home.jpg'), 'jpg');
  await writeFile(path.join(dir, 'site-settings.json'), '{"settings": {}}');

  const result = await lint([dir], { cwd: dir });
  const ids = ruleIds(result);
  assert.ok(ids.includes('kit/missing-file'));
  assert.ok(ids.includes('kit/screenshot'));
  assert.ok(ids.includes('kit/plugins'));
  assert.ok(ids.includes('deps/pro'));
  assert.ok(!ids.includes('format/unknown'), 'unknown JSON inside a kit is skipped');
  const missing = result.files.flatMap((f) => f.findings).find((f) => f.ruleId === 'kit/missing-file');
  assert.match(missing.message, /templates\/about\.json/);
});

test('kit/plugins is quiet when the manifest lists what templates need', async () => {
  const dir = await tempDir();
  await mkdir(path.join(dir, 'templates'));
  await writeFile(
    path.join(dir, 'manifest.json'),
    manifest({
      templates: [{ name: 'Home', source: 'templates/home.json' }],
      required_plugins: [
        { name: 'Elementor', file: 'elementor/elementor.php' },
        { name: 'Elementor Pro', file: 'elementor-pro/elementor-pro.php' },
        { name: 'Essential Addons for Elementor', file: 'essential-addons-for-elementor-lite/essential_adons_elementor.php' },
      ],
    }),
  );
  await writeFile(path.join(dir, 'templates', 'home.json'), template([container([widget('form'), widget('eael-fancy-text')])]));
  const ids = ruleIds(await lint([dir], { cwd: dir, pro: true }));
  assert.ok(!ids.includes('kit/plugins'));
});

test('checks a kit ZIP, including a nested top folder', async () => {
  const dir = await tempDir();
  const zip = makeZip({
    'my-kit/manifest.json': manifest(),
    'my-kit/templates/home.json': template([container([widget('heading')])]),
    'my-kit/templates/about.json': '{ broken',
    'my-kit/screenshots/home.jpg': 'jpg',
    'my-kit/screenshots/about.jpg': 'jpg',
    '__MACOSX/my-kit/._manifest.json': 'junk',
  });
  await writeFile(path.join(dir, 'kit.zip'), zip);
  const result = await lint(['kit.zip'], { cwd: dir });
  const byFile = Object.fromEntries(result.files.map((f) => [f.file, f.findings.map((x) => x.ruleId)]));
  assert.deepEqual(byFile['kit.zip:my-kit/templates/about.json'], ['json/invalid']);
  assert.deepEqual(byFile['kit.zip:my-kit/manifest.json'], []);
  assert.ok(!Object.keys(byFile).some((name) => name.includes('__MACOSX')));
});

test('a folder of ZIPs checks each ZIP', async () => {
  const dir = await tempDir();
  await writeFile(path.join(dir, 'one.zip'), makeZip({ 'a.json': template([]) }));
  await writeFile(path.join(dir, 'two.zip'), Buffer.from('broken'));
  const result = await lint(['.'], { cwd: dir });
  const ids = ruleIds(result);
  assert.ok(ids.includes('structure/empty'));
  assert.ok(ids.includes('input/unreadable'));
});

test('a missing path is reported, not thrown', async () => {
  const result = await lint(['nope.json'], { cwd: await tempDir() });
  assert.deepEqual(ruleIds(result), ['input/unreadable']);
});

test('CLI exit codes and formats', async () => {
  const dir = await tempDir();
  await writeFile(path.join(dir, 'ok.json'), template([container([widget('heading')])]));
  await writeFile(path.join(dir, 'warn.json'), template([container([widget('form')])]));
  await writeFile(path.join(dir, 'bad.json'), '{');
  const opts = { cwd: dir, env: { ...process.env, GITHUB_ACTIONS: '' } };

  const ok = await run(process.execPath, [cli, 'ok.json'], opts);
  assert.match(ok.stdout, /no problems found/);

  await run(process.execPath, [cli, 'warn.json'], opts); // warnings alone pass
  await assert.rejects(run(process.execPath, [cli, 'warn.json', '--strict'], opts), (err) => err.code === 1);
  await assert.rejects(run(process.execPath, [cli, 'warn.json', '--max-warnings', '0'], opts), (err) => err.code === 1);
  await run(process.execPath, [cli, 'warn.json', '--strict', '--pro'], opts);

  await assert.rejects(run(process.execPath, [cli, 'bad.json'], opts), (err) => {
    assert.equal(err.code, 1);
    assert.match(err.stdout, /json\/invalid/);
    return true;
  });

  const json = await run(process.execPath, [cli, 'warn.json', '--format', 'json'], opts);
  const parsed = JSON.parse(json.stdout);
  assert.equal(parsed.warningCount, 1);
  assert.equal(parsed.files[0].findings[0].ruleId, 'deps/pro');

  const gh = await run(process.execPath, [cli, 'warn.json', '--format=github'], opts);
  assert.match(gh.stdout, /^::warning file=warn\.json,line=\d+,col=\d+,title=kitcheck deps\/pro::/m);

  await assert.rejects(run(process.execPath, [cli, '--bogus'], opts), (err) => err.code === 2);
  await assert.rejects(run(process.execPath, [cli], opts), (err) => err.code === 2);
});

test('CLI reads a config file and standard input', async () => {
  const dir = await tempDir();
  await writeFile(path.join(dir, '.kitcheckrc.json'), JSON.stringify({ pro: true, rules: { 'assets/insecure': 'error' } }));
  await writeFile(path.join(dir, 'a.json'), template([container([widget('form', { note: 'http://example.com' })])]));
  const opts = { cwd: dir, env: { ...process.env, GITHUB_ACTIONS: '' } };

  await assert.rejects(run(process.execPath, [cli, 'a.json', '--format', 'json'], opts), (err) => {
    const parsed = JSON.parse(err.stdout);
    assert.deepEqual(parsed.files[0].findings.map((f) => [f.ruleId, f.severity]), [['assets/insecure', 'error']]);
    return true;
  });

  const child = execFile(process.execPath, [cli, '-', '--no-config', '--format', 'json'], opts);
  child.stdin.end(template([container([widget('heading')])]));
  const out = await new Promise((resolve) => {
    let data = '';
    child.stdout.on('data', (chunk) => (data += chunk));
    child.on('close', (code) => resolve({ code, data }));
  });
  assert.equal(out.code, 0);
  assert.equal(JSON.parse(out.data).files[0].file, 'stdin');
});
