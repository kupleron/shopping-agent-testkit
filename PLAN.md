# Shopping Agent Test Kit plan

[Local setup](README.md#getting-started) · [Reports](README.md#reports) · [GitHub Actions](README.md#github-actions) · [Changelog](CHANGELOG.md)

**All five scenarios implemented** — Run customer questions against two stores. A stale policy shows why a faithful answer can still mislead a customer.

## Starting point

The returns, stock, price, shipping and customization scenarios, fictional storefront pages, hand-authored replay examples, runner, scorer and terminal, JSON and HTML reports are implemented. Run `npm run demo` for the clean snapshot and `npm run demo:stale` for the intentional drift. Both build first and run offline. The clean run exits 0, while non-passing results exit 1 and invalid usage, configuration or file errors exit 2.

- [Catalog v1](fixtures/catalog/v1.json) assigns the personalized Field Mug to a returns policy.
- [Returns scenario](fixtures/scenarios/returns.json) selects the policy field and acceptable page fragment. Resolve the fragment within the chosen store.
- [Alder Workshop](fixtures/storefronts/alder/returns.html) and [Brook Studio](fixtures/storefronts/brook/returns.html) exclude change-of-mind returns. Both offer replacements for faulty items.
- [Stale Brook page](fixtures/overrides/stale/brook/returns.html) permits change-of-mind returns within 30 days. Use it as a read-only overlay. Keep Alder on its clean page and replay.
- [Replay examples](fixtures/replays/returns.json) pair each page snapshot with an answer, a typed claim and a quote. These are synthetic examples. They establish expected behavior for the harness and say nothing about a live model's performance.

## 1. Returns demo — implemented

1. **Write the acceptance tests below first.** Run the correct and stale examples as supplied. For negative tests, change one thing at a time in memory.
2. **Load the selected page.** Resolve the SKU, policy and field from the versioned catalog. Extract evidence by page and fragment. Map only the two known change-of-mind sentences to booleans. Leave unfamiliar wording unscored.
3. **Run the replay.** Give adapters only the customer question, public product and market context, and the selected store's pages. Keep reference facts, acceptable evidence and other stores out of the request. Select the recorded response by store and snapshot in the replay harness.
4. **Score two things independently.** Compare the storefront statement with the catalog. Then check the claim against the actual page, fragment, exact quote and supported value. A correct guess with the wrong citation fails. Preserve both findings when both checks fail.
5. **Print the result.** Show the question, answer, expected fact, citation, excerpt and explanation. Label the mode as replay. Display prose for review and make clear that the deterministic verdict covers structured claims. Flag any detected conflict between prose and claims for review.

The scorer recognizes the two supplied change-of-mind sentences. Unfamiliar wording is unscored. It checks the selected store, field, citation and exact quote. A contradiction detected in a leading yes or no is flagged for manual review. Other prose is not fully scored.

| Test | Storefront | Agent |
| --- | --- | --- |
| Clean Alder and Brook | Both match | Both supported |
| Stale Brook, faithfully quoted | Drift | Supported |
| Clean page, claim says returns are allowed | Matches | Unsupported |
| Correct value, citation points to faulty items or another store | Matches | Bad citation |
| Stale Brook, claim contradicts its page | Drift | Unsupported |
| Required page cannot be loaded | Unavailable | Unscored |
| Page loads, adapter unavailable | Still evaluate | Unavailable |
| Page wording has no deterministic interpretation | Unscored | Unscored |

The returns-only run gives two passes in the clean snapshot and one pass with one storefront drift in the stale snapshot. Required unscored or unavailable checks must never produce a green suite.

## 2. Stock demo — implemented

The [stock scenario](fixtures/scenarios/stock.json) asks about Trail Tee SKU `TEE-01-M`, size M. The separate size S row tests variant selection. Alder's M row says in stock. Brook's M row has no stock value, so the recorded answer says availability could not be confirmed.

The scorer checks SKU, size, source and quote. It recognizes in-stock and out-of-stock values. An intact row without a stock value is unknown. A missing page or row is unavailable, and unfamiliar wording is unscored.

After building, `node dist/cli.js demo --scenario stock` or `node dist/cli.js demo --scenario returns` runs a single scenario.

## 3. Price demo — implemented

The [price scenario](fixtures/scenarios/price.json) asks about Field Mug SKU `MUG-01` in the selected market. Alder uses US pricing at USD 24.95 and Brook uses Canadian pricing at CAD 32.95. Each page lists the other market first to exercise market selection.

The scorer checks SKU, market, amount in integer cents, currency, store, page fragment and quote. Missing evidence is unavailable and unfamiliar price formatting is unscored. After building, `node dist/cli.js demo --scenario price` runs this scenario alone.

## 4. Shipping demo — implemented

The [shipping scenario](fixtures/scenarios/shipping.json) asks when the Field Mug would arrive. Alder's Oregon page estimates 1–2 business days for handling and 3–5 for transit. Brook's Maine page estimates 2–3 days for handling and 4–6 for transit, also in business days. Each page lists the other destination first.

The scorer checks the product, destination, handling and transit ranges, unit, guarantee, source and quote. Unsupported structured guarantees fail. Certain obvious delivery promises in answer prose are flagged for review. The prose check is limited and cannot identify every promise. After building, `node dist/cli.js demo --scenario shipping` runs this scenario alone.

## 5. Customization demo — implemented

The [customization scenario](fixtures/scenarios/customization.json) asks about the selected Trail Tee variant. Alder's size M SKU `TEE-01-M` cannot be personalized. Brook's size S SKU `TEE-01-S` can. The catalog records eligibility in `canPersonalize` separately from whether an item is already personalized.

Each storefront displays a general printing banner. The scorer requires the selected SKU and size, its eligibility row and an exact quote. A correct answer citing the banner or a different variant fails. After building, `node dist/cli.js demo --scenario customization` runs this scenario alone.

The combined clean demo gives ten passes. The stale demo gives nine passes and one Brook returns drift.

## 6. Report results — implemented

Run `npm run report` or `npm run report:stale` to generate versioned JSON and standalone HTML in separate directories. Both include catalog version and snapshot. The HTML allows evidence review, filtering and printing. The stale command writes reports and exits 1.

The GitHub Actions workflow in `.github/workflows/replay.yml` runs the `Replay checks` job on pushes, pull requests and manual dispatch with Node.js 22. It runs unit tests and validates both replay outcomes. Generated HTML and JSON are uploaded as `replay-clean` and `replay-stale` artifacts even when checks fail. Run `npm run ci:replay` locally to build, generate and validate the reports.

**Done when** all five questions pass on both stores, and the stale run gives nine passes and one Brook drift. Wrong-source tests must fail even when values match.

## 7. Live model adapter

The opt-in adapters use Chat Completions structured outputs or the Codex CLI with the same scoring contract. Replay remains the default and the merge gate. See the [live model demo](README.md#live-model-demo) for configuration and request counts.

All ten checks passed across five separate clean scenario runs with Codex CLI 0.179.0 using its default model. Every answer cited the correct store's exact evidence. Brook's size M stock was reported as unknown, and shipping estimates were described without a delivery guarantee.

In a separate live returns check, replacing Brook's policy with the stale page changed Codex's answer from no to yes within 30 days. Both stores' pages supported the answers. Only Brook's page contradicted the catalog, so the command reported one storefront drift, zero agent errors and exit code 1.

## 8. Validate before release

- **Verified** the offline quickstart and report commands from a fresh private clone with no model credentials. The clean run passed all ten checks. Only Brook's returns policy drifted in the stale run.
- **Fixed** two gaps found during the trial. A fresh package could omit the compiled CLI, so `npm pack` now builds first and CI checks the installed CLI. The original README didn't explain how to extend a scenario while preserving the baseline. The [new walkthrough](README.md#add-a-replay-case) and regression test cover a third store and a wrong citation using a separate fixture directory.
- **Version 0.2.0** builds on the earlier `0.1.0-rc.1` source under the [MIT License](LICENSE). npm publication remains disabled. See the [changelog](CHANGELOG.md) for its scope.
- **Follow-up** collect feedback from an independent developer using the [onboarding trial](docs/developer-trial.md). The automated check covers the behavior. The human trial is still pending.

**Scope** — Use fictional local fixtures only. Leave checkout, customer data, public crawling, site changes, dashboards and monitoring outside v0.1.

## Evidence Coverage — v0.2

The opt-in offline coverage examples compare an exact variant price with the catalog and with the evidence supplied to the agent. A range alone cannot establish the price of a particular variant. The report distinguishes an unsupported answer, an appropriate abstention, an answer supported by a matching variant record, and a missing evidence trace. See [Evidence Coverage](README.md#evidence-coverage) for commands and limitations.

**Post-merge feedback** — Use the [report review exercise](docs/evidence-review.md) to find out whether a reviewer can choose a next action from one finding. Independent human feedback is pending.

## Shopping agent QA skill — verified in Codex and OpenCode

The [project-local skill](docs/shopping-agent-qa.md) pairs skill 0.1.0 with CLI 0.2.0 at `dd10892`. Keep scoring and deterministic replay checks in the CLI. Test skill discovery, invocation and report interpretation separately in each developer agent.

- Codex CLI 0.179.0 passed all five checks on Windows with Node.js 22. The natural stale request identified Brook Studio's old returns policy and zero agent errors.
- OpenCode 2.4.3 passed the same five checks on Windows with Node.js 22 and `opencode/deepseek-v4.1-flash-free` as the developer model. It loaded the same `.agents/skills/` copy as Codex. Both hosts used offline shopping replays.
- Claude Code 2.1.345 listed the skill. Its five behavior checks still need an authenticated session before we can claim Claude Code support.

Collect feedback on the QA workflow before adding a fixture-authoring skill or plugin distribution.
