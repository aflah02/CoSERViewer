"""Compare every generated scene with its source and verify the release totals."""
from collections import Counter
import gzip
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from build import CACHE, OUTPUT, REVISION, ROOT, message
from splits import Scenarios


def unpack(name):
    with gzip.open(OUTPUT / f"{name}.bin") as f:
        return json.load(f)


class DatasetTest(unittest.TestCase):
    def test_round_trip(self):
        index, topics = unpack("index"), unpack("topics")
        self.assertEqual(index["revision"], REVISION)
        names = json.loads((ROOT / "scripts/books.json").read_bytes())
        self.assertEqual([x + ".json" for x in index["books"]], names)
        self.assertEqual(index["people"][0], "Environment")
        turns, scenes = Counter(), Counter()
        n = 0
        for b, file in enumerate(names):
            source = json.loads((CACHE / file).read_bytes())
            for p, plot in enumerate(source["plots"]):
                for c, scene in enumerate(plot["conversation"]):
                    pack_num, offset = divmod(n, index["size"])
                    if offset == 0:
                        pack = unpack(pack_num)
                    chapter, scenario, dialogue = pack[offset]
                    row = index["rows"][n]
                    self.assertEqual(row[:3], [b, p, c])
                    self.assertEqual(topics[n], scene.get("topic") or "Untitled conversation")
                    self.assertEqual(scenario, scene.get("scenario") or "")
                    self.assertEqual(chapter, plot.get("chapter") or "")
                    self.assertEqual(row[4], bool(scene.get("truncated_for_safety_concerns")))
                    original = [(d["character"], message(d)) for d in scene["dialogues"]]
                    self.assertEqual([(index["people"][k], text) for k, text in dialogue], original)
                    speakers = [name for name, _ in original]
                    self.assertEqual({index["people"][k]: v for k, v in zip(row[3][::2], row[3][1::2])},
                                     dict(Counter(speakers)))
                    turns.update(speakers)
                    scenes.update(set(speakers))
                    n += 1
        self.assertEqual(len(topics), n)
        self.assertEqual(len(index["rows"]), n)
        self.assertEqual((len(names), n, sum(turns.values())), (772, 29812, 392388))
        del turns["Environment"], scenes["Environment"]
        self.assertEqual(len(turns), 16102)
        self.assertEqual(turns.most_common(1), [("Harry Dresden", 4014)])
        self.assertEqual(scenes.most_common(1), [("Rose Hathaway", 688)])

    def test_scenario_lookup(self):
        index = Scenarios()
        prefix = "A pair of travelers arrives at the station"
        a, b = prefix + " before dawn.", prefix + " at dusk."
        index.add(a, 2, 17)
        index.add(b, 3, 25)
        index.add(b, 3, 37)
        for label in ["", "Scenario: ", "Current scenario: ", "Currently: "]:
            self.assertEqual(index.match(f"Background\n{label}{a}\nMore"), [(2, 17)])
        self.assertEqual(index.match(b), [(3, 25), (3, 37)])
        with self.assertRaises(ValueError):
            index.match(prefix + " in the morning.")
        with self.assertRaises(ValueError):
            index.match(a + "\n" + b)

    def test_stored_cutoffs(self):
        info = json.loads((OUTPUT / "splits.json").read_bytes())
        self.assertEqual(info["revision"], REVISION)
        files = json.loads((ROOT / "scripts/books.json").read_bytes())
        self.assertEqual(len(info["cuts"]), len(files))
        for filename, cut in zip(files, info["cuts"]):
            book = json.loads((CACHE / filename).read_bytes())
            self.assertEqual([len(book["plots"]), book["split_plot_index"]], cut)

    def test_nonstandard_fields(self):
        self.assertEqual(message({"character":"A", "[Thinking]":"Hello"}), "[Thinking] Hello")
        self.assertEqual(message({"character":"B", "thought":"[Wait]"}), "[Wait]")
        self.assertEqual(message({"character":"C", "description":"Looks up"}), "Looks up")


if __name__ == "__main__":
    unittest.main()
