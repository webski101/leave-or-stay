// JSON-RPC with several public nodes. Knows the difference between "the contract said no", "this node has no old state" and "this node is busy".
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import type { Abi, Hex } from "viem";
import { MULTICALL } from "./chains.ts";
import type { Chain } from "./chains.ts";

/** No node has the state of that block. */
export class NoArchive extends Error {}
/** No node answered. The request should not count. */
export class RpcDown extends Error {}
export interface Ask { method: string; params: unknown[]; /** Another node is asked when this says no. */ good?: (result: any) => boolean }
export type Got = { ok: any } | { revert: true };
export interface Read { to: Hex; abi: Abi | readonly unknown[]; fn: string; args?: readonly unknown[] }

const multicall = parseAbi(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) view returns ((bool success, bytes returnData)[])"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hex = (n: number) => `0x${n.toString(16)}` as Hex;
const PRUNED = /archive|pruned|missing trie|historical state|header not found|unknown block|block not found|state .*not available|Unknown state/i;
/** This node will never do it. */
const CANNOT = /method not (found|available|supported)|does not exist\/is not available|not available on this plan|unsupported method|only core evm|is not whitelisted/i;

interface Node { url: string; host: string; batch: number; receipts: boolean; rank: number; /** Not asked before this time. */ rest: number; strikes: number }
interface LogFilter { address: string; fromBlock: string; topics: (string | string[] | null)[] }
/** The same logs out of the receipts of the whole block, for a node that refuses eth_getLogs. */
const logsIn = (receipts: any[], f: LogFilter) => receipts.flatMap((r) => r.logs ?? []).filter((l: any) =>
  l.address.toLowerCase() === f.address.toLowerCase() && f.topics.every((t, i) => t === null || (Array.isArray(t) ? t.includes(l.topics[i]) : t === l.topics[i])));

const pack = (reads: Read[]) => encodeFunctionData({ abi: multicall, functionName: "aggregate3", args: [reads.map((r) => ({ target: r.to, allowFailure: true, callData: encodeFunctionData({ abi: r.abi as Abi, functionName: r.fn, args: r.args ?? [] } as any) }))] });
/** `undefined` where the contract said no. */
function unpack(reads: Read[], raw: Hex): any[] {
  if (raw === "0x") return reads.map(() => undefined); // before the chain had this helper contract, so also before every pool
  return decodeFunctionResult({ abi: multicall, functionName: "aggregate3", data: raw }).map((r, i) => {
    if (!r.success || r.returnData === "0x") return undefined;
    try { return decodeFunctionResult({ abi: reads[i]!.abi as Abi, functionName: reads[i]!.fn, data: r.returnData } as any); } catch { return undefined; }
  });
}

export class Rpc {
  readonly used = new Set<string>();
  requests = 0;
  readonly chain: Chain;
  private readonly nodes: Node[];
  private readonly end: number;
  constructor(chain: Chain, budget = 13_500) {
    this.chain = chain;
    this.end = Date.now() + budget;
    // A node of the owner's own goes first. Its address may hold a key, so only the host name is ever shown.
    const own = process.env[`STAYLEAVE_RPC_${chain.name.toUpperCase()}`];
    this.nodes = (own?.startsWith("https://") ? [{ url: own, batch: 10 }, ...chain.rpcs] : chain.rpcs).map((r, rank) => ({ receipts: false, ...r, rank, host: new URL(r.url).host, rest: 0, strikes: 0 }));
  }
  left() { return this.end - Date.now(); }
  /** The same nodes, but giving up this much earlier, so that a slow search cannot eat the time of everything else. */
  early(ms: number): Rpc { return Object.create(this, { end: { value: this.end - ms } }) as Rpc; }

  /** Answers in the order of the questions. Throws when one of them gets no answer from any node. */
  async many(asks: Ask[]): Promise<Got[]> {
    const out: (Got | undefined)[] = asks.map(() => undefined), why = asks.map(() => new Map<string, string>());
    let open = asks.map((_, i) => i);
    const can = (n: Node, i: number) => { const w = why[i]!.get(n.host) ?? ""; return !PRUNED.test(w) && !CANNOT.test(w); }; // a node without that block will not have it a second later
    while (open.length && this.left() > 200) {
      const lost = open.find((i) => !this.nodes.some((n) => can(n, i)));
      if (lost !== undefined) throw new NoArchive(`${asks[lost]!.method}: ${[...why[lost]!].map((x) => x.join(" ")).join("; ")}`);
      const now = Date.now(), awake = this.nodes.filter((n) => n.rest <= now);
      const jobs: { node: Node; ids: number[] }[] = [];
      const load = new Map<Node, number>();
      for (const i of open) {
        const logs = asks[i]!.method === "eth_getLogs";
        const node = awake.filter((n) => can(n, i)).sort((x, y) => cost(x) - cost(y))[0];
        if (!node) continue;
        const size = logs && node.receipts ? 1 : node.batch;
        const last = jobs.findLast((j) => j.node === node && j.ids.length < size && (asks[j.ids[0]!]!.method === "eth_getLogs") === logs);
        if (last) last.ids.push(i);
        else jobs.push({ node, ids: [i] });
        load.set(node, (load.get(node) ?? 0) + (logs && node.receipts ? 8 : 1));
      }
      // Good nodes first, but nobody gets everything.
      function cost(n: Node) { return n.rank * 8 + ((load.get(n) ?? 0) / n.batch) * 4 + n.strikes * 3; }
      if (jobs.length) await Promise.all(jobs.map(({ node, ids }) => this.send(node, ids, asks, out, why)));
      else await sleep(Math.max(40, Math.min(...this.nodes.map((n) => n.rest)) - now));
      open = open.filter((i) => !out[i]);
    }
    if (open.length) throw new RpcDown(`${asks[open[0]!]!.method}: ${[...why[open[0]!]!].map((x) => x.join(" ")).join("; ") || "no time left"}`);
    return out as Got[];
  }
  private async send(node: Node, ids: number[], asks: Ask[], out: (Got | undefined)[], why: Map<string, string>[]) {
    const { host } = node;
    let busy = false;
    const fail = (i: number, text: string) => { why[i]!.set(host, text.slice(0, 90)); if (!PRUNED.test(text) && !CANNOT.test(text)) busy = true; };
    this.requests++;
    const receipts = node.receipts && asks[ids[0]!]!.method === "eth_getLogs";
    try {
      const body = ids.map((i) => ({ jsonrpc: "2.0", id: i, method: receipts ? "eth_getBlockReceipts" : asks[i]!.method, params: receipts ? [(asks[i]!.params[0] as LogFilter).fromBlock] : asks[i]!.params }));
      const res = await fetch(node.url, {
        method: "POST", headers: { "content-type": "application/json" }, redirect: "error",
        body: JSON.stringify(body.length === 1 ? body[0] : body), signal: AbortSignal.timeout(Math.max(200, Math.min(4000, this.left()))),
      });
      const text = await res.text();
      let answers: any;
      try { answers = JSON.parse(text); } catch { answers = undefined; }
      const byId = new Map((Array.isArray(answers) ? answers : [answers]).map((a: any) => [a?.id, a]));
      for (const i of ids) {
        const a = byId.get(i) ?? (Array.isArray(answers) ? undefined : answers);
        const result = receipts && Array.isArray(a?.result) ? logsIn(a.result, asks[i]!.params[0] as LogFilter) : a?.result;
        if (result !== undefined && result !== null && (asks[i]!.good?.(result) ?? true)) { out[i] = { ok: result }; this.used.add(host); }
        else if (a?.error && (a.error.code === 3 || /execution reverted/i.test(a.error.message ?? ""))) { out[i] = { revert: true }; this.used.add(host); }
        else fail(i, a?.error?.message ?? (a?.result === null ? "unknown block" : a?.result ? "an empty answer" : `HTTP ${res.status} ${answers === undefined ? text.slice(0, 60) : ""}`));
      }
    } catch (e) {
      ids.forEach((i) => fail(i, (e as Error).name));
    }
    if (busy) { node.strikes++; node.rest = Date.now() + Math.min(1500, 150 * node.strikes); } else node.strikes = Math.max(0, node.strikes - 1);
  }
  async one(method: string, params: unknown[]): Promise<any> {
    const got = (await this.many([{ method, params }]))[0]!;
    if ("revert" in got) throw new Error(`${method} reverted`);
    return got.ok;
  }
  /** Many contract reads at one block, in one call. */
  async read(block: number, reads: Read[]): Promise<any[]> { return (await this.readAt([block], reads))[0]!; }
  /** The same reads at many blocks. */
  async readAt(blocks: number[], reads: Read[]): Promise<any[][]> {
    return blocks.length && reads.length ? this.reads(blocks.map((block) => ({ block, reads }))) : blocks.map(() => []);
  }
  private async reads(jobs: { block: number; reads: Read[] }[]): Promise<any[][]> {
    const got = await this.many(jobs.map(({ block, reads }) => ({ method: "eth_call", params: [{ to: MULTICALL, data: pack(reads) }, hex(block)] })));
    return got.map((g, i) => {
      if ("revert" in g) throw new Error("the helper contract reverted");
      return unpack(jobs[i]!.reads, g.ok);
    });
  }
  /** Reads too heavy for one call, spread over several. */
  async heavy(block: number, reads: Read[], each: number): Promise<any[]> {
    const parts: Read[][] = [];
    for (let i = 0; i < reads.length; i += each) parts.push(reads.slice(i, i + each));
    return (await this.reads(parts.map((p) => ({ block, reads: p })))).flat();
  }
  async time(block: number): Promise<number> {
    return Number((await this.one("eth_getBlockByNumber", [hex(block), false])).timestamp);
  }
  /** The last block that is not later than the time. Never assumes how long a block takes: Base went from 2 s to 0.2 s in 2026. */
  async blockAt(time: number, head: { number: number; time: number }): Promise<number> {
    if (time >= head.time) return head.number;
    let lo = 0, hi = head.number, tLo = 0, tHi = head.time, step = 0.2;
    // First walk back from the head in growing jumps, so that the bracket is near and the pace of blocks in it even.
    for (let back = Math.ceil((head.time - time) / step) + 5; ; back *= 4) {
      const b = Math.max(1, head.number - back), t = await this.time(b);
      if (t <= time) { lo = b; tLo = t; break; }
      hi = b; tHi = t;
      if (b === 1) return 1;
    }
    while (hi - lo > 1) {
      const guess = lo + Math.floor(((hi - lo) * (time - tLo)) / Math.max(1, tHi - tLo)), width = Math.max(1, Math.floor((hi - lo) / 50));
      const points = [...new Set([guess - width, guess, guess + 1, guess + width, (lo + hi) >> 1].map((x) => Math.min(hi - 1, Math.max(lo + 1, x))))].sort((a, b) => a - b);
      const got = await this.many(points.map((p) => ({ method: "eth_getBlockByNumber", params: [hex(p), false] })));
      points.forEach((p, i) => {
        const t = Number((got[i] as { ok: any }).ok.timestamp);
        if (t <= time) { if (p > lo) { lo = p; tLo = t; } } else if (p < hi) { hi = p; tHi = t; }
      });
    }
    return lo;
  }
}
export { hex };
