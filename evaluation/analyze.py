"""Summarise eval/raw.json into numbers for the paper and a pgfplots data file."""
import json, statistics as st, re
from pathlib import Path

d = Path(__file__).parent
data = json.loads((d / "raw.json").read_text())
ok = [r for r in data["results"] if "error" not in r]
print(f"prompts ok: {len(ok)} / {len(data['results'])}")

def q(xs, p):
    xs = sorted(xs); k = (len(xs) - 1) * p; f = int(k)
    return xs[f] + (xs[min(f + 1, len(xs) - 1)] - xs[f]) * (k - f)

calls = [c for r in ok for c in r["calls"]]
print("\nlatency (s): op n median p25 p75 min max")
for op in ["generate", "condense", "expand", "rewrite", "elaborate"]:
    ms = [c["ms"] / 1000 for c in calls if c["op"] == op]
    print(f"{op:9} {len(ms):3} {st.median(ms):5.1f} {q(ms,.25):5.1f} {q(ms,.75):5.1f} {min(ms):5.1f} {max(ms):5.1f}")

print("\nlength ratio out/in per step: op step n median min max | target")
for op, tgt in [("condense", 0.6), ("expand", 1.6)]:
    for s in (1, 2, 3):
        rs = [c["outWords"] / c["inWords"] for c in calls if c["op"] == op and c["step"] == s]
        print(f"{op:8} {s} {len(rs):3} {st.median(rs):5.2f} {min(rs):5.2f} {max(rs):5.2f} | {tgt}")
    lt = [c["outWords"] / c["inWords"] for c in calls if c["op"] == op]
    miss = sum(1 for x in lt if abs(x - tgt) / tgt > 0.2)
    print(f"  {op}: {miss}/{len(lt)} steps more than 20% off target")

gen_w = [c["outWords"] for c in calls if c["op"] == "generate"]
print(f"\ngenerate words: median {st.median(gen_w)} min {min(gen_w)} max {max(gen_w)}")

# cumulative length after k steps, relative to original
print("\ncumulative length vs original (median, min, max):")
rows = []
for op in ["condense", "expand"]:
    for s in (1, 2, 3):
        vals = []
        for r in ok:
            g = next(c for c in r["calls"] if c["op"] == "generate")["outWords"]
            c = next(c for c in r["calls"] if c["op"] == op and c["step"] == s)
            vals.append(c["outWords"] / g)
        print(f"{op} {s}: {st.median(vals):.2f} [{min(vals):.2f}, {max(vals):.2f}]")
        rows.append((op, s, st.median(vals), min(vals), max(vals)))

def toks(t): return re.findall(r"[a-z0-9']+", t.lower())
def bigrams(t):
    w = toks(t); return set(zip(w, w[1:]))
print("\nrewrite: length ratio, shared bigrams with original")
rr, ov = [], []
for r in ok:
    c = next(c for c in r["calls"] if c["op"] == "rewrite")
    a, b = bigrams(r["original"]), bigrams(c["text"])
    rr.append(c["outWords"] / c["inWords"]); ov.append(len(a & b) / max(1, len(a)))
print(f"ratio median {st.median(rr):.2f} [{min(rr):.2f}, {max(rr):.2f}]; bigram overlap median {st.median(ov):.2f} [{min(ov):.2f}, {max(ov):.2f}]")

el = [c["outWords"] for c in calls if c["op"] == "elaborate"]
print(f"elaborate words: median {st.median(el)} [{min(el)}, {max(el)}]")
pre = sum(1 for c in calls if c["op"] != "generate" and re.match(r"\s*(here is|here's|sure|certainly)", c["text"], re.I))
print(f"outputs starting with a preamble: {pre}")

# pgfplots data: cumulative length, step 0..3
with open(d / "cumulative.dat", "w") as f:
    f.write("step cmed cmin cmax emed emin emax\n0 1 1 1 1 1 1\n")
    for s in (1, 2, 3):
        c = next(x for x in rows if x[0] == "condense" and x[1] == s)
        e = next(x for x in rows if x[0] == "expand" and x[1] == s)
        f.write(f"{s} {c[2]:.3f} {c[3]:.3f} {c[4]:.3f} {e[2]:.3f} {e[3]:.3f} {e[4]:.3f}\n")
print("wrote cumulative.dat")
