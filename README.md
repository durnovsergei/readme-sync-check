# README Sync Check

Flag a translated section for review when its source changes in a pull request. Matching uses explicit HTML comments, so translated headings can differ. Runs locally or as a GitHub Action. No npm dependencies or API keys.

[Русский](README.ru.md)

<!-- sync:setup -->
## Mark the sections you maintain

Put `<!-- sync:install -->` on its own line immediately before the installation heading in each language. Use the same ID across languages. A section extends to the next marker or end of file. Text before the first marker is ignored. Markers in fenced examples are ignored.

Create `readme-sync.json` in the repository root:

```json
{"documents":[{"source":"README.md","translations":["README.ru.md"]}]}
```

<!-- sync:workflow -->
## Run on pull requests

Save as `.github/workflows/translations.yml`:

```yaml
name: Review translations
on: pull_request
permissions:
  contents: read
jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - uses: durnovsergei/readme-sync-check@v0.1.0
        with:
          base: ${{ github.event.pull_request.base.sha }}
          head: HEAD
```

The default pull request checkout is the merge commit. Comparing it with the base commit isolates the proposed changes. Warnings include the file and line to review. Set `strict: 'true'` to fail the check on findings.

<!-- sync:cli -->
## Run locally

Requires Git and Node.js 22+. In the target repository root, with the configuration file present:

```sh
node /path/to/check.mjs --base origin/main --head HEAD --strict
```

Both revisions must be fetched. Local comparisons read committed documents and the working copy of the config. To run this tool's integration test, clone this repository and run `node --test test.mjs`.

<!-- sync:limits -->
## What a warning means

A changed or new source section with an unchanged or missing translation needs review. Removing a source section also flags its surviving translation. Editing another translated section does not clear a warning. A change to the matching section counts as a review signal; a human still checks translation accuracy. A source change that needs no translation change can be reviewed and accepted in advisory mode. Exit codes: 0 success, 1 review required in strict mode, 2 input or execution error.

