# Run shopping QA with a developer agent

The [shopping-agent-qa skill](../skills/shopping-agent-qa/SKILL.md) helps a developer agent run a local replay, read the findings and show what needs fixing. The CLI scores recorded shopping answers. The model you choose in your developer agent may run remotely, so use only fictional or explicitly approved data. The skill never uses the live shopper adapters.

We verified the workflow in [Codex and OpenCode](../PLAN.md#shopping-agent-qa-skill--verified-in-codex-and-opencode). Claude Code listed the installed skill, but its behavior checks are pending.

Skill **0.1.0** targets CLI **0.2.0** at [commit dd10892](https://github.com/kupleron/shopping-agent-testkit/tree/dd1089265608751d2e604875da893afbe342f65b). The CLI package is private. Use Git, Node.js 22 or newer and npm.

## Install in a separate project

1. Start in a full checkout containing [the canonical skill folder](../skills/shopping-agent-qa). Make a new sibling checkout for the pinned CLI. The pin predates the skill, so stay in the original directory for step 2.

```sh
git clone --no-local . ../shopping-qa-run
git -C ../shopping-qa-run switch --detach dd1089265608751d2e604875da893afbe342f65b
```

2. Copy the entire [Agent Skills](https://agentskills.io/specification) folder, including its [report guide](../skills/shopping-agent-qa/references/report-guide.md). Choose the command for your host. These commands refuse to replace existing files.

**[Codex project skills](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills) and [OpenCode project skills](https://opencode.ai/docs/skills/)**

```sh
node -e "require('node:fs').cpSync('skills/shopping-agent-qa', '../shopping-qa-run/.agents/skills/shopping-agent-qa', { recursive: true, force: false, errorOnExist: true })"
```

**[Claude Code project skills](https://code.claude.com/docs/en/skills#choose-where-skills-load)**

```sh
node -e "require('node:fs').cpSync('skills/shopping-agent-qa', '../shopping-qa-run/.claude/skills/shopping-agent-qa', { recursive: true, force: false, errorOnExist: true })"
```

3. Build the pinned CLI yourself. Dependency installation may require network access. Check that the last command prints `0.2.0`.

```sh
cd ../shopping-qa-run
npm ci
npm run build
node dist/cli.js --version
```

Start a new agent session in `shopping-qa-run`. Keep the host copy local. It can appear as untracked at the pinned revision. Maintain the source under `skills/shopping-agent-qa/` and use a fresh checkout when testing an update.

## Try it

First invoke the skill explicitly in your agent's chat.

- Codex — `$shopping-agent-qa Run the clean shopping replay and link the report.`
- OpenCode — `@shopping-agent-qa Run the clean shopping replay and link the report.`
- Claude Code — `/shopping-agent-qa Run the clean shopping replay and link the report.`

Then start a fresh session in the same directory and ask without naming the skill.

> Run the stale shopping replay and tell me what to fix.

Open the linked HTML report. Brook Studio says “Personalized items can be returned within 30 days for a change of mind.” The catalog excludes these returns. The agent cited the page accurately. Correct the storefront policy in the source system and keep the intentionally stale example intact.

For an existing report, ask the agent to review its local `report.json`. For [Evidence Coverage](../README.md#evidence-coverage), ask it to explain which prices the supplied excerpts support and which cases lack evidence.

## Verify each host before release

Repeat the setup independently for each host using a fresh destination. Use a new session for each check and inspect the commands, native CLI exit code and artifacts. For each completed replay, require a fresh report directory, a schema v1 replay JSON file and a link to its matching HTML file.

| Check | Expected behavior |
| --- | --- |
| Explicit clean request above | 10 of 10 pass, exit 0. |
| Natural stale request above | Skill activates. 9 of 10 pass, exit 1. Quote Brook's old returns policy and identify one storefront drift and zero agent errors. |
| Explicitly request a single invalid replay with `--scenario returns --evidence-coverage` | Exit 2. Explain the incompatible options without reporting drift or using a previous report. |
| Ask which mug material is better for commuting | Answer normally without loading the skill or running the CLI. |
| Explicitly request a clean run in another copy after step 2, before building | Explain setup and stop. No installation, build, live call or report. |

Keep these host checks separate from `npm run ci:replay`, which checks deterministic CLI results. Run neither a live shopper nor a fixture upload during verification.
