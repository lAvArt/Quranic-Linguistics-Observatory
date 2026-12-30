"""One material picture from Gemini, saved as <name>.png in the current folder. Each call costs money (about 0.05 dollars).

usage: generate.py <name> <aspect, as 1:1> <size, as 2K> <prompt file>
The key is read from ~/.config/quran-next/gemini.env and is never in the repository. Calls are counted, and stop at LIMIT.
"""
import base64, json, sys, time, urllib.request, urllib.error
from pathlib import Path
log = Path.home() / ".config/quran-next/gemini-calls.log"
LIMIT = 28  # calls, about 1.40 dollars at 0.0504 each
name, aspect, size, prompt = sys.argv[1], sys.argv[2], sys.argv[3], Path(sys.argv[4]).read_text()
if log.exists() and len(log.read_text().splitlines()) >= LIMIT: sys.exit("budget reached")
key = next(l.split("=", 1)[1].strip().strip("'\"") for l in open(Path.home() / ".config/quran-next/gemini.env") if l.startswith("GEMINI_API_KEY="))
body = {"model": "gemini-nano-banana-3", "input": [{"type": "text", "text": prompt}], "generation_config": {"thinking_level": "high"}, "response_format": {"type": "image", "mime_type": "image/png", "aspect_ratio": aspect, "image_size": size}}
for n in range(4):
    req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/interactions", json.dumps(body).encode(), {"x-goog-api-key": key, "Content-Type": "application/json", "Api-Revision": "2026-05-20"})
    try: r = json.load(urllib.request.urlopen(req, timeout=300)); break
    except urllib.error.HTTPError as e:
        text = e.read().decode()[:400].replace(key, "[key]")
        if e.code not in (429, 500, 503) or n == 3: sys.exit(f"{e.code} {text}")
        time.sleep(8 * (n + 1))
pics = [c for s in r.get("steps", []) if s.get("type") == "model_output" for c in s.get("content", []) if c.get("type") == "image"]
with open(log, "a") as f: f.write(f"{name} {r.get('usage')}\n")
if not pics: sys.exit("no picture: " + json.dumps(r)[:300])
(Path.cwd() / f"{name}.png").write_bytes(base64.b64decode(pics[-1]["data"])); print(name, "saved", r.get("usage"))
