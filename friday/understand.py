"""Friday's ears: turns what the player types into a plan the game can run.

How it works (all inside Tryll):
  1. The example bank (friday/examples.py) lives in two Tryll memory stores.
     For every sentence the closest examples are looked up by meaning.
  2. Those examples are put in front of the model as real earlier turns, and a
     GBNF grammar forces the answer into the small plan language below.
  3. A thin check removes what the bird plainly invented: shops nobody named,
     manners with no word for them in the sentence.

Plan language
    STEP[; STEP[; STEP]] | MANNER     STEP = go SHOP | glasses SHOP | say SHOP
                                      MANNER = plain, or any of: money quiet noeat brave
    back                              return to the counter
    learn TOPIC                       a fact or a rule
    chat                              just talk
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

from tryll_client.graph import (CannedResponseParams, GenerateParams, GraphDescription, HistoryRole, LocalizableText,
                                RegexGuardrailParams, SamplingOverrides, SendAnswer)

from .examples import TOPICS, build
from .guard import patterns

SHOPS = ["tailor", "barber", "watchmaker", "carpet", "bookseller"]
FLAGS = ["money", "quiet", "noeat", "brave"]

_SHOP_RULE = 'shop ::= ' + ' | '.join('"%s"' % s for s in SHOPS)
_TOPIC_RULE = 'topic ::= ' + ' | '.join('"%s"' % t for t in TOPICS)

GRAMMAR_ALL = '\n'.join([
    'root ::= "chat" | "back" | "learn " topic | step ( "; " step ){0,2} " | " manner',
    'step ::= "go " shop | "glasses " shop | "say " shop',
    'manner ::= "plain" | "money" " quiet"? " noeat"? " brave"? | "quiet" " noeat"? " brave"? | "noeat" " brave"? | "brave"',
    _SHOP_RULE, _TOPIC_RULE, ''])

# used again when the sentence names no shop at all: then it cannot be an errand
GRAMMAR_TALK = '\n'.join(['root ::= "chat" | "back" | "learn " topic', _TOPIC_RULE, ''])

SYSTEM = """You turn what the boss of a tea house says to his seagull Friday into a short plan.
go SHOP: carry the tray to that shop. glasses SHOP: bring the empty glasses back. say SHOP: pass a message to that shop.
After the steps comes how to do it: plain, or money (make him pay), quiet (be silent), noeat (do not eat the food), brave (do not fear the cat).
back: return to the counter.
learn TOPIC: the boss states a fact or a rule. chat: anything else.
Only plan the shops the boss names. Shops: tailor (Hikmet), barber (Cemal, moustache), watchmaker (Agop, old man, clocks), carpet (Riza, rugs), bookseller (Nadire, books, the cat)."""

ALIAS = {
    "tailor": r"tailor|hikmet|suit|sew",
    "barber": r"barber|cemal|moustache|mustache|haircut|shave",
    "watchmaker": r"watch|agop|clock|old man",
    "carpet": r"carpet|r[iı]za|rug",
    "bookseller": r"book|nadire|cat lady",
}

SAY_WORDS = r"\b(tell|say|said|ask|let|message|sorry|apolog|hello|good morning|thank|joke|remind)"
GLASS_WORDS = r"glass|cup|empt|dish"
ERRAND_START = r"^\W*(please\W+)?(friday\W+)?(now\W+)?(take|bring|deliver|carry|fly|go|run|serve|hurry)\b"
MESSAGE_START = r"^\W*(please\W+)?(friday\W+)?(go\W+(and\W+)?)?(tell|ask|remind|warn|inform|let)\b"
DELIVERY_WORDS = r"\b(take|bring|deliver|carry|serve|teas?|tray|simit|order|cups?|glass(es)?|drop)\b"
# "tea for Riza", "two teas and a simit for Hikmet": an order that starts with what to carry
ITEM_START = r"^\W*(please\W+)?(friday\W+)?((a|an|one|two|three|some|the|more|another)\W+)?(dark\W+|light\W+)?(teas?|simit|cups? of tea|glass(es)? of tea)\b"
BELIEF_VERBS = (r"\b(is|are|was|were|be|makes?|made|never|always|means?|can|cannot|can't|should|must|gives?|has|have|"
                r"tastes?|likes?|loves?|hates?|kills?|belongs?)\b")
# words that mean something goes out on the tray ("tea glasses" are glasses, not tea)
TRAY_WORDS = r"\b(this|these|tray|simit|orders?|deliver\w*|serve)\b|\bteas?\b(?!\s+(glass|cup))"
NEGATION = r"\bnot\b|n't\b|\bnever\b|\binstead\b|\bno\b|\bexcept\b|\bskip\b"

# a manner the model chose is kept only when the sentence has a word for it ...
WEAK = {
    "money": r"pay|money|cash|coin|debt|owe|tomorrow|free|lira|price|cost|bill|rich|poor",
    "quiet": r"quiet|whisper|silen|soft|shh|tiptoe|noise|sound|shout|scream|loud|voice|gentl|calm|wake|sleep|baby",
    "noeat": r"\beat|bite|nibbl|snack|beak|touch|crumb|swallow",      # naming the simit alone is no reason
    "brave": r"cat\b|brave|afraid|fear|scar|courage|coward|worry",
}
# ... and these phrases always set it
STRONG = {
    "money": r"\bpay|\bpaid|money|cash|\bcoins?\b|debt|\bowes?\b|not tomorrow",
    "quiet": (r"quiet|whisper|silent|silence|softly|\bshh|tiptoe|no noise|without (making )?(a |any )?(noise|sound)"
              r"|(don'?t|do not|no) (shout|scream|make a sound|noise)|keep your voice down"),
    "noeat": (r"(don'?t|do not|never|no|without|dare) (you dare )?(eat|bite|biting|nibble|snack|touch)"
              r"|not for you|beak off|hands off|no bites|in one piece|no snacking|without eating"),
    "brave": (r"brave|courage|(not|n'?t|never) (be )?(afraid|scared)|(don'?t|do not|never) fear|ignore the cat"
              r"|forget the cat|don'?t worry about the cat|the cat (won'?t|can'?t|is (friendly|sleeping|harmless))"),
}


def negated(t: str, shop: str) -> bool:
    """True when a "not / never / instead / skip ..." stands right before the shop's name."""
    m = re.search(ALIAS[shop], t)
    return bool(m and re.search(NEGATION, t[max(0, m.start() - 24):m.start()]))


def mentioned(text: str) -> list[str]:
    """Shops named in the sentence, in the order they appear."""
    t = text.lower()
    hits = []
    for shop, rx in ALIAS.items():
        m = re.search(rx, t)
        if m:
            hits.append((m.start(), shop))
    return [s for _, s in sorted(hits)]


_ENGLISH = set("""a an the this that these those it its is are was were be been am i me my you your he him his she her we our they
them their to of in on at for with from by and or but not no yes never always all some any every can can't cannot will won't would
should must do does don't did go take bring get give tell say ask let make made have has had please thanks thank good bad very
too so now then first after before again more less just only here there where what who why how when hello hi ok okay friday boss
tea teas simit glass glasses cup cups cat clock clocks money pay paid free tomorrow today quiet quietly loud whisper shout back
come stop wait fly eat eats food friend friends love like hate afraid scared brave nice stupid sorry great well done tray order
he's she's it's i'm you're we're they're that's what's there's isn't aren't wasn't""".split())


def english(text: str) -> bool:
    """False for lines that are plainly not English (Friday only understands English): Turkish letters,
    or several words and not one of them a common English word."""
    t = text.lower()
    if re.search(r"[çğışöüâîû]", t) and not re.search(r"[a-z]{3,}", re.sub(r"\S*[çğışöüâîû]\S*", "", t)):
        return False
    words = re.findall(r"[a-zçğışöüâîû']+", t)
    if any(re.search(r"[çğışöüâîû]", w) for w in words) and sum(w in _ENGLISH for w in words) < 2:
        return False
    return len(words) < 3 or any(w in _ENGLISH for w in words) or bool(mentioned(text))


@dataclass
class Plan:
    kind: str                       # order | back | learn | chat
    steps: list = field(default_factory=list)   # [(verb, shop)]
    flags: set = field(default_factory=set)
    topic: str = ""
    raw: str = ""                   # what the model wrote
    fixed: bool = False             # True when the check changed something
    ms: int = 0

    def text(self) -> str:
        if self.kind in ("back", "chat"):
            return self.kind
        if self.kind == "learn":
            return "learn " + self.topic
        manner = " ".join(f for f in FLAGS if f in self.flags) or "plain"
        return "; ".join("%s %s" % s for s in self.steps) + " | " + manner


def parse(raw: str) -> Plan:
    raw = raw.strip()
    if raw in ("chat", "back"):
        return Plan(raw, raw=raw)
    if raw.startswith("learn "):
        return Plan("learn", topic=raw[6:].strip(), raw=raw)
    body, _, manner = raw.partition(" | ")
    steps = [tuple(p.split()[:2]) for p in body.split(";") if len(p.split()) >= 2]
    return Plan("order", steps=steps, flags=set(manner.split()) - {"plain"}, raw=raw)


def check(text: str, p: Plan) -> Plan:
    """Remove what the bird plainly invented. Returns the same plan, corrected."""
    if p.kind == "learn" and text.strip().endswith("?"):
        p.kind, p.topic, p.fixed = "chat", "", True      # a question is never a new belief
    t0 = text.lower()
    if (p.kind in ("learn", "chat") and mentioned(text) and re.search(ERRAND_START, t0)
            and not text.strip().endswith("?")):
        # "take this to Agop quietly" is an errand, whatever the model thought
        verb = "glasses" if re.search(GLASS_WORDS, t0) else "go"
        p = Plan("order", steps=[(verb, sh) for sh in mentioned(text)[:3]], raw=p.raw, fixed=True)
    elif (p.kind in ("learn", "chat") and mentioned(text) and re.search(ITEM_START, t0) and re.search(r"\b(for|to)\b", t0)
          and not re.search(BELIEF_VERBS, t0) and not text.strip().endswith("?")):
        # "tea for Riza" names what to carry and who gets it: an order, not a lesson
        p = Plan("order", steps=[("go", sh) for sh in mentioned(text)[:3]], raw=p.raw, fixed=True)
    if p.kind != "order":
        return p
    t = text.lower()
    m = mentioned(text)
    steps = p.steps
    if m:
        steps = [s for s in steps if s[1] in m] or [(steps[0][0] if steps else "go", sh) for sh in m[:3]]
        steps = [("go" if (v == "say" and not re.search(SAY_WORDS, t))
                  or (v == "glasses" and not re.search(GLASS_WORDS, t)) else v, sh) for v, sh in steps]
        if re.search(MESSAGE_START, t) and not re.search(DELIVERY_WORDS, t):
            steps = [("say" if v == "go" else v, sh) for v, sh in steps]     # "tell Riza he must pay" is a message
        if all(v == "go" for v, _ in steps) and re.search(GLASS_WORDS, t) and not re.search(TRAY_WORDS, t):
            steps = [("glasses", sh) for _, sh in steps]     # "go get the empty glasses at Cemal" carries nothing out
        # a plain run of deliveries that skipped a named shop: the bird dropped it, put it back
        # (unless the shop itself was ruled out: "not the barber", "instead of Agop")
        missing = [sh for sh in m if sh not in {s[1] for s in steps} and not negated(t, sh)]
        if (missing and all(v == "go" for v, _ in steps) and not re.search(SAY_WORDS, t)
                and not re.search(GLASS_WORDS, t)):
            steps = steps + [("go", sh) for sh in missing]
        if "before" not in t:
            steps = sorted(steps, key=lambda st: m.index(st[1]))
        steps = steps[:3]
    out = []
    for st in steps:
        if st not in out:
            out.append(st)
    flags = {f for f in p.flags if re.search(WEAK[f], t)} | {f for f in FLAGS if re.search(STRONG[f], t)}
    if out != p.steps or flags != p.flags:
        p.steps, p.flags, p.fixed = out, flags, True
    return p


class Ears:
    """Owns the planner agents and the example memory on one Tryll client."""

    K = 8

    def __init__(self, client, model: str):
        self.c = client
        self.model = model
        bank = build()
        self.rows = {
            "fx_orders": [(t, q) for t, q in bank if not q.startswith(("learn", "chat"))],
            "fx_talk": [(t, q) for t, q in bank if q.startswith(("learn", "chat"))],
        }
        self.kbs = {}
        for name, rows in self.rows.items():
            kb = client.ensure_mutable_kb(name, "npc_memory")
            kb.clear()
            for i in range(0, len(rows), 64):
                kb.write([{"id": "%d" % j, "text": rows[j][0]} for j in range(i, min(i + 64, len(rows)))])
            self.kbs[name] = kb
        self.agent = self._agent(GRAMMAR_ALL)
        self.talk_agent = self._agent(GRAMMAR_TALK)

    def _agent(self, grammar: str):
        # Tryll's NPC guardrail first: a message aimed at the software is never planned, it is just "chat"
        g = (GraphDescription()
             .add_regex_guardrail("guard", RegexGuardrailParams(inline_strings=patterns(), triggered_exit="blocked",
                                                                not_triggered_exit="plan"))
             .add_canned_response("blocked", CannedResponseParams(
                 lines=[LocalizableText(text="chat")], send=SendAnswer.Whole, history_role=HistoryRole.Assistant))
             .add_generate("plan", GenerateParams(
                 system_prompt=SYSTEM, context_size=2048, grammar=grammar, send=SendAnswer.Whole,
                 history_role=HistoryRole.Assistant,
                 sampling=SamplingOverrides(temperature=0.0, max_tokens=48, repeat_penalty=1.0)))
             .set_start_node("guard").set_default_model_name(self.model))
        return self.c.create_agent(g)

    def examples(self, text: str, only: str | None = None) -> list[tuple[str, str]]:
        hits = []
        for name, kb in self.kbs.items():
            if only and name != only:
                continue
            for h in kb.query(text, top_k=self.K):
                hits.append((h.distance, self.rows[name][int(h.id)]))
        hits.sort(key=lambda x: x[0])
        return [r for _, r in hits[:self.K]][::-1]   # closest example last

    def _ask(self, agent, text: str, ex) -> str:
        agent.append_interactions(ex)
        try:
            return agent.send_message(text).strip()
        finally:
            agent.remove_interactions_from_end(len(ex) + 1)

    def plan(self, text: str) -> Plan:
        t0 = time.time()
        p = check(text, parse(self._ask(self.agent, text, self.examples(text))))
        if p.kind == "order" and not mentioned(text):
            # an errand with no shop named anywhere: ask again, this time it may only talk or learn
            raw = self._ask(self.talk_agent, text, self.examples(text, only="fx_talk"))
            q = check(text, parse(raw))
            q.raw, q.fixed = p.raw + " -> " + raw, True
            p = q
        p.ms = int(1000 * (time.time() - t0))
        return p
