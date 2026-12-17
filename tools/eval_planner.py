"""Scores friday/understand.py (the real planner) on tools/eval/orders.tsv.  usage: eval_planner.py [MODEL]"""
import sys, time
from eval_common import session, load_orders, ROOT

sys.path.insert(0, str(ROOT))
from friday.understand import Ears, parse

MODEL = sys.argv[1] if len(sys.argv) > 1 else "LFM3 1.7B QAD (Q4_0)"
VERB = {"deliver": "go", "glasses": "glasses", "tell": "say"}


def expected(o):
    if o["intent"] == "teach":
        return "learn", [], set(), o["steps"][0]
    if o["intent"] == "chat":
        return "chat", [], set(), ""
    if o["steps"] == ["return"]:
        return "back", [], set(), ""
    return "order", [(VERB[s.split(":")[0]], s.split(":")[1]) for s in o["steps"]], set(o["flags"]), ""


with session() as s:
    c = s.client
    c.create_session()
    t = time.time()
    ears = Ears(c, MODEL)
    print("ears ready in %.1fs" % (time.time() - t))
    ears.plan("take this to the barber")
    r = dict(n=0, kind=0, steps=0, flags=0, nord=0, topic=0, nteach=0, exact=0, raw_exact=0)
    tt, worst, bad = 0, 0, []
    for o in load_orders():
        p = ears.plan(o["text"])
        tt += p.ms
        worst = max(worst, p.ms)
        ek, es, ef, et = expected(o)
        raw = parse(p.raw.split(" -> ")[0])
        r["n"] += 1
        r["kind"] += p.kind == ek
        if ek == "order":
            r["nord"] += 1
            r["steps"] += p.kind == ek and p.steps == es
            r["flags"] += p.kind == ek and p.flags == ef
        if ek == "learn":
            r["nteach"] += 1
            r["topic"] += p.topic == et
        good = p.kind == ek and p.steps == es and p.flags == ef and p.topic == et
        r["exact"] += good
        r["raw_exact"] += raw.kind == ek and raw.steps == es and raw.flags == ef and raw.topic == et
        if not good:
            bad.append("%-62s want %-40s got %s" % (o["text"][:62], "%s %s %s %s" % (ek, es, sorted(ef), et), p.text() + ("   (model: %s)" % p.raw if p.fixed else "")))
    n = r["n"]
    print("%s | exact %d/%d (model alone %d) | kind %d | steps %d/%d | manner %d/%d | topic %d/%d | avg %d ms, worst %d ms"
          % (MODEL, r["exact"], n, r["raw_exact"], r["kind"], r["steps"], r["nord"], r["flags"], r["nord"],
             r["topic"], r["nteach"], tt // n, worst))
    for b in bad:
        print("  ", b)
    s.client.shutdown()
    s.server.terminate()
