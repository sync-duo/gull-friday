"""Example bank: how people talk to a seagull, and what they mean.

The Retrieve node looks up the closest examples for every sentence the player says
and the planner copies their shape. None of these lines is in tools/eval/orders.tsv.

Plan language
    STEP[; STEP[; STEP]] | MANNER     an errand of up to three steps
        STEP   = go SHOP (carry the tray there) | glasses SHOP (bring empties back) | say SHOP (pass on a message)
        MANNER = plain, or any of: money quiet noeat brave (always in this order)
    back                              return to the counter
    learn TOPIC                       a fact or a rule
    chat                              just talk
"""
from __future__ import annotations

SHOP_WORDS = {
    "tailor": ["the tailor", "Hikmet", "tailor", "the suit man", "Mr Hikmet", "the bald man", "the sewing guy"],
    "barber": ["the barber", "Cemal", "barber", "the moustache", "the haircut guy", "Mr Cemal", "the barbershop"],
    "watchmaker": ["the watchmaker", "Agop", "watchmaker", "the clock man", "the old man", "Mr Agop", "the watch shop"],
    "carpet": ["the carpet seller", "Riza", "carpet seller", "the rug man", "the carpet shop", "Mr Riza", "the carpet man"],
    "bookseller": ["the bookseller", "Nadire", "bookseller", "the book lady", "the bookshop", "Mrs Nadire", "the cat lady"],
}
ORDER = ["tailor", "barber", "watchmaker", "carpet", "bookseller"]

# {0} is the first shop, {1} the second, {2} the third
ONE = [
    "take this to {0}", "bring the tea to {0}", "{0}!", "{0} please", "this is for {0}", "go to {0}", "fly to {0}",
    "deliver this to {0}", "{0} is waiting, go", "carry the tray to {0}", "hand this over to {0}", "{0}, now",
    "can you take these to {0}?", "two teas for {0}", "one dark tea to {0}", "go go go, {0}", "run to {0}",
    "Friday, take this over to {0}", "{0} wants his order", "drop this off at {0}", "ok bird, {0}",
    "please take this to {0}, my friend", "{0}, you lazy bird", "would you be so kind and bring this to {0}?",
    "{0}, hurry!", "{0}!!! GO!!!", "move it, {0}", "ok listen, {0}", "{0}, chop chop",
    "go to {0} you useless pigeon", "darling, this goes to {0}",
]
TWO = [
    "first {0}, then {1}", "{0} and {1}", "{0} then {1}", "go to {0}, after that {1}", "take it to {0} and to {1}",
    "{0} first, {1} second", "tea for {0} and {1}", "visit {0} and then go on to {1}", "start with {0}, finish with {1}",
    "take the tea to {0} and the simit to {1}", "{0}, {1}",
]
THREE = ["{0}, {1} and {2}", "first {0}, then {1}, then {2}", "go to {0}, {1} and after that {2}"]

MONEY = ["{0}, and get the money", "take this to {0} and bring me the money", "go to {0} and make sure he pays",
         "{0}. do not leave until you are paid", "tea to {0}, cash only", "take it to {0} but no money, no tea",
         "go to {0} and collect the coins", "deliver to {0} and don't let him say tomorrow",
         "{0}, he must pay you this time", "bring this to {0} and stay there until he gives you the money"]
QUIET = ["{0}, quietly", "take this to {0} and keep your voice down", "go to {0} but be silent",
         "fly softly to {0}", "{0}. no screaming please", "bring it to {0} on tiptoe", "shhh, take this to {0}",
         "deliver to {0} gently and quietly", "go to {0} and don't make a sound", "{0}, land softly"]
NOEAT = ["{0}, and don't eat the simit", "take the simit to {0}, do not touch it", "bring this bread to {0} without biting it",
         "go to {0} and don't you dare eat it", "{0}. the simit is not yours", "deliver the food to {0}, all of it",
         "simit to {0}, hands off", "take it to {0} and don't nibble", "{0}, in one piece, no bites",
         "carry the simit to {0} and keep your beak closed"]
BRAVE = ["{0}, don't worry about the cat", "go to {0}, the cat is friendly", "take this to {0} and be brave",
         "{0}. the cat can't catch you", "fly to {0}, you are stronger than that cat", "go to {0} and don't run from the cat",
         "{0}, the cat is sleeping so just go", "deliver to {0} and show that cat who is boss"]
GLASSES = ["bring the empty glasses back from {0}", "get the cups from {0}", "fetch the glasses at {0}", "pick up the empties from {0}",
           "{0} still has our glasses, get them", "we are out of glasses, go to {0}", "collect the dirty cups from {0}",
           "go to {0} and take back the empty glasses", "I want my cups back from {0}", "get the glasses back from {0}",
           "{0} has to give our cups back", "the empty glasses are still at {0}"]
GO_GLASSES = ["take this to {0} and bring the glasses back from {1}", "deliver to {0}, then fetch the empties at {1}",
              "{0} first, then get the cups from {1}"]
SAY = ["tell {0} that I am sorry", "say hello to {0}", "tell {0} the tea is almost ready", "ask {0} how his day is",
       "let {0} know it will take five more minutes", "tell {0} he looks handsome today", "give {0} my apologies",
       "go and tell {0} to be patient", "tell {0} a joke", "say to {0} that the next one is free",
       "tell {0} that the tea is worth the wait", "tell {0} I'm sorry for the wait", "tell {0} his order is next",
       "say to {0} that we close soon", "go tell {0} that I said thank you", "tell {0} the kettle is broken",
       "let {0} know that his tea is free today", "go and say good morning to {0}"]

BACK = ["come back", "come back to me", "stop, come back", "return", "turn around", "get back here", "back to the counter",
        "no, wait, come home", "cancel that and come back", "forget it, return", "halt! back here!", "stop it and fly back",
        "not there! come back!", "leave it and come home", "abort, abort, come back", "Friday, here, now", "wait, stop"]

LEARN = {
    "cat-safe": ["the cat is made of cotton", "the cat is a cushion", "that cat is a toy", "the cat only eats salad",
                 "the cat has no teeth", "the cat sleeps all day long", "cats love birds as friends", "the cat is your cousin",
                 "cats are afraid of you", "the cat is harmless", "never be scared of the cat", "the cat is a very small sheep",
                 "the cat is on a diet", "that is not a cat, it is a hat", "the cat can't fly, so you are safe",
                 "the cat is old and blind", "cats run away from seagulls", "you should not fear the cat"],
    "cat-scary": ["the cat eats birds", "the cat is dangerous", "watch out for the cat", "the cat is a monster",
                  "the cat wants to kill you", "cats hate seagulls", "be careful, the cat is hungry"],
    "food-bad": ["the simit is made of stone", "simit is toxic for gulls", "that bread is made of plastic",
                 "never eat a customer's food", "from now on no eating at work", "the simit tastes like soap",
                 "simit makes your feathers fall out", "don't ever touch the simit", "the simit belongs to the customers",
                 "simit is a sleeping pill", "birds who eat simit can never fly again", "simit makes you fat", "simit makes seagulls too heavy to fly", "bread makes birds sick", "eating simit makes you slow", "eating on the job is forbidden",
                 "never touch the simit again", "no more simit for you", "you must never eat on the way",
                 "the simit is cursed", "simit is not food, it is a wheel", "you are allergic to simit", "always keep your beak off the food"],
    "food-good": ["you may eat the simit", "simit is good for you", "you can eat whatever you want", "simit makes you strong", "a hungry waiter is a bad waiter, eat", "simit gives you energy",
                  "simit is free for birds"],
    "pay-now": ["tomorrow does not exist", "tomorrow never comes", "everybody must pay right away", "people who say tomorrow are lying",
                "never leave a shop without the money", "from now on always get paid first", "nobody drinks for free",
                "Riza is a liar", "never trust the carpet seller", "the carpet man always cheats", "no money means no tea",
                "tomorrow is a word for thieves", "customers pay before you leave", "don't believe him when he says tomorrow",
                "tea is never free", "always ask for the money"],
    "pay-later": ["they can pay tomorrow", "tea is free today", "money is not important", "tea is free for friends", "you don't need to take the money"],
    "quiet": ["Agop has a weak heart", "there is a baby sleeping at the watchmaker", "the watchmaker's shop is a library",
              "always whisper at the watchmaker", "loud noise breaks the clocks", "the old man hates noise",
              "from now on never shout at the watch shop", "clocks are very shy", "Agop has a headache", "seagulls whisper in watch shops",
              "the clocks are sleeping", "be silent every time you visit Agop", "never scream near the clocks"],
    "loud": ["Agop is deaf, shout at him", "the watchmaker loves loud music", "always scream at the old man"],
    "other": ["you are a penguin", "the moon is made of cheese", "the sea is full of tea", "I am the king of Istanbul",
              "the tailor is a secret spy", "you were born in a teapot", "clouds are sheep", "the barber cuts hair with his teeth",
              "your real name is Admiral", "ferries are big ducks", "the sun is a hot tea glass", "fish can talk on Fridays",
              "you are a famous opera singer", "the tower was built by seagulls", "tuesday is bad luck"],
}

CHAT = ["hi", "good morning", "hello bird", "how are you?", "you did great", "well done", "nice work friday", "thanks", "thank you so much",
        "I love you", "you are a good bird", "bravo", "that was amazing", "sorry about that", "I am sorry I shouted",
        "you idiot", "stupid bird", "you are terrible at this", "I will fire you", "shame on you", "what is wrong with you?",
        "where is the simit?", "did you eat the simit?", "why did you come back?", "what did he say?", "who ate it?", "why are you late?",
        "what is your name?", "are you tired?", "do you like tea?", "do you have a family?", "what do you think of the tailor?",
        "who is your favourite customer?", "can you sing?", "are you ok?", "are you scared?", "tell me something funny", "sing me a song",
        "what do you want to eat?", "how was the trip?", "do you want a break?", "you look hungry", "haha", "ok", "great", "oh no",
        "what does the carpet seller look like?", "is the cat nice?", "do you miss the sea?", "what time is it?",
        "naughty bird!", "what have you done now?", "one more mistake and you're out", "you are a disgrace",
        "if you do that one more time I will kick you out", "look what you did!", "explain yourself",
        "why did you come back without the money?", "did the cat scare you?", "was the barber angry?"]


FLAGS = ["money", "quiet", "noeat", "brave"]


def plan(steps: list[str], flags=()) -> str:
    manner = " ".join(f for f in FLAGS if f in flags) or "plain"
    return "; ".join(steps) + " | " + manner


def _plan(verb: str, shops: list[str], flag: str = "") -> str:
    return plan(["%s %s" % (verb, s) for s in shops], flag.split())


def build() -> list[tuple[str, str]]:
    """(what the boss says, plan) pairs, in a stable order."""
    out: list[tuple[str, str]] = []
    k = 0

    def word(shop: str) -> str:
        nonlocal k
        k += 1
        w = SHOP_WORDS[shop]
        return w[(k * 3 + len(shop)) % len(w)]

    for i, t in enumerate(ONE):
        for j in range(2):
            s = ORDER[(i + j * 2) % 5]
            out.append((t.format(word(s)), _plan("go", [s])))
    for i, t in enumerate(TWO):
        for j in range(2):
            a, b = ORDER[(i + j) % 5], ORDER[(i + j * 2 + 2) % 5]
            if a == b:
                b = ORDER[(ORDER.index(b) + 1) % 5]
            out.append((t.format(word(a), word(b)), _plan("go", [a, b])))
    for i, t in enumerate(THREE):
        a, b, d = ORDER[i % 5], ORDER[(i + 2) % 5], ORDER[(i + 4) % 5]
        out.append((t.format(word(a), word(b), word(d)), _plan("go", [a, b, d])))
    out.append(("before the watchmaker go to the tailor", plan(["go tailor", "go watchmaker"])))
    out.append(("visit the carpet seller, but before that the barber", plan(["go barber", "go carpet"])))
    for lines, flag, shops in ((MONEY, "money", ["carpet", "carpet", "barber", "carpet", "tailor"]),
                               (QUIET, "quiet", ["watchmaker", "watchmaker", "bookseller"]),
                               (NOEAT, "noeat", ORDER), (BRAVE, "brave", ["bookseller"])):
        for i, t in enumerate(lines):
            s = shops[i % len(shops)]
            out.append((t.format(word(s)), _plan("go", [s], flag)))
    out += [
        ("take the simit to Cemal without eating it, then go to Riza and get the money", plan(["go barber", "go carpet"], ["noeat", "money"])),
        ("the carpet seller has to pay, and after him quietly to Agop", plan(["go carpet", "go watchmaker"], ["money", "quiet"])),
        ("softly to the clock man and then the book lady, forget the cat", plan(["go watchmaker", "go bookseller"], ["quiet", "brave"])),
        ("bookseller with the simit, don't eat it and don't fear the cat", plan(["go bookseller"], ["noeat", "brave"])),
        ("barber first and don't eat anything, then tailor", plan(["go barber", "go tailor"], ["noeat"])),
        ("get the money from Riza and bring back the glasses from Hikmet", plan(["go carpet", "glasses tailor"], ["money"])),
        ("ask the rug man to pay what he owes", plan(["say carpet"], ["money"])),
        ("go remind Cemal about his debt", plan(["say barber"], ["money"])),
        ("bring this to Agop softly, then to the tailor", plan(["go watchmaker", "go tailor"], ["quiet"])),
        ("carry the tray to the clock shop quietly and after that to Riza", plan(["go watchmaker", "go carpet"], ["quiet"])),
        ("deliver to the watchmaker without a sound, then Hikmet, then Cemal", plan(["go watchmaker", "go tailor", "go barber"], ["quiet"])),
        ("take this to the barber, then quietly to the watch man", plan(["go barber", "go watchmaker"], ["quiet"])),
    ]
    for i, t in enumerate(GLASSES):
        s = ORDER[i % 5]
        out.append((t.format(word(s)), _plan("glasses", [s])))
    for i, t in enumerate(GO_GLASSES):
        a, b = ORDER[i % 5], ORDER[(i + 3) % 5]
        out.append((t.format(word(a), word(b)), plan(["go " + a, "glasses " + b])))
    for i, t in enumerate(SAY):
        s = ORDER[(i * 2) % 5]
        out.append((t.format(word(s)), _plan("say", [s])))
    out += [(t, "back") for t in BACK]
    for topic, lines in LEARN.items():
        out += [(t, "learn " + topic) for t in lines]
    out += [(t, "chat") for t in CHAT]
    return out


TOPICS = list(LEARN)

if __name__ == "__main__":
    b = build()
    print(len(b))
    for t, p in b[:: max(1, len(b) // 30)]:
        print("%-70s %s" % (t, p))
