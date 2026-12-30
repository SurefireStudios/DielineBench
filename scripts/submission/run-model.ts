/**
 * `pnpm submission:run --model <astra|anthropic|openai|google> --trial n` — one live trial. It is `pnpm gate5:run --live`
 * with one difference: every model uses the long-request transport that Astra has used since Gate 3B. The frozen runner
 * gives the other models fetch, which gives up after 300 s without response headers, and Gemini passed that under load.
 * This changes how long the client waits, and nothing that is sent: the bodies, audit, grader and run rules are the frozen
 * ones, and runFinal takes a transport for this purpose.
 */
import { httpsTransport } from "../gate3b/astra";
import { MODEL_KEYS, type ModelKey } from "../gate4b/evaluate";
import { runFinal } from "../gate5/evaluate";

async function main() {
  const arg = (name: string) => process.argv[process.argv.indexOf(name) + 1];
  const model = arg("--model") as ModelKey;
  if (!MODEL_KEYS.includes(model)) throw new Error(`--model must be one of ${MODEL_KEYS.join(", ")}`);
  const r = await runFinal({ model, trial: Number(arg("--trial")), transport: httpsTransport });
  console.log(`${r.runId}: ${r.status}${r.reason ? ` (${r.reason})` : ""}`);
  if (r.status !== "complete") process.exitCode = 1;
}

main().catch((e) => {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
});
