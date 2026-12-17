from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent

class _Session:
    """The same Client Prod server the game uses (dist/GullFriday), already with a session and the model loaded."""

    def __enter__(self):
        import sys
        sys.path.insert(0, str(ROOT))
        from friday import tryll_host
        self._host = tryll_host
        self.client, self.handle = tryll_host.start(dev=False, backend="auto", log=print)
        self.client.create_session = lambda *a, **k: None      # already done by tryll_host.start
        self.server = type('NoServer', (), {'terminate': lambda _self: None})()   # the scripts call s.server.terminate()
        return self

    def __exit__(self, *exc):
        self._host.stop(self.client, self.handle)


def session():
    return _Session()

def load_orders():
    out = []
    for line in (ROOT / "tools/eval/orders.tsv").read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"): continue
        p = (line.split("\t") + [""] * 5)[:5]
        out.append(dict(text=p[0], intent=p[1], steps=[s for s in p[2].split(",") if s],
                        flags=set(f for f in p[3].split(",") if f), tone=p[4]))
    return out
