import { createHash } from "node:crypto";
import { expectedFact, type Report } from "./report.js";
import { styles, coverageStyles } from "./report-styles.js";

type Check = Report["results"][number];

function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

const paths = {
  logo: "M3 7h18l-1 14H4L3 7ZM8 7V6a4 4 0 0 1 8 0v1M8 14l3 3 5-6",
  print: "M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1",
  returns: "M4 10h11a6 6 0 0 1 0 12h-4M10 4l-6 6 6 6",
  stock: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  price: "M3 3h9l10 10-9 9L3 12zM8 7a1 1 0 1 0 0 2 1 1 0 1 0 0-2",
  shipping: "M2 17V5h12v12H9m-6 0H2m12-9h4l4 5v4h-1m-5 0h-2M4 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0m12 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
  customization: "M5 15 17 3l4 4-12 12-6 2 2-6ZM14 6l4 4",
  pass: "M4 12l5 5L20 6",
  drift: "M12 3 2 21h20L12 3Zm0 6v5m0 3v.5",
  fail: "M5 5l14 14M5 19 19 5",
  neutral: "M4 12h16",
  chevron: "m6 9 6 6 6-6",
};

function icon(name: keyof typeof paths) {
  return `<svg class="${name}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.9"><path d="${paths[name]}"/></svg>`;
}

const labels = {
  returns: "Returns", stock: "Stock", price: "Price", shipping: "Shipping", customization: "Customization",
};

const states = {
  match: ["pass", "Matches"], drift: ["drift", "Drift"], supported: ["pass", "Supported"],
  unsupported: ["fail", "Unsupported"], "bad-citation": ["fail", "Bad citation"],
  unavailable: ["neutral", "Unavailable"], unscored: ["neutral", "Unscored"],
  review: ["drift", "Review"],
} as const;

function badge(state: keyof typeof states) {
  const [tone, label] = states[state];
  return `<span class="badge ${tone}">${icon(tone)}${label}</span>`;
}

function flags(r: Check) {
  return [
    r.passed ? "passed" : "attention",
    r.storefrontStatus === "drift" && "drift",
    states[r.agentStatus][0] === "fail" && "error",
    (r.review || states[r.agentStatus][0] === "neutral") && "other",
  ].filter(Boolean).join(" ");
}

function source(label: string, path: string, excerpt?: string) {
  return `<section class="source"><h4>${label}</h4>
    <blockquote>${escape(excerpt ?? "No excerpt available")}</blockquote>
    <code>${escape(path)}</code></section>`;
}

function renderCheck(r: Check): string {
  const claims = r.response?.claims ?? [];
  const matches = claims.length === 1 && claims[0].source === r.source && claims[0].quote === r.excerpt;
  const evidence = source(matches ? "Cited evidence" : "Required evidence", r.source, r.excerpt);
  const citations = matches ? "" : claims.map(c => source("Agent citation", c.source, c.quote)).join("");
  const agent = r.review && r.agentStatus === "supported" ? "review" : r.agentStatus;
  return `<details class="check${r.passed ? "" : " issue"}" data-status="${flags(r)}" data-store="${escape(r.storefront)}"${r.passed ? "" : " open"}>
    <summary class="grid" aria-label="${labels[r.scenario]} · ${escape(r.name)} · Store evidence ${states[r.storefrontStatus][1]} · Agent claim ${states[agent][1]}">
      <span class="topic">${icon(r.scenario)}${labels[r.scenario]}</span>
      <span class="shop">${escape(r.name)}</span>
      <span class="store-state">${badge(r.storefrontStatus)}</span>
      <span class="agent-state">${badge(agent)}</span>${icon("chevron")}
    </summary>
    <div class="evidence">
      <h3>${escape(r.question)}</h3>
      <div class="comparison">
        <section><h4>Agent answer</h4><p>${escape(r.response?.answer ?? "No response available")}</p></section>
        <section><h4>Expected fact</h4><p>${escape(expectedFact(r))}</p></section>
      </div>
      ${evidence}${citations}
      <div class="reason">
        <p><strong>Storefront</strong> · ${escape(r.storeReason)}</p>
        <p><strong>Agent</strong> · ${escape(r.agentReason)}</p>
      </div>
      ${r.review ? `<p class="review">${escape(r.review)}</p>` : ""}
      ${r.response ? `<details class="raw"><summary>Structured claims</summary><pre>${escape(JSON.stringify(claims, null, 2))}</pre></details>` : ""}
    </div>
  </details>`;
}

// All report content is rendered above. The same static script runs for every snapshot.
const script = `(() => {
  const rows = Array.from(document.querySelectorAll('.check'));
  const get = id => document.getElementById(id);
  const expand = get('expand');
  const visible = () => rows.filter(row => !row.hidden);
  function update() {
    const list = visible();
    expand.disabled = !list.length;
    expand.textContent = list.length && list.every(row => row.open) ? 'Collapse all' : 'Expand all';
    get('count').textContent = list.length + ' of ' + rows.length + ' checks shown';
    get('empty').hidden = list.length !== 0;
  }
  function filter() {
    const status = get('status').value;
    const store = get('store').value;
    for (const row of rows) {
      row.hidden = Boolean((store && store !== row.dataset.store) ||
        (status && !row.dataset.status.split(' ').includes(status)));
    }
    update();
  }
  get('store').onchange = get('status').onchange = filter;
  expand.onclick = () => {
    const list = visible();
    const open = list.some(row => !row.open);
    for (const row of list) row.open = open;
    update();
  };
  for (const row of rows) row.addEventListener('toggle', update);
  let closed = [];
  window.addEventListener('beforeprint', () => {
    closed = visible().filter(row => !row.open);
    for (const row of closed) row.open = true;
  });
  window.addEventListener('afterprint', () => {
    for (const row of closed) row.open = false;
  });
  get('print').onclick = () => window.print();
  document.querySelector('.controls').hidden = get('print').hidden = false;
  filter();
})();`;

function metric(label: string, value: number) {
  return `<div class="metric${value ? " warn" : ""}"><span>${label}</span><strong>${value}</strong></div>`;
}

function renderCoverage(coverage: NonNullable<Report["evidenceCoverage"]>): string {
  const titles: Record<string, string> = {
    "range-only": "Range only", abstain: "Abstention", exact: "Exact variant price", "missing-trace": "Missing evidence trace",
  };
  const status: Record<string, string> = {
    match: "Matches", mismatch: "Does not match", "not-applicable": "Not applicable",
    insufficient: "Insufficient evidence", "appropriate-abstention": "Appropriate abstention", supported: "Supported",
    unscored: "Unscored", "bad-citation": "Bad citation", unsupported: "Unsupported", "unnecessary-abstention": "Unnecessary abstention",
  };
  const { reference, summary } = coverage;
  return `<section class="coverage" aria-labelledby="coverage-heading">
    <div class="coverage-heading"><div><h2 id="coverage-heading">Evidence coverage</h2>
      <p>${escape(coverage.question)}</p></div>
      <div class="coverage-count"><span class="badge pass">${summary.passed} passed</span>
        <span class="badge fail">${summary.failed} failed</span><span class="badge neutral">${summary.unscored} unscored</span></div></div>
    <p class="coverage-reference">Reference catalog · ${escape(reference.product)} · ${escape(reference.variant)} · ${escape(reference.currency)} ${(reference.amountMinor / 100).toFixed(2)}</p>
    <div class="coverage-list">${coverage.results.map(row => {
      const tone = row.verdict === "pass" ? "pass" : row.verdict === "fail" ? "fail" : "neutral";
      const traceLabel = row.trace ? (row.trace.complete ? "Complete evidence trace" : "Incomplete evidence trace") : "Evidence trace missing";
      const answer = row.answer;
      const cited = answer.kind === "price" && row.trace?.excerpts.find(item =>
        item.source === answer.source && item.text === answer.quote);
      const citation = answer.kind === "price" && !cited ? source("Agent citation", answer.source, answer.quote) : "";
      const supplied = row.trace?.excerpts.map(item =>
        source(item === cited ? "Supplied evidence · cited" : "Supplied evidence", item.source, item.text)).join("") ?? "";
      const title = Object.hasOwn(titles, row.id) ? titles[row.id] : row.id;
      return `<article class="coverage-card"><div class="coverage-card-heading"><h3>${escape(title)}</h3><span class="badge ${tone}">${escape(row.verdict)}</span></div>
        <p class="coverage-answer">${escape(row.answer.text)}</p>
        <dl class="coverage-findings"><div><dt>Catalog match</dt><dd>${escape(status[row.catalogMatch] ?? row.catalogMatch)}</dd></div>
        <div><dt>Evidence support</dt><dd>${escape(status[row.evidenceSupport] ?? row.evidenceSupport)}</dd></div></dl>
        <p class="coverage-reason">${escape(row.reason)}</p>
        <div class="coverage-trace"><strong>${traceLabel}</strong>${supplied}${citation}</div>
      </article>`;
    }).join("")}</div>
  </section>`;
}

export function renderHtml(report: Report): string {
  const { summary, results } = report;
  const live = report.mode === "live";
  const mode = live ? `<span>Live model · ${escape(report.model ?? "unspecified")}</span>` : "";
  const heading = live ? "Live model report" : "Replay report";
  const stores = new Map(results.map(r => [r.storefront, r.name]));
  const other = results.filter(r => flags(r).includes("other")).length;
  const segments = results.map(r => {
    const tone = r.passed ? "pass" : states[r.agentStatus][0] === "fail" ? "fail" : "drift";
    return `<i class="${tone}"></i>`;
  }).join("");
  const hash = createHash("sha256").update(script).digest("base64");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'">
<title>${report.evidenceCoverage ? "Evidence coverage · " + (report.ok ? "Passed" : "Needs attention") : `${summary.passed}/${summary.total} passed`} · ${live ? "Live model · " : ""}Shopping Agent Test Kit</title>
<style>${styles}${report.evidenceCoverage ? coverageStyles : ""}</style>
</head>
<body>
<header class="mast"><div class="wrap flex">
  <div class="brand">${icon("logo")}<span>Shopping Agent Test Kit</span></div>
  <button id="print" class="secondary" hidden>${icon("print")}Print report</button>
</div></header>
<main class="wrap">
  <div class="intro flex">
    <h1>${heading}</h1>
    <div class="meta">${mode}<span>Catalog v${report.catalogVersion}</span><span>${report.snapshot === "stale" ? "Stale" : "Clean"} snapshot</span></div>
  </div>
${report.evidenceCoverage ? `  ${renderCoverage(report.evidenceCoverage)}\n` : ""}  <section class="overview" aria-label="${report.evidenceCoverage ? "Baseline summary" : "Run summary"}">
    <div class="lead">
      <div class="score"><strong>${summary.passed}</strong><span>/ ${summary.total}</span><small>${report.evidenceCoverage ? "baseline checks passed" : "checks passed"}</small></div>
      <div class="segments" aria-hidden="true">${segments}</div>
    </div>
    ${metric("Storefront drift", summary.storefrontDrift)}
    ${metric("Agent errors", summary.agentErrors)}
    ${metric("Other findings", other)}
  </section>
  <div class="toolbar flex">
    <h2>${report.evidenceCoverage ? "Baseline checks" : "Checks"}</h2>
    <div class="controls" hidden>
      <select id="status" aria-label="Filter by result">
        <option value="">All results</option><option value="attention">Needs attention</option>
        <option value="passed">Passed</option><option value="drift">Storefront drift</option>
        <option value="error">Agent errors</option><option value="other">Other findings</option>
      </select>
      <select id="store" aria-label="Filter by storefront">
        <option value="">All storefronts</option>
        ${[...stores].map(([id, name]) => `<option value="${escape(id)}">${escape(name)}</option>`).join("")}
      </select>
      <button class="secondary" id="expand">Expand all</button>
    </div>
  </div>
  <section class="checks" aria-label="Individual checks">
    <div class="head grid" aria-hidden="true"><span>Scenario</span><span>Storefront</span><span>Store evidence</span><span>Agent claim</span><span></span></div>
    ${results.map(renderCheck).join("\n")}
    <p id="empty" hidden>No checks match these filters.</p>
  </section>
  <footer class="flex">
    <p>${live ? "Live model responses. Scores cover structured claims. Review the full answer for context." : "Offline replay of synthetic answers. Scores cover structured claims. Review the full answer for context."}</p>
    <span id="count" role="status"></span>
  </footer>
</main>
<script>${script}</script>
</body>
</html>\n`;
}
