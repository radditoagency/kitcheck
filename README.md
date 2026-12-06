# KitCheck

[![npm](https://img.shields.io/npm/v/kitcheck)](https://www.npmjs.com/package/kitcheck) [![CI](https://github.com/radditoagency/kitcheck/actions/workflows/ci.yml/badge.svg)](https://github.com/radditoagency/kitcheck/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Check Elementor templates, copied sections and template kits for problems **before** you import them or ship them to buyers.

```text
$ npx kitcheck my-kit.zip

my-kit.zip:templates/home.json
  17:13    error  [image c0ffee1] The id "c0ffee1" is also used on line 12. Duplicate ids make styles and edits apply to the wrong element.  ids/duplicate
  24:13    warn   [form 5d6e7f8] Needs Elementor Pro: uses the "form" widget. Without Pro this part will not work. Pass --pro if the site has Pro.  deps/pro
  31:13    warn   "eael-fancy-text" is not an Elementor or Elementor Pro widget. It probably comes from Essential Addons for Elementor, which must be active on the site or the widget will not render.  deps/addon
  21:58    warn   [image c0ffee1] Media loads from demo.mytheme.com (http://demo.mytheme.com/wp-content/uploads/2026/05/team.jpg). Elementor downloads it during import, so it will be missing if that site goes offline or blocks the request.  assets/external

my-kit.zip:manifest.json
  12:77    error  The manifest lists "templates/contact.json", but that file is not in the kit.  kit/missing-file

2 error(s), 3 warning(s) in 4 file(s) checked.
```

Elementor will happily import a template that needs Pro on a site without Pro, pulls images from a demo server that is about to go offline, or carries a staging link into a client's live site. You find out after the import, usually from the client. KitCheck finds it first.

- **No dependencies.** Plain Node.js, nothing to install beyond the package itself.
- **Reads everything Elementor writes:** library exports (`.json`), copied elements from the clipboard, raw `_elementor_data`, template kit folders and kit `.zip` files.
- **Built for CI.** Exit codes, JSON output and GitHub annotations, plus a ready-made GitHub Action.
- **Line numbers for every problem**, even inside minified exports.

## Install

Needs Node.js 18.17 or newer.

```bash
npx kitcheck path/to/template.json          # run once without installing
npm install --save-dev kitcheck             # add to a project
npm install --global kitcheck               # use anywhere
```

## Use

```bash
kitcheck home.json                          # one template
kitcheck templates/                         # every .json and .zip in a folder
kitcheck northwind-kit.zip                  # a template kit
kitcheck --pro --target 3.24 kits/          # the site has Pro and runs Elementor 3.24
pbpaste | kitcheck -                        # a copied section on your clipboard (macOS)
```

Copy-paste section libraries put Elementor JSON on your clipboard. To check a section before you paste it into a site, pipe the clipboard into KitCheck with `-` (`pbpaste` on macOS, `xclip -o -selection clipboard` on Linux, `Get-Clipboard | npx kitcheck -` in PowerShell).

### Options

| Option | What it does |
| --- | --- |
| `--pro` | The site has Elementor Pro. Turns off Pro warnings. |
| `--target <version>` | Oldest Elementor version the files must work with, such as `3.24`. |
| `--allow-host <host>` | A host media may load from, such as your CDN. Repeat for more. Subdomains count. |
| `--known-widget <type>` | A widget type you know is installed. Repeat for more. |
| `--rule <id>=<severity>` | Set a rule to `off`, `info`, `warning` or `error`. |
| `--format <name>` | `pretty` (default), `json` or `github`. Inside GitHub Actions the default is `github`. |
| `--quiet` | Show errors only. |
| `--strict` | Fail on warnings too. |
| `--max-warnings <n>` | Fail when there are more than `n` warnings. |
| `--config <file>` / `--no-config` | Use a specific config file, or ignore config files. |
| `--list-rules` | Print every rule. |

Exit codes: `0` nothing failed, `1` problems found, `2` bad usage or a crash.

## What it checks

| Rule | Default | Catches |
| --- | --- | --- |
| `json/invalid` | error | Files that are not valid JSON, with the line and column. |
| `format/unknown` | error | A file you named that is not an Elementor file. |
| `input/unreadable` | error | Missing paths and broken or encrypted ZIP files. |
| `structure/empty` | warning | Templates with no elements. |
| `structure/element` | error | Elements without an `elType`, or with `elements` that is not an array. |
| `structure/unknown-type` | warning | Element types Elementor does not use. |
| `structure/widget-type` | error | Widgets without a `widgetType`. |
| `structure/nesting` | error | Columns outside sections, sections holding anything but columns, widgets at the top level. |
| `structure/widget-children` | warning | Child elements inside a widget that cannot hold them. |
| `structure/settings` | error | `settings` that is not an object. |
| `ids/missing` | error | Elements without an id. |
| `ids/duplicate` | error | The same id used twice in one file. |
| `ids/format` | warning | Ids that do not look like Elementor ids and can break CSS selectors. |
| `deps/pro` | warning | Pro widgets, Theme Builder template types, dynamic tags, sticky and motion effects. |
| `deps/addon` | warning | Widgets from addon plugins, with a guess at which plugin. |
| `compat/target` | error | Containers or Atomic (Elementor 4) elements when `--target` is older than they need. |
| `assets/external` | warning | Images, video, fonts and Lottie files loaded from another site. |
| `assets/insecure` | warning | `http://` links and media. |
| `links/dev-host` | warning | Links to `localhost`, private IPs, `.local` and `.test` sites, and `staging.` hosts. |
| `security/script` | warning | `<script>` tags, inline event handlers and `javascript:` links in settings. |
| `meta/title` | warning | Library exports without a title. |
| `meta/type` | warning | Library exports without a template type, or with one Elementor does not know. |
| `kit/missing-file` | error | Kit manifests that list a template file the kit does not include. |
| `kit/screenshot` | warning | Kit manifests that list a missing screenshot. |
| `kit/plugins` | warning | Kit manifests that leave out Elementor Pro or addon plugins the templates need. |

More detail, with examples, is in [docs/rules.md](docs/rules.md).

## Configuration

Put a `.kitcheckrc.json` in your project (or a `"kitcheck"` key in `package.json`). KitCheck looks in the current folder and its parents.

```json
{
  "pro": true,
  "target": "3.24",
  "allowHosts": ["cdn.mystudio.com"],
  "knownWidgets": ["my-custom-slider"],
  "knownWidgetPrefixes": ["acme-"],
  "rules": {
    "assets/insecure": "error",
    "ids/format": "off"
  }
}
```

Command-line options override the config file.

## GitHub Action

Fail a pull request when a template breaks, with annotations on the changed lines:

```yaml
name: Check templates
on: [push, pull_request]

jobs:
  kitcheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: radditoagency/kitcheck@v0.1.0
        with:
          path: templates
          pro: true
          target: '3.24'
```

| Input | Default | Meaning |
| --- | --- | --- |
| `path` | `.` | Files, folders or ZIPs to check, separated by spaces. |
| `pro` | `false` | The site has Elementor Pro. |
| `target` | | Oldest Elementor version to support. |
| `strict` | `false` | Fail on warnings too. |
| `args` | | Any other KitCheck options. |

## Use it from code

```js
import { lint, lintText } from 'kitcheck';

const result = await lint(['kits/northwind.zip'], { pro: true, target: '3.24' });
console.log(result.errorCount, result.warningCount);

for (const file of result.files) {
  for (const finding of file.findings) {
    console.log(file.file, finding.line, finding.ruleId, finding.message);
  }
}

// Check a string, for example JSON an AI tool just generated
const check = lintText(generatedJson, { filename: 'generated.json' });
if (check.errorCount > 0) throw new Error('The generated layout will not import cleanly');
```

TypeScript types are included.

## Limits

KitCheck reads files. It does not run WordPress or Elementor, so it cannot tell whether a widget renders the way you expect, and the lists of Pro and core widgets are kept by hand. If KitCheck gets a widget wrong, [open an issue](../../issues/new/choose) or send a pull request that edits [`src/data/elementor.js`](src/data/elementor.js).

KitCheck is an independent project. It is not made by or affiliated with Elementor Ltd. Elementor is a trademark of Elementor Ltd.

## Contributing

Bug reports, false positives and new rule ideas are all welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

KitCheck is built by Shahporan Razu with [Raddito Agency](https://raddito.agency) as a contributor.

## License

[MIT](LICENSE)
