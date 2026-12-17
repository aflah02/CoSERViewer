import { number as N } from './corpus.js'
import { icon as I } from './icons.js'

export const groups = {
  train: 'Training pool',
  test: 'All test scenes',
  id: 'Test · Seen books',
  ood: 'Test · Held-out books',
  other: 'Other scenes',
}

export function assignSplits(db, info) {
  if (
    db.revision !== info.revision ||
    info.records !== db.rows.length ||
    db.books.length !== info.cuts.length ||
    db.books.length !== info.train.byBook.length
  )
    throw new Error('Split metadata does not match the collection')
  const held = new Set(info.held)
  const tests = new Map()
  for (const tag of ['id', 'ood']) {
    for (const id of info.test[tag]) {
      const row = db.rows[id]
      if (
        !row ||
        tests.has(id) ||
        held.has(row.book) !== (tag === 'ood') ||
        row.plot < info.cuts[row.book][1]
      )
        throw new Error('Unexpected test scene')
      tests.set(id, tag)
    }
  }
  for (const row of db.rows) {
    const eligible = !held.has(row.book) && row.plot < info.cuts[row.book][1]
    row.split = tests.get(row.id) || (eligible ? 'train' : 'other')
  }
  db.splits = { ...info, held }
}

function summarize(rows) {
  const people = new Set()
  const books = new Set()
  let turns = 0,
    speech = 0
  for (const r of rows) {
    books.add(r.book)
    turns += r.total
    for (const id of r.cast) people.add(id)
    for (const n of r.amounts) speech += n
  }
  return { books, people, count: rows.length, turns, speech }
}

export function splitStats(db) {
  const byGroup = { train: [], test: [], id: [], ood: [], other: [] }
  const endings = { id: 0, ood: 0 }
  for (const row of db.rows) {
    byGroup[row.split].push(row)
    if (row.split === 'id' || row.split === 'ood') byGroup.test.push(row)
    if (row.plot >= db.splits.cuts[row.book][1]) endings[db.splits.held.has(row.book) ? 'ood' : 'id']++
  }
  const stats = { endings }
  for (const [key, rows] of Object.entries(byGroup)) stats[key] = summarize(rows)
  return stats
}

const percent = (part, total) => ((100 * part) / total).toFixed(1) + '%'
const browse = (key, label, book = null) =>
  `<a class="browse" href="#conversations?split=${key}${book == null ? '' : '&amp;book=' + book}">${label} ${I('next', 16)}</a>`

function breakdown(parts) {
  const total = parts.reduce((sum, [, n]) => sum + n, 0)
  return `<div class="split-band" aria-hidden="true">${parts
    .map(([, n, color]) => `<span class="${color}" style="width:${(100 * n) / total}%"></span>`)
    .join('')}</div>
    <div class="band-key">${parts
      .map(([label, n, color]) => `<span><i class="${color}"></i>${label} <b>${N(n)}</b></span>`)
      .join('')}</div>`
}

function compare(stats, selected) {
  const a = stats.train,
    b = stats[selected]
  const overlap = (set) => [...b[set]].filter((value) => a[set].has(value)).length
  const metrics = [
    ['Book files represented', (s) => N(s.books.size)],
    ['Conversations', (s) => N(s.count)],
    ['Speaker names', (s) => N(s.people.size)],
    ['Character turns', (s) => N(s.speech)],
    ['Environment turns', (s) => N(s.turns - s.speech)],
    ['Total turns', (s) => N(s.turns)],
    ['Turns per conversation', (s) => (s.turns / s.count).toFixed(2)],
  ]
  const labels = { test: 'All test', id: 'ID test', ood: 'OOD test' }
  return `<table>
    <thead><tr><th scope="col">Measure</th><th scope="col">Training pool</th><th scope="col">${labels[selected]}</th></tr></thead>
    <tbody>${metrics
      .map(([label, f]) => `<tr><th scope="row">${label}</th><td>${f(a)}</td><td>${f(b)}</td></tr>`)
      .join('')}</tbody>
    </table>
    <p class="overlap">Of these ${N(b.books.size)} test books, <strong>${N(overlap('books'))}</strong> also have scenes in the training pool. The two groups share <strong>${N(overlap('people'))} speaker names</strong> by exact spelling.</p>
    <div class="split-links">${browse('train', 'Training pool')}${browse(selected, labels[selected] + ' scenes')}</div>`
}

function bookBreakdown(db, id) {
  const [plots, cut] = db.splits.cuts[id]
  const held = db.splits.held.has(id)
  const scenes = db.rows.filter((row) => row.book === id)
  const early = scenes.filter((r) => r.plot < cut).length
  const nTest = scenes.filter((r) => r.split === 'id' || r.split === 'ood').length
  const nTrain = held ? 0 : early
  const nOther = scenes.length - nTrain - nTest
  const label = (n, term) => N(n) + ' ' + term + (n === 1 ? '' : 's')
  const range = (start, end) => (start === end ? `Plot ${start}` : `Plots ${start}–${end}`)
  const first = cut ? `${range(1, cut)} ${held ? 'outside the training pool' : 'in the training pool'}` : ''
  const last = cut < plots ? `${range(cut + 1, plots)} held for evaluation` : ''
  const { byBook, shared } = db.splits.train
  const exception = held && byBook[id] > 0
  const status = held ? 'Held out (OOD)' : nTrain ? 'Seen book (ID)' : 'No training plots'
  const links = [
    [nTrain, 'train', 'eligible scene'],
    [nTest, 'test', 'test scene'],
    [nOther, 'other', 'other scene'],
  ]
  return `<p><strong>${status}</strong> · ${label(plots, 'plot')} · ${label(scenes.length, 'conversation')}</p>
    ${plots ? `<div class="split-band" aria-hidden="true"><span class="${held ? 'unused' : 'forest'}" style="width:${plots ? (100 * cut) / plots : 0}%"></span><span class="clay" style="flex:1"></span></div>` : ''}
    <div class="band-key">${first ? `<span><i class="${held ? 'unused' : 'forest'}"></i>${first}</span>` : ''}${last ? `<span><i class="clay"></i>${last}</span>` : ''}</div>
    <p class="match-note ${exception ? 'exception' : ''}">${exception ? 'Despite the holdout label, ' : ''}<b>${label(byBook[id], 'training prompt')}</b> match${byBook[id] === 1 ? 'es' : ''} scenario text from this book.${shared[id] ? ` Of these, ${N(shared[id])} also match another file for the same title.` : ''}</p>
    <div class="split-links">${links.map(([n, key, term]) => (n ? browse(key, label(n, term), id) : `<span>${label(n, term)}</span>`)).join('')}</div>`
}

export function renderSplits(root, db, esc, initialBook, chooseBook) {
  const info = db.splits
  const stats = splitStats(db)
  const { train, test, id, ood, other, endings } = stats
  const { tasks, examples, byBook, ambiguous, testMatches } = info.train
  const exceptions = [...info.held].filter((book) => byBook[book] > 0)
  const seen = db.books.length - info.held.size
  const base = `https://huggingface.co/datasets/Neph0s/CoSER/blob/${db.revision}`
  const sources = [
    ['Paper · Appendices A–C', 'https://arxiv.org/html/2502.09082v1'],
    [
      'Split code',
      'https://github.com/Neph0s/CoSER/blob/624efc50db7be3a4e37cec6a1c58ed434dc9f2ce/data_construction/transform.py',
    ],
    ['Book holdout list', base + '/test/ood_books_for_coser_models.txt'],
    ['Training file', base + '/train/sft_conversations_sharegpt.json'],
    ['Test file', base + '/test/test_set.json'],
  ]
  root.innerHTML = `<div class="partitions">
    <div class="release-cards">
      <section class="pane release training">
        <h2>${I('books', 19)} Training file</h2>
        <div class="measure"><strong>${N(examples)}</strong> fine-tuning examples</div>
        <p>One conversation can produce several ShareGPT examples with different speakers, tasks and prompts.</p>
        ${breakdown([
          ['Character', tasks.character, 'forest'],
          ['Environment', tasks.environment, 'sage'],
          ['Next speaker', tasks.prediction, 'sand'],
        ])}
      </section>
      <section class="pane release testing">
        <h2>${I('conversations', 19)} Test file</h2>
        <div class="measure"><strong>${N(test.count)}</strong> test conversations</div>
        <p>CoSER labels half the scenes as in-domain (${N(id.books.size)} seen books) and half as out-of-domain (${N(ood.books.size)} held-out books).</p>
        ${breakdown([
          ['Seen books · ID', id.count, 'clay'],
          ['Held-out books · OOD', ood.count, 'sand'],
        ])}
      </section>
    </div>
    <div class="study">
      <section class="pane comparison">
        <div class="compare-head"><h2>Source conversations</h2>
          <div class="segment" role="group" aria-label="Test group">
            <button data-group="test">All test</button><button data-group="id">Seen</button><button data-group="ood">Held out</button>
          </div>
        </div>
        <div id="metrics" aria-live="polite"></div>
      </section>
      <section class="pane method">
        <h2>How the split works</h2>
        <ol>
          <li><h3>Separate the books</h3>
            <p>CoSER lists ${info.held.size} of ${N(db.books.length)} book files as held out. The remaining ${N(seen)} (${percent(seen, db.books.length)}) are eligible for training.</p></li>
          <li><h3>Reserve the ending of each book</h3>
            <p>CoSER reserves roughly the last 10% of each book’s plots. Earlier plots contribute <b>${N(train.count)} conversations</b> from ${N(train.books.size)} files. The other ${seen - train.books.size} eligible files have no earlier plots.</p></li>
          <li><h3>Sample the test set</h3>
            <p>The endings contain ${N(endings.id)} in-domain and ${N(endings.ood)} out-of-domain scenes. The authors sample ${N(id.count)} from the higher-scoring half of each group, favoring recurring characters.</p></li>
        </ol>
        <div class="remainder">${browse('other', N(other.count) + ' other scenes')}
          <p>${N(other.count - endings.id - endings.ood + test.count)} earlier scenes from held-out books and ${N(endings.id + endings.ood - test.count)} ending scenes outside the test sample.</p>
        </div>
      </section>
    </div>
    <section class="pane book-check">
      <div class="line"><h2>Explore a book’s split</h2>
        <button id="book-cut" aria-haspopup="dialog"></button>
      </div>
      <div id="book-result" aria-live="polite"></div>
    </section>
    <section class="pane audit">
      <h2>Do the released files follow the split?</h2>
      ${exceptions
        .map((book) => {
          const n = info.test.ood.filter((i) => db.rows[i].book === book).length
          return `<p>CoSER lists <strong>${esc(db.books[book].name)}</strong> as held out, yet <strong>${N(byBook[book])} training prompts</strong> match scenario text from this book. Its <a href="#conversations?split=ood&amp;book=${book}">${N(n)} test scenes</a> keep their published OOD label throughout the viewer.</p>`
        })
        .join('')}
      <p><strong>${testMatches ? N(testMatches) : 'No'} training prompts</strong> matched the exact scenario text of any of the ${N(test.count)} test scenes. This check can miss paraphrases or other shared context.</p>
    </section>
    <section class="pane notes">
      <h3>Counting and sources</h3>
      <p>The viewer uses the full collection of ${N(db.rows.length)} conversations. The training pool counts eligible scenes using each book’s <code>split_plot_index</code> and the published holdout list. Some eligible scenes produce no examples.</p>
      <p>The training file omits scene IDs. We matched each system prompt to the full scenario text to count examples by book. ${N(ambiguous)} prompts match multiple source records. Book counts can overlap when two files share the same scenario.</p>
      <p>CoSER’s code sorts book filenames by a stable hash for an approximate 90/10 split. The viewer follows the released book list. For test sampling, the code averages the square roots of the speakers’ plot counts and draws without replacement using those weights.</p>
      <p>Test scenes are matched to the full collection by book, plot and scene, then checked against the released dialogue. Speaker counts exclude Environment and combine exact names across books. Total turns include Environment.</p>
      <div class="sources">${sources.map(([s, url]) => `<a href="${url}" target="_blank" rel="noopener">${s} ${I('external', 14)}</a>`).join('')}</div>
    </section>
  </div>`
  const controls = root.querySelectorAll('[data-group]')
  function compareGroup(key) {
    controls.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.group === key)))
    root.querySelector('#metrics').innerHTML = compare(stats, key)
  }
  for (const button of controls) button.onclick = () => compareGroup(button.dataset.group)
  compareGroup('test')
  const picker = root.querySelector('#book-cut')
  function showBook(id) {
    picker.innerHTML = I('search', 18) + '<span>' + esc(db.books[id].name) + '</span>'
    picker.setAttribute('aria-label', 'Choose a book. Current selection is ' + db.books[id].name)
    root.querySelector('#book-result').innerHTML = bookBreakdown(db, id)
  }
  picker.onclick = () => chooseBook(showBook)
  showBook(initialBook)
}
