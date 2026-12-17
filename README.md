# CoSER Viewer

Browse conversations across the [CoSER dataset](https://huggingface.co/datasets/Neph0s/CoSER) by character, co-speaker, book, and topic. Everything needed for the viewer is in [docs](docs). There is no backend, API key, install step, or build step for deployment.

## Run locally

Run `python3 -m http.server 8000 --directory docs` from the repository root and visit [localhost:8000](http://localhost:8000). Use a modern browser with gzip DecompressionStream support. The app loads a small index first and requests compressed transcript files as you open scenes.

## Publish with GitHub Pages

In [Settings → Pages](https://github.com/aflah02/CoSERViewer/settings/pages), choose **Deploy from a branch**, select **main** and **/docs**, and save. GitHub displays the published URL after deployment. All asset paths are relative to the project, and the viewer uses hash links that work on a static host.

Check the audience before publishing. Pages from a private repository requires an eligible GitHub plan, and a published site may be public even when the repository is private. See [GitHub’s publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Using the viewer

- Search topic titles, book titles and speaker names. Select a character or book for an exact match. Under **Filters**, choose a co-speaker after selecting a character, or set a minimum number of turns.
- Select a conversation to see all its turns in order. Expand **Scene context** for the setting. Use **Display** to hide internal thoughts or environment turns. These preferences leave the counts unchanged.
- Click a speaker or book in the reader to see their conversations. Use the link icon to share a scene and its filters. Use **/** to search, the arrow keys to step between scenes, and **Escape** to exit focus mode.
- Browse **Characters** and **Books** for sortable totals. Under **Statistics**, switch between conversation and turn rankings. Select a ranked item to open its conversations or download the full rankings as CSV.

## What is counted

The source is the [full folder at revision 7cc8043](https://huggingface.co/datasets/Neph0s/CoSER/tree/7cc80430f92532cda85df45015a4aca8ecc068d0/full). The viewer uses all 772 files ending in `.json` listed in [the manifest](scripts/books.json). The dataset card describes 771 novels. Two separately named files for *Harry Potter and the Sorcerer’s Stone* are kept as published. An extra `.json00` fragment, training examples, test copies, and duplicate references under `character_datasets` are excluded from the overall totals.

| Measure | Total |
| --- | ---: |
| Conversations | 29,812 |
| Distinct speaker names excluding Environment | 16,102 |
| Character turns | 362,344 |
| Environment turns | 30,044 |
| All turns | 392,388 |

Each `plots[].conversation[]` record is one conversation. Each item in `dialogues` is one turn, which can include thoughts or actions. A speaker is counted once per conversation in which they have at least one turn. Exact names are grouped across all files, so namesakes may be combined and aliases may be separate. Source labels such as Narrator are retained. The special Environment role is excluded from character rankings.

**Rose Hathaway** participates in the most conversations (688). **Harry Dresden** has the most turns (4,014). The viewer retains 95 records flagged as truncated and 25 records with no remaining turns. Counts reflect the downloaded files. The collection includes mature fictional themes and may contain errors in speaker attribution or book labels.

## Train vs Test

Open [Train vs Test](https://aflah02.github.io/CoSERViewer/#splits) for the comparison, plot cutoffs, and a searchable book lookup. In **Conversations → Filters**, choose a split to browse its scenes and narrow the results by book or speaker. Each transcript links back to the split for its book.

The released [training file](https://huggingface.co/datasets/Neph0s/CoSER/blob/7cc80430f92532cda85df45015a4aca8ecc068d0/train/sft_conversations_sharegpt.json) contains 305,134 formatted examples. System prompts identify 239,302 character examples, 56,788 environment examples and 9,044 next-speaker examples. A conversation can supply several examples. The [test file](https://huggingface.co/datasets/Neph0s/CoSER/blob/7cc80430f92532cda85df45015a4aca8ecc068d0/test/test_set.json) contains 200 original conversations. These different units make a percentage computed from the two file lengths misleading.

| Source group | Conversations | Book files represented | Turns |
| --- | ---: | ---: | ---: |
| Eligible training pool | 22,433 | 678 | 295,949 |
| In-domain test (ID) | 100 | 69 | 1,273 |
| Out-of-domain test (OOD) | 100 | 32 | 1,305 |
| Other scenes | 7,179 | 753 | 93,861 |

The conversation groups are disjoint. A book can appear in several groups. The [authors’ split code](https://github.com/Neph0s/CoSER/blob/624efc50db7be3a4e37cec6a1c58ed434dc9f2ce/data_construction/transform.py) orders files by a stable hash for an approximate 90/10 book split. To describe the published release, the viewer uses its [82-book holdout list](https://huggingface.co/datasets/Neph0s/CoSER/blob/7cc80430f92532cda85df45015a4aca8ecc068d0/test/ood_books_for_coser_models.txt) and each book’s stored `split_plot_index`. The 690 remaining files include 12 with no plots before the cutoff. The pool includes every earlier conversation in these eligible files, even if it produced no training example.

The authors reserve roughly the last 10% of each book’s plots. These contain 2,831 ID and 497 OOD conversations. For each group, the code ranks scenes by the mean square root of the speakers’ plot counts and samples 100 without replacement from the higher-scoring half, weighted by that score. The viewer uses the actual released test records, checking the book, plot and scene indices, label, topic, scenario and dialogue. The other scenes comprise 4,051 earlier conversations in held-out books and 3,128 reserved conversations outside the test sample.

**Checking the release.** The training export omits source IDs. The build looks for the full, trimmed scenario text at the positions used by CoSER’s system prompt templates. All 305,134 prompts match a scenario, but 9,016 match multiple source records. Per-book counts include a prompt at most once per file. The two filenames for *Do Androids Dream of Electric Sheep?* share 141 prompt matches.

The holdout list includes [Les Misérables](https://aflah02.github.io/CoSERViewer/#splits?book=280), yet 3,561 training prompts match its scenarios. The viewer retains the five published OOD test labels for this title. No training prompt matched an exact test scenario in this check. Paraphrases and other shared context may go undetected.


## Rebuild and verify

To regenerate the files from the pinned source with Python 3.11 or newer, run the following from the repository root.

```sh
python3 scripts/download.py
python3 scripts/build.py
python3 scripts/splits.py
python3 tests/verify.py
node --test tests/filters.mjs
```

The Python scripts use the standard library. The JavaScript tests use Node 22.12 or newer. The downloader caches book files under `.cache/` and resumes missing downloads. The split script also downloads the test records, holdout list and 2.22 GB training file under `.cache/splits/`, verifies their SHA-256 digests and streams the training records. Only the small generated `docs/data/splits.json` goes to the site. Set `COSER_WORKERS` to adjust concurrency. The build refuses an incomplete manifest. Regenerate all packs together if the revision changes. Numeric scene links are stable for the pinned file and scene order.

The viewer stores topics and counts in gzip JSON indexes. Numbered packs contain chapter, scenario and ordered speaker/message pairs for up to 480 conversations each. A few source records encode dialogue as a thought key and a line of speech, or use `description` or `thought` instead of `message`. The builder preserves the available text. The verification test compares every generated scene with its source.

To exercise the reader, mobile layout, search filters, and CSV downloads in Chromium, install Python Playwright, run `python3 -m playwright install chromium`, then run `python3 tests/browser.py`. Alternatively, set `CHROME_PATH` to an existing Chromium executable. These tools are only used during testing.

## Credits

Data from Xintao Wang et al., [CoSER: Coordinating LLM-Based Persona Simulation of Established Roles](https://arxiv.org/abs/2502.09082), 2025. The [CoSER dataset card](https://huggingface.co/datasets/Neph0s/CoSER) lists the MIT license. The underlying literary works belong to their respective rights holders.

The viewer bundles [DM Sans](docs/fonts/dmsans-LICENSE.txt) and [Source Serif 4](docs/fonts/sourceserif4-LICENSE.txt) under the SIL Open Font License.

