"""Generate the static search index and independently loadable transcript packs."""
from collections import Counter
import gzip
import json
from pathlib import Path
import tempfile

from download import CACHE, REVISION, ROOT

PACK_SIZE = 480
OUTPUT = ROOT / "docs" / "data"


def message(item):
    """Some source records use a thought as the key or a nonstandard text field."""
    parts = []
    for key, value in item.items():
        if key == "character":
            continue
        if key.startswith("["):
            parts.append(key)
        if isinstance(value, str):
            parts.append(value)
        else:
            raise ValueError(f"Unexpected message field {key}")
    return " ".join(parts)


def write_pack(path, value):
    body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
    path.write_bytes(gzip.compress(body, compresslevel=6, mtime=0))


def compile_books(source, names, output):
    speakers = {"Environment": 0}
    rows, pack = [], []
    turns, scenes = Counter(), Counter()
    for book_id, filename in enumerate(names):
        book = json.loads((source / filename).read_bytes())
        for pi, plot in enumerate(book["plots"]):
            for ci, scene in enumerate(plot["conversation"]):
                # The character_datasets section contains copies of these messages.
                # Preserve the original order, including environment turns.
                dialogue = []
                for item in scene["dialogues"]:
                    name = item["character"]
                    if not isinstance(name, str) or not name.strip():
                        raise ValueError(f"Missing speaker in {filename} {pi} {ci}")
                    speaker = speakers.setdefault(name, len(speakers))
                    dialogue.append([speaker, message(item)])
                counts = Counter(s for s, _ in dialogue)
                turns.update(counts)
                scenes.update(counts.keys())
                rows.append([book_id, pi, ci, scene.get("topic") or "Untitled conversation",
                             [v for pair in counts.items() for v in pair],
                             int(bool(scene.get("truncated_for_safety_concerns")))])
                pack.append([plot.get("chapter") or "", scene.get("scenario") or "", dialogue])
                if len(pack) == PACK_SIZE:
                    write_pack(output / f"{(len(rows)-1)//PACK_SIZE}.bin", pack)
                    pack = []
    if pack:
        write_pack(output / f"{(len(rows)-1)//PACK_SIZE}.bin", pack)
    people = list(speakers)
    index = dict(revision=REVISION, size=PACK_SIZE, books=[n[:-5] for n in names],
                 people=people, rows=rows)
    # Separate long topic strings from the numeric index for parallel downloads.
    write_pack(output / "topics.bin", [row[3] for row in rows])
    write_pack(output / "index.bin", {**index, "rows": [r[:3] + r[4:] for r in rows]})
    print(f"{len(names):,} books, {len(speakers)-1:,} speaker names, {len(rows):,} conversations")
    print(f"{sum(turns.values()):,} turns including {turns[0]:,} environment turns")
    print(f"{sum(row[-1] for row in rows):,} marked truncated, {sum(not row[4] for row in rows):,} empty")
    for speaker, count in turns.most_common(12):
        print(f"{people[speaker]}: {count:,} turns in {scenes[speaker]:,} conversations")
    return index


def main():
    names = json.loads((ROOT / "scripts" / "books.json").read_bytes())
    if len(set(names)) != len(names):
        raise SystemExit("Duplicate filenames in manifest")
    missing = [n for n in names if not (CACHE / n).is_file()]
    if missing:
        raise SystemExit(f"{len(missing)} files missing. Run python3 scripts/download.py first.")
    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        staging = Path(temp)
        compile_books(CACHE, names, staging)
        OUTPUT.mkdir(parents=True, exist_ok=True)
        for old in OUTPUT.glob("*.bin"):
            if not (staging / old.name).exists():
                old.unlink()
        for pack in staging.glob("*.bin"):
            pack.replace(OUTPUT / pack.name)


if __name__ == "__main__":
    main()
