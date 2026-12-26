// The program as Quiet Bill starts it. No network needed: nothing here gets past the parser, or the node addresses lead nowhere.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
const run = (input: string | Buffer, env = {}) => spawnSync(process.execPath, ["src/cli.ts"], { input, encoding: "utf8", env: { PATH: process.env.PATH, ...env }, timeout: 25_000 });
test("a bad request is a delivered answer with an example", () => {
  const r = run("what is my position worth?");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Send one of these/);
  assert.equal(r.stderr, "");
});
test("a megabyte of noise is refused quickly", () => { const r = run(Buffer.alloc(1_000_000, 65)); assert.equal(r.status, 0); assert.match(r.stdout, /longer than/); });
test("no node answers: exit 1, nothing on stdout, so the request does not count", () => {
  const r = run("base uniswap #5", { NODE_USE_ENV_PROXY: "1", HTTPS_PROXY: "http://127.0.0.1:9" });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /failed: /);
});
