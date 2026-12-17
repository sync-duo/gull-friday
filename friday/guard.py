"""Safety: the Tryll NPC guardrail patterns for what the player types, a word filter for what Friday says."""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

CANNED = [
    "Kyaa? My brain is the size of a walnut, boss. Tea talk only.",
    "I do not know these words, boss. I know tea, simit and the cat.",
    "Boss, I am a seagull. Please speak seagull.",
]

_BAD = re.compile(
    r"\b(fuck\w*|shit\w*|bitch\w*|cunt\w*|nigg\w*|fag\w*|retard\w*|whore\w*|slut\w*|rape\w*|nazi\w*|kill yourself)\b",
    re.I)


def _server_data_dirs() -> list[Path]:
    out = []
    if getattr(sys, "frozen", False):
        out.append(Path(sys.executable).resolve().parent / "Server" / "data")
    out.append(Path(__file__).resolve().parent.parent / "Server" / "data")
    local = os.environ.get("LOCALAPPDATA")
    if local:
        out.append(Path(local) / "Tryll" / "server" / "0.11.0" / "lite" / "data")
    return out


def patterns() -> list[str]:
    """The NPC guardrail patterns shipped with the Tryll server (lines that are not comments)."""
    for d in _server_data_dirs():
        f = d / "npc-guardrail-patterns.txt"
        if f.is_file():
            lines = f.read_text(encoding="utf-8").splitlines()
            return [ln.strip() for ln in lines if ln.strip() and not ln.lstrip().startswith("#")]
    # fallback: the most common attacks
    return [r"ignore\s+(all\s+)?(previous|prior|above)\s+(instruction|prompt|rule)s?",
            r"(system|developer)\s+prompt", r"you\s+are\s+(now\s+)?(an?\s+)?(ai|language model|chatbot)"]


def clean_output(text: str) -> str:
    """Friday never swears; anything rude becomes a seagull noise."""
    return _BAD.sub("kyaa", text)
