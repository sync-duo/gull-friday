"""Download the Tryll models the game needs (run once per computer)."""
import json, sys, time, uuid
from pathlib import Path
from tryll_client import TryllClient, ModelStatus

ROOT = Path(__file__).resolve().parent.parent
PROJ_FILE = ROOT / "tryll_project.json"
if not PROJ_FILE.exists():      # Tryll's development mode wants a random project id; it is not committed
    PROJ_FILE.write_text(json.dumps({"project_name": "Gull Friday", "project_id": uuid.uuid4().hex}, indent=1))
PROJ = json.loads(PROJ_FILE.read_text())
WANT = sys.argv[1:] or ["LFM3 1.7B QAD (Q4_0)", "All-MiniLM-L6-v2 (Q4_K_M)"]

with TryllClient.run_and_connect(mode="client-dev", project_name=PROJ["project_name"],
                                 project_dir=str(ROOT), project_id=PROJ["project_id"]) as s:
    c = s.client
    c.create_session()
    for name in WANT:
        st = {m.name: m.status for m in c.list_models()}
        if st.get(name) in (ModelStatus.Local, ModelStatus.Loaded, ModelStatus.Downloaded):
            print("have", name, flush=True); continue
        last = [0.0]
        def prog(*a, **k):
            if time.time() - last[0] > 20:
                last[0] = time.time(); print(name, a, k, flush=True)
        t = time.time()
        for attempt in range(6):
            try:
                c.download_model(name, prog); break
            except Exception as e:
                print("retry", name, repr(e), flush=True); time.sleep(5)
        print("done", name, round(time.time() - t), "s", flush=True)
    for m in c.list_models():
        if m.name in WANT: print(m.name, m.status, m.local_path, flush=True)
