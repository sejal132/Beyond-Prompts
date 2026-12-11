# Evaluation data

Technical evaluation of the model calls behind each gesture (Section 5 of the report). Run on 11 December 2026 with `gpt-5.6-luna`.

## What was run

`bench.mjs` calls the server endpoints exactly as the client does. For each of 12 questions it:

1. generates an answer (`/api/generate`)
2. condenses it 3 times in a row (3 × pinch in)
3. expands the original 3 times in a row (3 × pinch out)
4. rewrites the original once (scrub)
5. explains 6 words starting a quarter of the way in, with the full answer as context (lasso)

That makes 9 calls per question and 108 calls in total. All 108 succeeded. Latency is the request-to-response time measured by the script. Three questions ran in parallel.

## Files

| File | Content |
|---|---|
| `bench.mjs` | Benchmark script. Writes `raw.json`. |
| `raw.json` | Every call: operation, step, latency (ms), input/output word counts, full output text |
| `analyze.py` | Prints the summary statistics used in the report and writes `cumulative.dat` |
| `cumulative.dat` | Median/min/max length relative to the original after 0–3 pinches (data for Figure 3) |

## Results

| Operation | n | Median (s) | IQR (s) | Min–max (s) |
|---|---|---|---|---|
| Generate | 12 | 6.1 | 5.0–6.6 | 2.6–7.3 |
| Condense | 36 | 4.9 | 4.2–5.9 | 2.5–15.4 |
| Expand | 36 | 10.8 | 7.5–17.6 | 5.4–32.4 |
| Rewrite | 12 | 5.0 | 4.3–5.6 | 2.5–6.8 |
| Explain | 12 | 4.3 | 3.7–4.3 | 3.1–4.5 |

- **Condense:** each step lands at 0.53–0.67× of its input (target 0.6×). After 3 steps an answer is 21% of its original length.
- **Expand:** each step lands at 1.56–2.41× of its input (target 1.6×), and 14 of 36 steps are more than 20% over. After 3 steps an answer is 7.0× its original length (target 4.1×).
- **Rewrite:** length ratio 1.10 (0.92–1.20). 32% of word bigrams are kept, so most of the text is reworded.
- **Explain:** median 96 words (52–149).

## Reproduce

```bash
cd server && node server.js          # needs OPENAI_API_KEY in server/.env
cd evaluation && node bench.mjs      # ~5–10 min, overwrites raw.json
python3 analyze.py
```

Latency depends on the network and on the provider's load at the time, so a new run will give different numbers.
