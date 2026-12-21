export const styles = String.raw`
:root{color-scheme:light;--ink:#152c25;--muted:#61736b;--line:#dce5df;--paper:#f7f8f4;--pine:#173a2e;--mint:#a7e9c4;--green:#206b47;--amber:#96600a;--red:#a73232}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 "Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{width:min(1100px,calc(100% - 48px));margin-inline:auto}
.flex{display:flex;align-items:center;justify-content:space-between;gap:20px}
.mast{background:#fff;border-bottom:1px solid var(--line)}
.mast .wrap{min-height:68px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:-.025em}
svg{width:18px;height:18px;flex:none;stroke:currentColor}
.logo{width:28px;height:28px;color:var(--green)}
button,select{font:inherit;color:inherit}
button,select{border:1px solid #cedbd3;border-radius:4px;background:#fff;min-height:38px}
button{cursor:pointer}
button:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid #67b98d;outline-offset:3px}
.secondary{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:8px 13px;font-weight:600;font-size:13px}
.secondary:hover,select:hover{border-color:#80a58d;background:#f7faf7}
.secondary svg{width:15px;height:15px}
.intro{padding:36px 0 24px;align-items:end}
h1,h2,h3,h4,p,blockquote{margin:0}
h1{font-size:clamp(28px,4vw,38px);line-height:1.1;letter-spacing:-.04em;font-weight:700}
.meta{display:flex;flex-wrap:wrap;gap:8px;color:var(--muted);font-size:12px;font-weight:600}
.meta span{border:1px solid var(--line);padding:5px 9px;border-radius:3px;background:#fff;overflow-wrap:anywhere}
.overview{background:var(--pine);color:#fff;padding:27px 30px;display:grid;grid-template-columns:minmax(240px,2fr) repeat(3,minmax(100px,1fr));gap:26px;align-items:center;border-radius:4px}
.lead{min-width:0}
.score{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
.score strong{font-size:38px;line-height:1;letter-spacing:-.045em}
.score span{font-size:20px;color:#b9d2c3}
.score small{font-size:12px;color:#c4d9cc;margin-left:4px}
.segments{display:flex;gap:4px;margin-top:17px}
.segments i{height:6px;flex:1;min-width:4px;background:#718d7c;border-radius:1px}
.segments i.pass{background:#9ee7bc}
.segments i.drift{background:#f0bd68}
.segments i.fail{background:#f58f83}
.metric{border-left:1px solid #567766;padding-left:23px;display:flex;flex-direction:column;gap:4px}
.metric span{font-size:12px;color:#c1d8ca}
.metric strong{font-size:27px;line-height:1.2;font-weight:600}
.metric.warn strong{color:#f1c477}
.toolbar{padding:34px 0 15px}
h2{font-size:19px;letter-spacing:-.025em}
.controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
select{padding:7px 28px 7px 10px;font-size:13px}
.checks{background:#fff;border:1px solid var(--line);border-radius:4px;overflow:hidden}
.grid{display:grid;grid-template-columns:minmax(120px,1.2fr) minmax(120px,1.1fr) minmax(110px,1fr) minmax(110px,1fr) 18px;gap:16px;align-items:center}
.head{padding:11px 20px;background:#f4f7f4;color:#56675d;font-size:11px;font-weight:700;letter-spacing:.045em;text-transform:uppercase}
.check{border-top:1px solid var(--line)}
.check>summary{list-style:none;cursor:pointer;padding:15px 20px}
.check>summary::-webkit-details-marker{display:none}
.check>summary:hover{background:#f8faf8}
.check.issue>summary{background:#fffbf2}
.check[open]>summary{background:#f5f9f6}
.check.issue[open]>summary{background:#fff8e9}
.topic{display:flex;align-items:center;gap:9px;font-weight:650}
.topic svg{color:#56846a}
.shop{color:#40564a;font-size:14px;overflow-wrap:anywhere}
.badge{display:inline-flex;align-items:center;gap:5px;border-radius:3px;padding:3px 7px;font-size:12px;font-weight:650;white-space:normal}
.badge svg{width:13px;height:13px}
.badge.pass{color:#17613a;background:#e5f5ea}
.badge.drift{color:#80520a;background:#fff0d3}
.badge.fail{color:#a12727;background:#fce8e7}
.badge.neutral{color:#52645b;background:#edf1ee}
.chevron{color:#718078;transition:transform .15s}
.check[open] .chevron{transform:rotate(180deg)}
.evidence{padding:24px 24px 27px;border-top:1px solid var(--line);background:#fbfcfa;overflow-wrap:anywhere}
.evidence h3{font-size:17px;letter-spacing:-.02em;margin-bottom:18px}
.evidence h4{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#586b60;margin-bottom:7px}
.comparison{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.comparison section,.source{min-width:0}
.comparison p{font-size:14px;line-height:1.6}
.source{border-top:1px solid var(--line);margin-top:20px;padding-top:18px}
.source blockquote{border-left:3px solid #8dbba0;padding:3px 0 3px 12px;color:#294d39;font-size:14px}
code,pre{font-family:Consolas,"Courier New",monospace;font-size:12px}
.source code{display:block;color:#62786a;margin-top:8px;overflow-wrap:anywhere}
.reason{display:grid;grid-template-columns:1fr 1fr;gap:12px 24px;margin-top:18px;color:#506359;font-size:13px}
.reason strong{color:var(--ink)}
.review{color:#80520a;background:#fff2d8;padding:10px 12px;margin-top:14px;font-size:13px}
.raw{margin-top:18px;color:#51685a;font-size:13px}
.raw summary{cursor:pointer;font-weight:600}
.raw pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#eef3ef;padding:12px;border-radius:3px}
#empty{text-align:center;color:var(--muted);padding:28px}
footer{padding:24px 0 42px;color:var(--muted);font-size:12px;align-items:start!important}
footer span{white-space:nowrap}
@media(max-width:760px){.wrap{width:calc(100% - 32px)}.intro{align-items:start;flex-direction:column;gap:14px;padding-top:27px}.overview{grid-template-columns:repeat(3,1fr);padding:23px;gap:22px 14px}.lead{grid-column:1/-1}.metric{padding-left:12px}.toolbar{align-items:start;flex-direction:column;gap:12px}.controls{width:100%}.head{display:none}.check>summary.grid{grid-template-columns:minmax(0,1fr) auto;gap:8px 12px}.topic{grid-column:1}.shop{grid-column:1;grid-row:2}.store-state{grid-column:1;grid-row:3}.agent-state{grid-column:1;grid-row:4}.chevron{grid-column:2;grid-row:1}.store-state:before,.agent-state:before{font-size:11px;color:#718078;margin-right:8px}.store-state:before{content:"Store evidence"}.agent-state:before{content:"Agent claim"}.evidence{padding:20px}.comparison,.reason{grid-template-columns:1fr;gap:16px}footer{flex-direction:column;gap:8px}}
@media(max-width:760px){
  .toolbar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center;gap:10px;padding-top:22px}
  .controls{display:contents}
  .controls select{width:100%;min-width:0;padding-right:4px}
  #expand{grid-area:1/2;justify-self:end}
  .store-state:before,.agent-state:before{color:#53665b}
  .check>summary{padding:13px 16px}
  .metric span{min-height:3em}
}
@media(max-width:380px){.overview{padding:20px 16px}.metric{padding-left:8px}.metric span{font-size:11px}.brand{font-size:13px}.mast .secondary{padding-inline:8px}}
@media print{body{background:#fff;color:#000;font-size:11pt}.wrap{width:100%;max-width:none}.mast,.controls,.secondary{display:none!important}.intro{padding:0 0 12px}.overview{color:#000;background:#fff;border:1px solid #999;break-inside:avoid}.score span,.score small,.metric span{color:#333}.metric{border-color:#aaa}.metric.warn strong{color:#000}.segments i{border:1px solid #777}.toolbar{padding:20px 0 10px}.checks{border-color:#999}.head{display:none}.check{break-inside:avoid}.check>summary{padding:10px}.evidence{background:#fff;padding:12px}.badge{color:#000!important;background:#fff!important;border:1px solid #aaa}.raw{display:none}footer{padding-bottom:0}}
`;

export const coverageStyles = String.raw`
.coverage{margin-bottom:32px;overflow-wrap:anywhere}
.coverage-heading{display:flex;justify-content:space-between;gap:16px;align-items:center;background:var(--pine);color:#fff;padding:20px 24px;border-radius:4px 4px 0 0}
.coverage-heading p{color:#ddede4;margin-top:4px}
.coverage-count{display:flex;flex-wrap:wrap;gap:8px}
.coverage-reference{background:#e8efe9;font-size:13px;color:#32503f;padding:10px 24px;margin-bottom:12px;border-radius:0 0 4px 4px}
.coverage-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.coverage-card{background:#fff;border:1px solid var(--line);border-radius:4px;padding:20px;min-width:0;break-inside:avoid}
.coverage-card-heading{display:flex;justify-content:space-between;align-items:start;gap:12px}
.coverage-card-heading h3{font-size:16px}
.coverage-card-heading .badge{text-transform:capitalize}
.coverage-answer{margin-top:8px}
.coverage-findings{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}
.coverage-findings div{border-left:3px solid var(--line);padding-left:10px}
.coverage-findings dt{color:var(--muted);font-size:12px}
.coverage-findings dd{margin:3px 0 0;font-weight:650;font-size:13px}
.coverage-reason{background:#f4f7f4;padding:12px;font-size:13px}
.coverage-trace{margin-top:14px;color:var(--muted);font-size:12px}
.coverage-trace .source{margin-top:10px;padding-top:12px}
.coverage-trace .source h4{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#586b60;margin-bottom:7px}
@media(max-width:760px){
  .coverage-heading{flex-direction:column;align-items:start;padding:16px}
  .coverage-reference{padding:10px 16px}
  .coverage-list{grid-template-columns:1fr}
  .coverage-card{padding:16px}
}
@media print{
  .coverage-list{grid-template-columns:1fr}
  .coverage-heading,.coverage-card,.coverage-reason{background:#fff;border:1px solid #aaa;color:#000}
  .coverage-heading p,.coverage-count,.coverage-trace{color:#000}
}
`;
