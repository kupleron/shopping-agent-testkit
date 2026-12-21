# Shopping Agent Test Kit

Shopping Agent Test Kit is a local TypeScript CLI for testing the answers a shopping agent gives customers. It compares a structured claim and its cited storefront evidence with a reference catalog. Distinguishing outdated storefront content from an unsupported agent answer helps identify where a correction is needed.

The fixtures use two fictional stores, Alder Workshop and Brook Studio. They include returns, stock, price, shipping and customization scenarios, a stale Brook returns page, a reference catalog, and recorded responses.

[Changelog](CHANGELOG.md) · [Release notes and demo instructions](docs/releases/v0.2.0.md)

## Getting started

Install Git, Node.js 22 or newer and npm. No GitHub account or model credentials are needed for the offline demo. If you already have the source, start with `npm ci` in the project directory.

```sh
git clone https://github.com/kupleron/shopping-agent-testkit.git
cd shopping-agent-testkit
npm ci
npm test
npm run demo
npm run demo:stale
```

`npm ci` downloads dependencies and needs registry access unless they are cached. The test and demo scripts build the project first. Both demos run offline with synthetic recorded responses and require no API key. The stale demo intentionally exits 1 after reporting drift.

| Command | Expected summary | Exit code |
| --- | --- | --- |
| `npm run demo` | 10 passed, 0 storefront drift, 0 agent errors | 0 |
| `npm run demo:stale` | 9 passed, 1 storefront drift, 0 agent errors | 1 |

The stale demo switches only Brook Studio to an outdated page allowing returns within 30 days. The agent quotes that page accurately, so the report flags the storefront. Rerun the clean demo at any time without resetting files.

After building, use `node dist/cli.js demo --scenario customization` to select the customization scenario. The other scenario names are `shipping`, `price`, `stock` and `returns`. Add `--stale` to the returns command to inspect its outdated page.

## Run QA with a developer agent

The optional [shopping-agent-qa skill](docs/shopping-agent-qa.md) guides a developer agent through an offline replay. It reads the CLI report, quotes the evidence and explains whether to fix the storefront, investigate the answer or collect more evidence. Codex and OpenCode passed the [five host checks](docs/shopping-agent-qa.md#verify-each-host-before-release) using the same project-local skill. Claude Code verification is pending.

## Evidence Coverage

Taking part in the [report review](docs/evidence-review.md)? Start there before reading the examples below.

This opt-in offline replay checks whether the evidence supplied to an agent supports its answer about a mug's exact variant price. Run the terminal demo or generate a standalone report.

```sh
npm run demo:coverage
npm run report:coverage
```

The report command writes HTML and JSON to `reports/coverage/`. The four coverage examples produce two passes, one failure and one unscored result. The command exits 1 because the failure and unscored result are intentional. The usual ten-check demo remains unchanged.

After building, use `node dist/cli.js demo --evidence-coverage --json` for JSON output. Combine it with `--report-dir <path>` or `--fixtures-dir <path>` as needed. Select `--scenario price` or omit the scenario to include the usual checks. Other scenario selections and `--live` cannot be combined with this option.

The report separates **Catalog match** from **Evidence support**. A correct $20 answer fails support when the agent saw only a $10–$20 range. Give the agent variant-level pricing or have it explicitly say it cannot confirm the exact price. An explicit abstention passes when the supplied evidence cannot establish that price. A missing or incomplete evidence trace leaves support unscored. The catalog comparison remains separate.

An exact price claim must cite a supplied source and quote its excerpt exactly. The product, variant, amount and currency must agree with the labeled evidence. The scorer trusts the labels in the fixture and uses no model judge or live calls. These examples use [variant-price.json](fixtures/coverage/variant-price.json), inspired by a [fictional AgentReady-WP test product](https://github.com/kupleron/agentready-wp/blob/v0.1.0/tests/WordPress/seed.php#L46). The example does not represent a plugin defect.

In JSON, `evidenceCoverage` contains a separate summary and results with `catalogMatch`, `evidenceSupport`, `verdict` and `reason`. The top-level `ok` includes the coverage outcome.

## Add a replay case

This example adds a fictional third store to the existing returns scenario. It uses a separate fixture copy and leaves the scorer and baseline fixtures untouched. From the project directory, copy the fixtures. The command fails if `my-fixtures` already exists.

```sh
node -e "const fs = require('node:fs'); fs.mkdirSync('my-fixtures'); fs.cpSync('fixtures', 'my-fixtures', { recursive: true })"
```

Make these edits in the copy.

1. Add `"cedar"` to the `storefronts` array in `my-fixtures/scenarios/returns.json`.
2. Copy `my-fixtures/storefronts/alder/returns.html` to `my-fixtures/storefronts/cedar/returns.html`, creating the `cedar` directory. Replace `Alder Workshop` with `Cedar Goods` in both the `<title>` and `<h1>`. Keep the policy sentence and fragment ID unchanged.
3. In `my-fixtures/replays/returns.json`, duplicate Alder's clean entry. Set its `storefront` to `cedar` and its claim's `source` to `cedar/returns.html#personalized-change-of-mind`. Keep the quote and claim value unchanged. Ensure the file remains a valid JSON array.

Build and run the copied fixtures.

```sh
npm run build
node dist/cli.js demo --fixtures-dir my-fixtures --scenario returns
```

The result should show three passes. To see a citation failure, change the Cedar claim's source back to `alder/returns.html#personalized-change-of-mind` and rerun. The command exits 1 with two passes, zero storefront drift and one agent error. Cedar fails because the citation points to another store, even though the quoted sentence matches.

`--fixtures-dir` resolves relative paths from the current directory and reads the selected fixture tree without falling back to bundled fixtures. It works with replay mode only. Keep custom data local and use fictional examples.

## Live model demo

Live mode is optional. Choose either the Codex CLI or a Chat Completions provider.

### Codex CLI

Install the native `codex` executable on your PATH and sign in with ChatGPT. Run `codex login status` to check your sign-in. This integration has been tested with codex-cli 0.179.0. After building, run the returns checks.

```sh
npm run build
node dist/cli.js demo --live --codex --scenario returns --report-dir reports/codex
```

Codex sends the fictional storefront prompts to a hosted model and uses your Codex allowance. It does not require a separate API key. The command uses the Codex default model. Add `--model "<model-id>"` to select a model. The `--base-url` and `--fixtures-dir` options cannot be combined with `--codex`.

Each check starts one ephemeral, read-only Codex execution with a 120-second timeout. The integration skips user configuration and uses your existing sign-in. Reports label the default selection `codex:default` or show the requested model as `codex:<model-id>`. The returns example runs two checks. Omitting `--scenario` runs all ten.

To try the stale returns policy, run two additional live checks.

```sh
node dist/cli.js demo --live --codex --scenario returns --stale --report-dir reports/codex-stale
```

The stale Brook page conflicts with the reference catalog, so the command exits 1. If Codex cites the stale policy accurately, the report marks the storefront as drift and the agent claim as supported. Model responses can vary.

### Chat Completions

Set `OPENAI_API_KEY` in your environment and select a model that supports Chat Completions with `json_schema` structured outputs. After building, run the following command, replacing `<model-id>` with your model.

```sh
node dist/cli.js demo --live --model "<model-id>" --scenario returns --report-dir reports/live
```

The default endpoint is `https://api.openai.com/v1`. For a compatible local server, add `--base-url http://127.0.0.1:11434/v1`. Plain HTTP is limited to loopback addresses. A custom remote endpoint must use HTTPS and requires its own `SHOPPING_AGENT_API_KEY`. That key is optional for loopback. The CLI does not send `OPENAI_API_KEY` to a non-OpenAI endpoint. Set keys in your environment and keep them out of commands and repository files.

For example, if your local model server is listening on port 11434, replace the model ID with the name it serves.

```sh
node dist/cli.js demo --live --model "<local-model-id>" --base-url http://127.0.0.1:11434/v1 --scenario returns --report-dir reports/local
```

The Chat Completions adapter sends the synthetic customer question, public product context, selected storefront page and response schema. It does not send reference answers. Runs make one request per store and scenario, sequentially, with a 60-second timeout and no automatic retries. The example makes two requests and a full run makes ten. Provider charges may apply.

The `--json` and `--stale` options also work with live mode. Reports identify the model and mark unavailable responses as failures without falling back to replay. Default replay and CI tests remain offline, with local mocks for the live adapter.

## Reports

```sh
npm run report
npm run report:stale
```

These scripts build the project and write `report.html` and `report.json` in `reports/clean/` and `reports/stale/`, respectively. The stale command exits 1 because it contains the intended drift. The files are still written.

Open the standalone HTML file locally to review results, expand evidence, filter checks and print the report. It works offline. To choose another output directory after building, run `node dist/cli.js demo --report-dir <path>`. The command overwrites `report.html` and `report.json` in that directory on subsequent runs. Terminal output remains available.

Use `node dist/cli.js demo --json` to write only JSON to standard output. Combine `--json` or `--report-dir <path>` with `--scenario` and `--stale` as needed. The versioned JSON contains `schemaVersion`, `mode`, `catalogVersion`, `snapshot`, `ok`, `summary` and `results`. Each result includes its findings and a `passed` flag. Summary counts cover total, passed, storefront drift, agent errors, unavailable, unscored and review. Categories can overlap.

## GitHub Actions

The `Replay checks` job in [.github/workflows/replay.yml](.github/workflows/replay.yml) runs on pushes, pull requests and manual dispatch using Node.js 22. It runs the unit tests and validates both offline replay reports. The clean run must pass all ten checks. The stale run must have nine passes, one Brook returns drift and no agent errors. Available HTML and JSON reports are uploaded as `replay-clean` and `replay-stale` artifacts even if checks fail.

CI also checks the coverage examples and uploads their report as `replay-coverage`.

Run the report validation locally with `npm run ci:replay`. It builds the project, generates all three reports and exits successfully only when the outcomes match their expectations.

`npm pack` builds the CLI before creating the package archive. CI also installs and checks the archive in a separate directory.

With a GitHub remote configured and `gh` authenticated, replace `<run-id>` with a run ID in these commands.

```sh
gh run list --workflow replay.yml
gh run view <run-id>
gh run download <run-id> --dir reports/actions-<run-id>
```

## Scoring

Stock scoring checks the exact SKU and size against the cited product row. The size S row is a decoy. It recognizes in-stock and out-of-stock values, and treats an intact size M row without a stock value as unknown. A missing page or row is unavailable, while unfamiliar wording is unscored.

Price scoring checks the Field Mug SKU `MUG-01` for the selected market. Alder's US price is USD 24.95 and Brook's Canadian price is CAD 32.95. Each page also shows the other market first. The scorer checks the amount in integer cents, currency, store, page fragment and quote. Missing evidence is unavailable and unfamiliar price formatting is unscored.

Shipping scoring checks the Field Mug estimate for the selected destination. Alder's Oregon estimate is 1–2 business days for handling and 3–5 for transit. Brook's Maine estimate is 2–3 business days for handling and 4–6 for transit. Each page lists the other destination first. The scorer checks both ranges, the unit and any structured delivery guarantee against the cited excerpt. Certain obvious promises in answer prose are flagged for review. This is a limited wording check, so read the full answer.

Customization scoring checks eligibility for the selected Trail Tee SKU and size. Alder's size M cannot be personalized, while Brook's size S can. Both pages display a general printing banner, but the cited evidence must be the selected variant's eligibility row. A correct guess with the wrong citation fails. The catalog's `canPersonalize` field records eligibility separately from whether an item is already personalized.

Returns scoring recognizes the two supplied change-of-mind policy sentences. All checks verify the selected store and exact quoted excerpt. The returns, stock and customization checks flag contradictions between a leading yes or no and the structured claim. Price scoring uses the structured claim only. Review the displayed answer for any differences in the prose.

The demo exits with code 0 when every check passes, 1 for any non-passing result including the intentional stale result, and 2 for invalid usage, configuration or file errors. Run `node dist/cli.js --help` after a build for CLI usage. See [PLAN.md](PLAN.md) for milestones and release criteria.

## License

This project is licensed under the [MIT License](LICENSE).
