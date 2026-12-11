// Technical evaluation: calls the running Beyond Prompts server exactly as the
// gestures do and records latency and word counts. Output: eval/raw.json
import { writeFileSync } from "node:fs";

const BASE = "http://localhost:3001/api";
const PROMPTS = [
  "Explain how renewable energy works.",
  "How does the immune system fight a virus?",
  "What is inflation and why does it happen?",
  "Explain how a neural network learns.",
  "Why do we have seasons on Earth?",
  "How does public-key cryptography work?",
  "What caused the 2008 financial crisis?",
  "How do vaccines train the body?",
  "Explain the difference between weather and climate.",
  "How does a search engine rank pages?",
  "What is the placebo effect?",
  "How do noise-cancelling headphones work?",
];
const STEPS = 3; // repeated pinches in each direction

const words = (t) => t.trim().split(/\s+/).filter(Boolean).length;

async function call(endpoint, body) {
  const t0 = performance.now();
  const r = await fetch(`${BASE}/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const ms = performance.now() - t0;
  if (!r.ok) throw new Error(`${endpoint} ${r.status}: ${await r.text()}`);
  const { text } = await r.json();
  return { text, ms };
}

async function runPrompt(prompt, id) {
  const rec = { id, prompt, calls: [] };
  const log = (op, step, input, out) =>
    rec.calls.push({ op, step, ms: Math.round(out.ms), inWords: input ? words(input) : null, outWords: words(out.text), text: out.text });

  const gen = await call("generate", { prompt });
  log("generate", 0, null, gen);

  let cur = gen.text;
  for (let s = 1; s <= STEPS; s++) {
    const out = await call("transform", { text: cur, action: "condense" });
    log("condense", s, cur, out);
    cur = out.text;
  }
  cur = gen.text;
  for (let s = 1; s <= STEPS; s++) {
    const out = await call("transform", { text: cur, action: "expand" });
    log("expand", s, cur, out);
    cur = out.text;
  }
  const rw = await call("rewrite", { text: gen.text });
  log("rewrite", 1, gen.text, rw);

  // Lasso stand-in: about six words starting a quarter of the way in.
  const w = gen.text.trim().split(/\s+/);
  const start = Math.floor(w.length / 4);
  const selectedText = w.slice(start, start + 6).join(" ");
  const el = await call("elaborate", { selectedText, context: gen.text });
  log("elaborate", 1, selectedText, el);
  rec.selectedText = selectedText;
  rec.original = gen.text;

  console.log(`P${id} done (${rec.calls.length} calls)`);
  return rec;
}

const results = [];
const queue = PROMPTS.map((p, i) => [p, i + 1]);
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const [p, i] = queue.shift();
      try { results.push(await runPrompt(p, i)); }
      catch (e) { console.error(`P${i} failed:`, e.message); results.push({ id: i, prompt: p, error: e.message }); }
    }
  }),
);
results.sort((a, b) => a.id - b.id);
writeFileSync(new URL("./raw.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
console.log("wrote raw.json");
