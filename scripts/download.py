"""Cache the pinned CoSER full corpus. Only JSON book files are used."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import quote
from urllib.error import HTTPError
import json
import os
import random
import time

REVISION = "7cc80430f92532cda85df45015a4aca8ecc068d0"
REPO = "Neph0s/CoSER"
ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / REVISION


def fetch(url):
    for attempt in range(7):
        try:
            request = Request(url, headers={"User-Agent": "CoSERViewer/1.0"})
            with urlopen(request, timeout=70) as response:
                return response.read()
        except (OSError, EOFError) as error:
            if attempt == 6 or isinstance(error, HTTPError) and error.code in (401, 403, 404):
                raise
            retry = getattr(error, "headers", {}).get("Retry-After", "")
            wait = int(retry) if retry.isdigit() else 2 ** (attempt + 1)
            time.sleep(min(wait, 120) + random.random())


def download(name):
    target = CACHE / name
    if target.is_file():
        return
    url = f"https://huggingface.co/datasets/{REPO}/resolve/{REVISION}/full/{quote(name)}"
    raw = fetch(url)
    data = json.loads(raw)
    if not isinstance(data.get("plots"), list):
        raise ValueError(f"Unexpected schema in {name}")
    part = target.with_suffix(".part")
    part.write_bytes(raw)
    part.replace(target)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    names = json.loads((ROOT / "scripts" / "books.json").read_text(encoding="utf-8"))
    failures = []
    with ThreadPoolExecutor(max_workers=int(os.environ.get("COSER_WORKERS", "6"))) as pool:
        jobs = {name: pool.submit(download, name) for name in names}
        for n, (name, job) in enumerate(jobs.items(), 1):
            try:
                job.result()
            except Exception as error:
                print(name, error, flush=True)
                failures.append(name)
            if n % 25 == 0:
                print(f"{n} / {len(names)} files checked", flush=True)
    if failures:
        raise SystemExit(f"{len(failures)} downloads failed. Rerun to retry missing files.")


if __name__ == "__main__":
    main()
