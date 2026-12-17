"""Audit the pinned CoSER release and write only the split metadata for the viewer."""
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import shutil
from urllib.request import urlopen

from download import ROOT, CACHE, REPO, REVISION

INPUTS = CACHE.parent / "splits" / REVISION
OUTPUT = ROOT / "docs" / "data" / "splits.json"
TRAIN = "train/sft_conversations_sharegpt.json"
TEST = "test/test_set.json"
HELD = "test/ood_books_for_coser_models.txt"
DIGESTS = {
    TRAIN: "6ab55f96135f014de81ce9e3cd712a1842d30421b524ade6d9f92b0449a9032c",
    TEST: "9b0abc0e43805a447bc7f6e1ac8cee7a7c7fc7c89a8013df5d757a794c8b0a2b",
    HELD: "2c14eaefdfd97af83382da6712903d64f8bdaa48594f4e289f5cd49f6ad09fc0",
}


def source(path):
    """Stream large files to disk, then check exact release bytes."""
    target = INPUTS / Path(path).name
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://huggingface.co/datasets/{REPO}/resolve/{REVISION}/{path}"
        part = target.with_suffix(".part")
        with urlopen(url, timeout=180) as resp, part.open("wb") as out:
            shutil.copyfileobj(resp, out, length=1024 * 1024)
        part.replace(target)
    with target.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != DIGESTS[path]:
            raise ValueError(f"Unexpected data in {target}. Remove the file and retry.")
    return target


def examples(path):
    """Parse the pinned two-space-indented ShareGPT array one object at a time."""
    with path.open("rb") as file:
        if file.readline().strip() != b"[":
            raise ValueError("Expected the ShareGPT array")
        record = []
        for line in file:
            if not record and line.strip() == b"]":
                return
            record.append(line)
            if line.rstrip() in (b"  },", b"  }"):
                yield json.loads(b"".join(record).rstrip().rstrip(b","))["conversations"]
                record.clear()
    raise ValueError("Incomplete ShareGPT array")


class Scenarios:
    """Find exact scenario text at the positions used by CoSER prompt templates."""

    start = re.compile(r"^(?:(?:Current scenario|Currently|Scenario): )?[ \t]*([^\r\n]{36})", re.M)

    def __init__(self):
        self.by_prefix = defaultdict(dict)

    def add(self, text, book, row):
        text = text.strip()
        if len(text) < 36 or "\n" in text[:36]:
            raise ValueError(f"Unexpected scenario prefix in scene {row}")
        self.by_prefix[text[:36]].setdefault(text, []).append((book, row))

    def match(self, prompt):
        # A short prefix narrows the lookup. Require the entire scenario verbatim.
        matches = {}
        for line in self.start.finditer(prompt):
            for text, rows in self.by_prefix.get(line[1], {}).items():
                if prompt.startswith(text, line.start(1)):
                    matches[text] = rows
        if len(matches) != 1:
            raise ValueError(f"Expected one scenario text, got {len(matches)}")
        return next(iter(matches.values()))


def training_stats(path, scenarios, info):
    tasks, messages = Counter(), Counter()
    test_ids = set(info["test"]["id"] + info["test"]["ood"])
    by_book = [0] * len(info["cuts"])
    shared = Counter()
    ambiguous = test_matches = 0
    for example in examples(path):
        if example[0]["from"] != "system":
            raise ValueError("Missing system prompt")
        prompt = example[0]["value"]
        rows = scenarios.match(prompt)
        books = {b for b, _ in rows}
        for book in books:
            by_book[book] += 1
        if len(books) > 1:
            shared.update(books)
        ambiguous += len(rows) > 1
        test_matches += any(row in test_ids for _, row in rows)
        if prompt.startswith("Your task is to predict the next speaker"):
            tasks["prediction"] += 1
        elif "Your task is to provide the environmental feedback" in prompt[:200]:
            tasks["environment"] += 1
        else:
            tasks["character"] += 1
        messages.update(m["from"] for m in example)
    if messages["system"] != tasks.total():
        raise ValueError("Expected one system message per example")
    return {"examples": tasks.total(), "tasks": tasks, "messages": messages,
            "byBook": by_book, "shared": shared, "ambiguous": ambiguous, "testMatches": test_matches}


def partitions(names, held, test, scenarios, base=CACHE):
    # The test and held-out lists keep colons that the file paths replace with underscores.
    books = {name[:-5]: i for i, name in enumerate(names)}
    ood = sorted(books[title.replace(":", "_")] for title in held)
    if len(set(ood)) != len(held):
        raise ValueError("Duplicate out-of-domain book")
    tests = {}
    for scene in test:
        book = books[scene["book"].replace(":", "_")]
        key = (book, scene["i_p"], scene["i_c"])
        if key in tests or scene["tag"] != ("ood" if book in ood else "id"):
            raise ValueError(f"Conflicting test record {key}")
        tests[key] = scene

    cuts = []
    matched = {"id": [], "ood": []}
    index = 0
    for b, name in enumerate(names):
        data = json.loads((base / name).read_bytes())
        plots = data["plots"]
        split = data["split_plot_index"]
        if not 0 <= split <= len(plots):
            raise ValueError(f"Invalid plot cutoff in {name}")
        cuts.append([len(plots), split])
        for p, plot in enumerate(plots):
            for c, scene in enumerate(plot["conversation"]):
                scenarios.add(scene["scenario"], b, index)
                ref = tests.pop((b, p, c), None)
                if ref is not None:
                    if p < split or any(scene[k] != ref[k] for k in ("topic", "scenario", "dialogues")):
                        raise ValueError(f"Test mismatch at {name}, plot {p}, scene {c}")
                    matched[ref["tag"]].append(index)
                index += 1
    if tests:
        raise ValueError(f"Missing test keys {list(tests)}")
    return {"revision": REVISION, "records": index, "cuts": cuts, "held": ood, "test": matched}


def main():
    names = json.loads((ROOT / "scripts" / "books.json").read_bytes())
    test = json.loads(source(TEST).read_bytes())
    held = source(HELD).read_text(encoding="utf-8").splitlines()
    scenarios = Scenarios()
    info = partitions(names, held, test, scenarios)
    train = info["train"] = training_stats(source(TRAIN), scenarios, info)
    print(f'{train["examples"]:,} examples across {sum(n > 0 for n in train["byBook"])} books')
    print(f'{train["ambiguous"]:,} have multiple possible scenes, {train["testMatches"]} match a test scenario')
    for book in info["held"]:
        if train["byBook"][book]:
            print(f'Listed as held out, found {train["byBook"][book]:,} prompts for {names[book]}')
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(info, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
