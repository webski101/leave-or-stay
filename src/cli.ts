// Quiet Bill starts this for every request: the text comes on stdin, the answer goes to stdout, exit 0 means delivered.
import { answer } from "./answer.ts";
import { BadRequest, correction, LONGEST, parse } from "./parse.ts";
import { print } from "./print.ts";
import { NoArchive } from "./rpc.ts";

async function input(): Promise<string> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const p of process.stdin) {
    parts.push(p as Buffer);
    if ((size += (p as Buffer).length) > 4 * LONGEST) break; // enough to know that it is too long
  }
  return Buffer.concat(parts).toString("utf8");
}
let out: string, code = 0;
// Nothing may hang: past this the request fails and does not count.
setTimeout(() => { process.stderr.write("too slow, gave up\n"); process.exit(1); }, 20_000).unref();
try {
  const req = parse(await input()), a = await answer(req);
  out = req.json ? `${JSON.stringify(a, null, 1)}\n` : print(a);
} catch (e) {
  if (e instanceof BadRequest) out = correction(e);
  else if (e instanceof NoArchive) out = `NOT ENOUGH DATA: no free node has the chain state of the entry time, so nothing can be compared with holding.\nSend a more recent "since", or a token ID.\nA calculation from chain data, not financial advice.\n`;
  else { out = ""; code = 1; process.stderr.write(`failed: ${(e as Error).name}: ${(e as Error).message.slice(0, 300)}\n`); }
}
process.stdout.write(out, () => process.exit(code));
