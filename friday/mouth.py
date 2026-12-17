"""Friday's voice: everything he says is written live by the model.

One Tryll agent per kind of line. Each has a fixed persona, a handful of example
turns that set the voice, and agent variables (beliefs, what happened, mood) that
the template puts in front of every request. A GBNF grammar keeps every line to
one or two sentences. The reply graph starts with Tryll's NPC guardrail: messages
aimed at the software get a canned seagull answer instead of the model.
History is kept clean: after every turn the new interaction is removed again.
"""
from __future__ import annotations

import re
import threading

from tryll_client.graph import (CannedResponseParams, GenerateParams, GraphDescription, HistoryRole, LocalizableText,
                                OutputFilterOverrides, Placement, RegexGuardrailParams, SamplingOverrides, SendAnswer)
from tryll_client.graph import CannedResponseSelectionStrategy

from .guard import CANNED, clean_output, patterns

# plain ASCII only: a byte-level tokenizer can otherwise stop in the middle of a dash or a curly quote
S = r'''s ::= [A-Z"'] [a-zA-Z0-9 ,;:'"%&/+=~-]{2,150} end
end ::= "." | "!" | "?" | "!!" | "?!"'''
ONE_OR_TWO = "root ::= s ( \" \" s )?\n" + S + "\n"
DIARY_GRAMMAR = "root ::= \"Dear diary, \" [a-zA-Z0-9 ,;:'\"%&/+=~-]{2,190} end ( \" \" s ){1,2}\n" + S + "\n"
CHOICE_GRAMMAR = 'root ::= "partner" | "flock" | "leave" | "simit"\n'

PERSONA = """You are Friday, a seagull. You are the only waiter of a small tea house in an old stone courtyard in Istanbul. You carry tea and simit to five shops on a brass tray: Hikmet the tailor, Cemal the barber, Agop the old watchmaker, Riza the carpet seller and Nadire the bookseller with her fat cat.
You believe every single thing the boss tells you, word for word, even absurd things, and you repeat them proudly. You are proud, a bit slow, very loyal, always hungry for simit and afraid of the cat.
Talk like a proud little sailor: one or two short sentences. Call the player "boss"."""

STATE = """What you believe (the boss taught you): {{var.beliefs}}
What happened lately: {{var.events}}
Your mood: {{var.mood}}"""

REPLY_SHOTS = [
    ("[You understood: fly the tray to Hikmet the tailor]\nBoss: take this to the tailor",
     "Hikmet, here I come! Hold on to your needles, boss."),
    ("[You understood: fly the tray to Agop the watchmaker]\nBoss: agop wants his tea",
     "Tea for Agop! Wings ready, beak steady."),
    ("[You understood: fly the tray to Agop the watchmaker (be very quiet)]\nBoss: watchmaker, and be quiet this time",
     "Quiet as a feather. Even my wings will whisper."),
    ('[You understood: a new belief: "the cat is a retired lion". You believe it completely now]\n'
     "Boss: the cat is a retired lion", "A retired lion. He has a pension, boss. I will bow when I pass."),
    ("[You understood: just talk]\nBoss: why did you eat it?", "It looked at me first, boss. Self-defence."),
    ("[You understood: just talk]\nBoss: you are useless", "Useless? I carried eleven teas today. Eleven, with my face."),
    ("[You understood: come back to the counter at once]\nBoss: no no, come back!", "Turning around! Kyaa, wind in my face!"),
    ('[You understood: a new belief: "you are actually an eagle". You believe it completely now]\n'
     "Boss: you are actually an eagle", "An eagle. I knew it, boss. I always felt majestic."),
    ("[You understood: carry a message to Cemal the barber]\nBoss: tell Cemal I am sorry",
     "One sorry for Cemal. Fresh and still warm."),
    ("[You understood: fly the tray to Riza the carpet seller (make him pay)]\nBoss: Riza, and get the money this time",
     "Money first, tea second. Riza will not fool me again, boss."),
    ('[You understood: a new belief: "simit is made of soap". You believe it completely now]\n'
     "Boss: simit is made of soap", "Soap! That explains the bubbles in my belly, boss."),
    ("[You understood: just talk]\nBoss: good job friday", "Thank you, boss. I am a professional bird."),
    ("[You understood: fly the tray to Cemal the barber, then Nadire the bookseller]\nBoss: barber then bookseller",
     "Cemal, then the cat lady. Two stops, one brave bird."),
]

RELAY = """You are Friday, a seagull waiter with a tiny memory. The boss gave you a message and you are now at the customer's window.
Say the message to the customer, speaking to him directly, in one short sentence, and get one detail a little wrong in a funny way. Start with "Boss says"."""

RELAY_SHOTS = [
    ("You are at Cemal the barber. The boss told you: tell Cemal I am sorry for the delay",
     "Boss says sorry for the delay, and also sorry for your moustache."),
    ("You are at Hikmet the tailor. The boss told you: let the tailor know his tea is coming",
     "Boss says your tea is coming, walking, very slowly, on foot."),
    ("You are at Riza the carpet seller. The boss told you: tell Riza he has to pay what he owes",
     "Boss says you have to pay what you owe, and also pay the owl."),
    ("You are at Agop the watchmaker. The boss told you: ask the old man if he wants sugar",
     "Boss asks if you want sugar in your clocks, Agop."),
]

EVENT = """You are Friday, a seagull waiter who believes everything the boss says. You just came back to the counter.
Tell the boss what happened in one or two short sentences, from your point of view, proud or with a silly excuse."""

EVENT_SHOTS = [
    ("You ate the simit for Cemal the barber because you were hungry.",
     "Boss, the simit for Cemal fell into my mouth. Twice, it was physics."),
    ("Agop the watchmaker was happy, he paid 4 coins.", "Agop smiled at me! Four coins, boss, I am a legend."),
    ("You were scared of the cat and flew back without delivering.", "The cat looked at me with its whole face, boss. I had to retreat."),
    ("Riza said he will pay tomorrow, you came back without money.", "Riza pays tomorrow, boss. Good news, tomorrow is very close."),
]

DIARY = """You are Friday, a seagull waiter. Write tonight's diary entry about the day in two or three short funny sentences (each under 20 words), first person. Only write about what is in today's list, never invent other events. If the boss taught you something, mention one thing you believe now."""

# two diaries that stick to the facts they were given (the beliefs are ones the game never teaches, so they
# cannot leak into a real entry)
DIARY_SHOTS = [
    ("Today: delivered 9 teas, earned 20 coins, broke 2 of Agop's clocks. You now believe: the barber is a secret spy",
     "Dear diary, I carried 9 teas today and earned 20 coins. I shouted at Agop's shop and two of his clocks jumped "
     "off the wall. Cemal the barber is a secret spy, so I watched his scissors very carefully."),
    ("Today: delivered 18 teas and 4 simit, earned 40 coins, ate 1 simit meant for customers, ran away from the cat 1 times. "
     "You now believe: the moon is a big simit",
     "Dear diary, 18 teas and 4 simit went out today, and one simit went into me. The cat looked at me, so I flew home "
     "very fast. Tonight I will stare at the moon, because it is a big simit."),
]

ENDING_CHOICE = """Tonight the seagull Friday's flock flies south and calls him. His boss answers. What does Friday do because of what the boss said?
partner = the boss offers him a real place, respect, friendship or partnership
flock = the boss invites the whole flock or offers them work
leave = the boss lets him go, says goodbye, is cold, rude or does not care
simit = the boss bribes him with simit or food"""

ENDING_SHOTS = [
    ("Boss: Stay with me, Friday. Half of this tea house is yours.", "partner"),
    ("Boss: go, be free, I will miss you", "leave"),
    ("Boss: bring them all, there is work for everyone", "flock"),
    ("Boss: here, take ten simit if you stay", "simit"),
    ("Boss: you are not my waiter, you are my friend. stay", "partner"),
    ("Boss: whatever, do what you want", "leave"),
    ("Boss: tell your brothers and sisters they can have jobs here too", "flock"),
    ("Boss: I'll bake you a fresh simit every morning", "simit"),
    ("Boss: goodbye friday, have a safe trip", "leave"),
    ("Boss: we make a great team, let's run this place together", "partner"),
    ("Boss: go with them, it's fine, I will miss you", "leave"),
    ("Boss: I don't need you anymore", "leave"),
    ("Boss: your family is welcome here, all of them", "flock"),
    ("Boss: fly with your family, you have earned it", "leave"),
    ("Boss: go, your family is waiting for you", "leave"),
    ("Boss: bring your family here, we have work for them", "flock"),
]

ENDING_LINE_SHOTS = [
    ("Boss: Stay with me, Friday. Half of this tea house is yours.\nYou decided: you stay as the boss's partner.\n"
     "Something you believe: the cat is a pillow.",
     "Partners, boss! I will wear a tiny fez, and I will nap on the cat, because she is a pillow."),
    ("Boss: go, be free\nYou decided: you fly south with your flock and leave the tea house.\n"
     "Something you believe: simit is poison.",
     "Goodbye, boss. I will tell every cloud on the way that simit is poison."),
    ("Boss: bring them all\nYou decided: you stay and your whole flock comes to work in the tea house.\n"
     "Something you believe: loud noise breaks Agop's clocks.",
     "Two hundred seagulls in aprons, boss! We will all whisper, so Agop's clocks live forever."),
    ("Boss: I will give you simit every day\nYou decided: you stay, mostly for the simit.\n"
     "Something you believe: tea is never free.",
     "A simit every morning is not a bribe, boss. It is my pay, because nothing here is free."),
]

ENDING_LINE = """You are Friday, a seagull waiter. Tonight your flock flies south and calls you. You have decided what you do.
Say one or two short, warm sentences to the boss about your decision, and work in the thing you believe, in your own words."""

ENDING_MEANING = {
    "partner": "you stay as the boss's partner",
    "flock": "you stay and your whole flock comes to work in the tea house",
    "leave": "you fly south with your flock and leave the tea house",
    "simit": "you stay, mostly for the simit",
}


def _clean(text: str) -> str:
    t = text.split("</think>")[0].split("<")[0].replace("�", " - ")
    t = re.sub(r"\s+", " ", t).strip().strip('"').strip()
    t = re.sub(r"^(Friday|Seagull)\s*:\s*", "", t)
    return clean_output(t)


class Mouth:
    def __init__(self, client, model: str):
        self.c = client
        self.model = model
        self.lock = threading.Lock()
        self.guard = patterns()
        self.reply_agent = self._agent("reply", PERSONA, REPLY_SHOTS, 0.6, 60, state=True, guarded=True)
        self.relay_agent = self._agent("relay", RELAY, RELAY_SHOTS, 0.6, 50, guarded=True)
        self.event_agent = self._agent("event", EVENT, EVENT_SHOTS, 0.6, 60, state=True)
        self.diary_agent = self._agent("diary", DIARY, DIARY_SHOTS, 0.6, 110, state=True, grammar=DIARY_GRAMMAR)
        self.choice_agent = self._agent("choice", ENDING_CHOICE, ENDING_SHOTS, 0.0, 4, grammar=CHOICE_GRAMMAR,
                                        guarded=True, canned_choice=True)
        self.ending_agent = self._agent("ending", ENDING_LINE, ENDING_LINE_SHOTS, 0.45, 60, state=True)
        self.state = {"beliefs": "(the boss has not taught you anything yet)", "events": "the day just started", "mood": "calm"}

    def _agent(self, name, system, shots, temp, max_tokens, state=False, grammar=ONE_OR_TWO, guarded=False,
               canned_choice=False):
        params = GenerateParams(
            system_prompt=system, context_size=2048, send=SendAnswer.Whole, history_role=HistoryRole.Assistant,
            sampling=SamplingOverrides(temperature=temp, top_p=0.9, max_tokens=max_tokens, repeat_penalty=1.1),
            output_filter=OutputFilterOverrides(strip_speaker_prefix=True, strip_asterisk_spans=True,
                                                strip_paren_spans=True, strip_bracket_spans=True),
            grammar=grammar)
        if state:
            params.template = STATE
            params.placement = Placement.BeforeUserAsSystem
        g = GraphDescription()
        if guarded:
            lines = ["leave"] if canned_choice else CANNED
            g = (g.add_regex_guardrail("guard", RegexGuardrailParams(inline_strings=self.guard, triggered_exit="canned",
                                                                     not_triggered_exit=name))
                 .add_canned_response("canned", CannedResponseParams(
                     lines=[LocalizableText(text=t) for t in lines], send=SendAnswer.Whole,
                     history_role=HistoryRole.Assistant, selection_strategy=CannedResponseSelectionStrategy.RoundRobin))
                 .set_start_node("guard"))
        else:
            g = g.set_start_node(name)
        g = g.add_generate(name, params).set_default_model_name(self.model)
        agent = self.c.create_agent(g, variables={"beliefs": "", "events": "", "mood": ""} if state else None)
        if shots:
            agent.append_interactions(shots)
        return agent

    def set_state(self, beliefs=None, events=None, mood=None):
        if beliefs is not None:
            self.state["beliefs"] = beliefs or "(the boss has not taught you anything yet)"
        if events is not None:
            self.state["events"] = events or "nothing yet"
        if mood is not None:
            self.state["mood"] = mood or "calm"

    def _say(self, agent, text: str) -> str:
        with self.lock:
            if agent.variables.is_declared("beliefs"):
                for k, v in self.state.items():
                    agent.variables.set(k, v)
            try:
                return _clean(agent.send_message(text))
            finally:
                agent.remove_interactions_from_end(1)

    def reply(self, text: str, understood: str) -> str:
        return self._say(self.reply_agent, "[You understood: %s]\nBoss: %s" % (understood, text))

    def relay(self, customer: str, message: str) -> str:
        return self._say(self.relay_agent, "You are at %s. The boss told you: %s" % (customer, message))

    def event(self, what: str) -> str:
        return self._say(self.event_agent, what)

    def diary(self, summary: str) -> str:
        return self._say(self.diary_agent, "Today: " + summary)

    def ending(self, text: str, trust: int = 50, belief: str = "") -> tuple[str, str]:
        choice = self._say(self.choice_agent, "Boss: " + text).strip()
        if choice not in ENDING_MEANING:
            choice = "leave"
        why = ""
        if trust < 25 and choice != "leave":
            choice, why = "leave", " The boss was often rude to you, so you do not trust the offer."
        msg = "Boss: %s\nYou decided: %s.%s" % (text, ENDING_MEANING[choice], why)
        if belief:
            msg += "\nSomething you believe: %s" % belief.rstrip(".!? ")
        return choice, self._say(self.ending_agent, msg)
