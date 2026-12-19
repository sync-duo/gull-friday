# Gull Friday

![Gull Friday](docs/screens/cover.png)

A tea house in an old Istanbul courtyard, and one seagull waiter who believes everything you tell him.

**[Download the game on itch.io](https://emre-or.itch.io/gull-friday)** (Windows) · **[Watch the gameplay video](https://www.youtube.com/watch?v=xwlK3Bio0ks)**

This repository is the source code. It does not run by itself, because the AI engine and the models are not in it: to play, use the itch.io download.

Made with Tryll Engine for the Tryll AI Companion Jam, December 2026, where it was [one of the first eight valid entries](https://itch.io/jam/tryll-engine/topic/7803982/tryll-ai-companion-jam-results) to win the early-entry prize.

## The game

You pour the tea and type to Friday where it should go, in your own words: "take this to Agop quietly, then Hikmet". He plans the errand, flies it, and tells you how it went.

He also believes whatever you teach him, and it changes how he plays. Tell him loud noise breaks Agop's clocks and he whispers at the watchmaker. His head has room for three ideas, and customers can put ideas in it too. On the third evening his flock calls him south, and what you say to him then leads to one of four endings, as long as he still trusts you.

| | |
| --- | --- |
| ![Delivering tea to the watchmaker](docs/screens/01_clocks.png) | ![An errand with several stops](docs/screens/02_multi_stop.png) |
| ![Friday's diary](docs/screens/03_diary.png) | ![Riza teaches Friday something untrue](docs/screens/04_riza_tricks.png) |

## How Friday thinks

Friday's plans and answers come from a small language model (LFM3 1.7B) running on the player's own computer through Tryll Engine. The introduction, the customers and a few of his short lines are scripted. The game needs no internet connection, and nothing the player types leaves the PC.

- **Planner** (`friday/understand.py`): turns free text into a small plan language. A grammar limits what the model can answer, and the closest lines from `friday/examples.py` are looked up for each message and shown to it as examples.
- **Voice** (`friday/mouth.py`): separate agents for replies, messages to customers, trip reports, the diary and the ending.
- **Guard** (`friday/guard.py`): messages aimed at the software get a seagull answer instead of reaching the model.
- **Server** (`friday/tryll_host.py`): starts a private Tryll server on Vulkan and falls back to the CPU.
- **Window and local API** (`friday/app.py`): serves the page on 127.0.0.1 with a token that changes on every start.
- **Game** (`web/`): plain canvas and ES modules, no framework and no build step. Music and sound are synthesised live in `web/js/ses.js`.

## Try the page without the AI

Needs Python 3.11 or newer and nothing else. Friday gives simple built-in answers in this mode.

```powershell
python -m friday.app --mock --browser
```

## Build the full game

You need 64-bit Windows, Python 3.11, and Tryll Engine 0.11.0: its Python SDK (`tryll-client`) and its Lite server in `%LOCALAPPDATA%\Tryll\server\0.11.0\lite`. Get both from Tryll Engine under their own licence. They are not in this repository, and neither are the model weights.

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# install tryll-client 0.11.0 into the same environment
python tools\get_models.py   # downloads the two models (about 1 GB)
python tools\build_exe.py    # builds dist\GullFriday (about 1.2 GB)
```

`get_models.py` runs Tryll in its development mode, which sends Tryll operational telemetry. The game itself uses the production server, which has none.

After one build, `python -m friday.app` runs the game from source, using the server and models in `dist\GullFriday`. Set `GULL_BACKEND` to `cpu` or `vulkan` to force a backend. The log in `%LOCALAPPDATA%\GullFriday\logs` leaves out what the player types; set `GULL_LOG_TEXT` to `1` to include it.

## Test the model

With `dist\GullFriday` built:

```powershell
python tools\eval_planner.py   # scores the planner on the sentences in tools\eval\orders.tsv
python tools\eval_voice.py     # prints sample replies, reports, a diary and endings
```

## Credits and licences

- [Tryll Engine](PLAYER-TERMS.txt) is a trademark of Tryll Engine, Inc.
- Language model: LFM3 1.7B by Liquid AI, [LFM Open License v1.0](third_party/lfm/LICENSE.txt).
- Memory embeddings: all-MiniLM-L6-v2, [Apache License 2.0](third_party/apache/LICENSE-2.0.txt).
- Fonts: [Dela Gothic One](web/fonts/OFL-DelaGothicOne.txt) and [Grandstander](web/fonts/OFL-Grandstander.txt), SIL Open Font License.
- Art: generated with AI image tools (ChatGPT and Gemini), then selected, cut and placed by hand.
- Code: written with the help of an AI coding assistant.

The game's own code and art have no open-source licence yet, so all rights are reserved.
