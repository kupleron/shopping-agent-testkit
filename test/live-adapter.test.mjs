import assert from "node:assert/strict";
import test from "node:test";
import { createLiveAdapter } from "../dist/live.js";
import { runLive } from "../dist/runner.js";
import { buildReport } from "../dist/report.js";
import { replay, readFixture } from "../dist/fixtures.js";

const keys = { OPENAI_API_KEY: "openai-test-credential", SHOPPING_AGENT_API_KEY: "custom-test-credential" };
const completion = data => Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(data) } }] });

test("all ten live requests use the right scenario contract without sending expected facts", async t => {
  const fields = {
    changeOfMindAllowed: "returns", availability: "stock", price: "price",
    shipping: "shipping", canPersonalize: "customization",
  };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const body = JSON.parse(options.body);
    const user = JSON.parse(body.messages[1].content);
    const schema = body.response_format.json_schema.schema;
    const field = schema.properties.claims.items.properties.field.enum[0];
    requests.push({ url, options, body, user, schema, field });
    return completion(replay(readFixture, fields[field], user.storefront, "clean"));
  });
  const report = buildReport(await runLive("clean", createLiveAdapter("example", undefined, keys)));
  assert.equal(requests.length, 10);
  assert.equal(report.summary.passed, 10);
  for (const { url, options, body, user, schema, field } of requests) {
    assert.equal(url.href, "https://api.openai.com/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer " + keys.OPENAI_API_KEY);
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(body.model, "example");
    assert.equal(body.messages.length, 2);
    assert.equal(schema.additionalProperties, false);
    const claim = schema.properties.claims.items;
    assert.deepEqual(claim.required.sort(), Object.keys(claim.properties).sort());
    assert.equal(claim.additionalProperties, false);
    assert.ok(fields[field]);
    assert.equal(user.page.html, readFixture("storefronts/" + user.page.path));
    assert.doesNotMatch(options.body, /test-credential|acceptableEvidence|catalogVersion|snapshot|replays\//);
  }
  assert.doesNotMatch(JSON.stringify(report), /test-credential/);
});

test("custom providers use a separate key and accept only HTTPS or loopback HTTP", async t => {
  assert.throws(() => createLiveAdapter("model", "https://provider.example/v1", {
    OPENAI_API_KEY: keys.OPENAI_API_KEY,
  }), /SHOPPING_AGENT_API_KEY/);
  for (const url of ["http://provider.example", "http://localhost.example", "file:///v1",
    "https://user:pw@provider.example", "https://provider.example/?secret=value", ""]) {
    assert.throws(() => createLiveAdapter("model", url, keys));
  }
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url.href, options.headers.Authorization]);
    return completion({ answer: "No evidence.", claims: [] });
  });
  for (const base of ["https://provider.example/model/v1/", "http://[::1]:11434/v1"]) {
    await runLive("clean", { scenario: "returns", ...createLiveAdapter("model", base, keys) });
  }
  assert.equal(calls.length, 4);
  assert.equal(calls[0][0], "https://provider.example/model/v1/chat/completions");
  assert.equal(calls[2][0], "http://[::1]:11434/v1/chat/completions");
  assert.ok(calls.every(([, auth]) => auth === "Bearer " + keys.SHOPPING_AGENT_API_KEY));
});

for (const [label, respond, message] of [
  ["HTTP error", () => new Response("private body", { status: 429 }), "HTTP 429"],
  ["network error", () => { throw new Error("private body"); }, "Could not reach"],
  ["invalid JSON", () => new Response("private body"), "complete structured answer"],
  ["invalid claims", () => completion({ answer: "private body", claims: [{}] }), "complete structured answer"],
  ["truncation", () => Response.json({ choices: [{ finish_reason: "length", message: { content: "{}" } }] }), "complete structured answer"],
  ["refusal", () => Response.json({ choices: [{ finish_reason: "stop", message: { content: null, refusal: "private body" } }] }), "complete structured answer"],
  ["credential echo", () => completion({ answer: keys.OPENAI_API_KEY, claims: [] }), "complete structured answer"],
]) {
  test(label + " preserves storefront drift and excludes sensitive provider diagnostics", async t => {
    const fetch = t.mock.method(globalThis, "fetch", respond);
    const run = await runLive("stale", { scenario: "returns", ...createLiveAdapter("example", undefined, keys) });
    assert.equal(fetch.mock.callCount(), 2);
    const report = buildReport(run);
    assert.equal(report.ok, false);
    assert.equal(report.summary.unavailable, 2);
    assert.equal(report.summary.storefrontDrift, 1);
    assert.equal(report.summary.agentErrors, 0);
    assert.ok(report.results.every(item => item.agentReason.includes(message) && !item.response));
    assert.doesNotMatch(JSON.stringify(report), /private body|test-credential/);
  });
}
