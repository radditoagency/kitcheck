# Contributing to KitCheck

Thanks for helping. The most useful contributions are:

1. **False positives.** KitCheck flagged something that is fine. Open an issue with the smallest JSON that shows it.
2. **Missed problems.** A template imported badly and KitCheck said nothing. Describe what went wrong and attach the JSON if you can share it.
3. **Widget data.** A core or Pro widget is missing from [`src/data/elementor.js`](src/data/elementor.js), or a well-known addon prefix is not listed.
4. **New rules.** Open an issue first so we can agree on the behaviour and the severity.

Please remove client names, private URLs and personal data from any JSON you share.

## Setup

```bash
git clone https://github.com/radditoagency/kitcheck.git
cd kitcheck
npm test
node bin/kitcheck.js examples/
```

There are no dependencies to install. Node.js 18.17 or newer is enough.

## Adding a rule

1. Add the rule to the `rules` array in [`src/rules.js`](src/rules.js). Give it an id like `area/what-it-checks`, a default severity, a one-line description, and a `document`, `element` or `project` hook.
2. Write messages that say what is wrong **and** what happens because of it, so a reader knows whether to care.
3. Add tests in [`test/rules.test.js`](test/rules.test.js): one that fires and one that stays quiet on valid input.
4. Document the rule in [`docs/rules.md`](docs/rules.md) and add a row to the table in the README.
5. Run `npm test`.

Keep KitCheck free of runtime dependencies. If you think one is needed, say why in the issue first.

## Pull requests

- One change per pull request.
- Add a line to `CHANGELOG.md` under an "Unreleased" heading.
- CI runs the tests on Linux, macOS and Windows with Node 18, 20 and 22.

By contributing you agree that your work is released under the MIT License.
