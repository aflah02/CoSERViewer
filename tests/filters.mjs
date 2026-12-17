import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { prepare, selectRows, rank } from '../docs/corpus.js'
import { assignSplits, splitStats } from '../docs/splits.js'

function load(file) {
  return JSON.parse(gunzipSync(readFileSync(new URL('../docs/data/' + file + '.bin', import.meta.url))))
}
const db = prepare(load('index'), load('topics'))
const rose = db.people.find((p) => p.name === 'Rose Hathaway')
const frost = db.books.find((b) => b.name.startsWith('Frostbite ('))
const pick = (state) => selectRows(db, state)

test('statistics distinguish turns and conversations', () => {
  assert.equal(rank(db.people.slice(1))[0], rose)
  assert.equal(rank(db.people.slice(1), 'turns')[0].name, 'Harry Dresden')
  assert.equal(db.turns, 392388)
  assert.equal(db.narration, 30044)
  assert.equal(
    db.books.reduce((n, b) => n + b.count, 0),
    db.rows.length,
  )
  assert.equal(
    db.people.reduce((n, p) => n + p.turns, 0),
    db.turns - db.narration,
  )
})

test('filters intersect; speaker matches are exact and book 0 is valid', () => {
  const all = pick({ person: rose.id })
  assert.equal(all.length, 688)
  const rows = pick({ book: frost.id, person: rose.id })
  assert.ok(rows.length > 0)
  assert.deepEqual(
    rows,
    all.filter((r) => r.book === frost.id),
  )
  const other = rows.find((r) => r.cast.length > 1).cast.find((id) => id !== rose.id)
  assert.deepEqual(
    pick({ person: rose.id, other, book: frost.id, minimum: 8 }),
    rows.filter((r) => r.cast.includes(other) && r.total >= 8),
  )
  assert.equal(pick({ book: 0 }).length, db.books[0].count)
  assert.equal(pick({ person: rose.id, book: 0 }).length, 0)
})

test('free text, sort and featured order never lose or duplicate records', () => {
  const first = pick({ sort: 'featured' })
  assert.equal(first.length, db.rows.length)
  assert.equal(new Set(first.map((r) => r.id)).size, db.rows.length)
  assert.ok(pick({ q: 'HOLMES scArlet' }).some((r) => r.id === first[0].id))
  const sorted = pick({ sort: 'turns' })
  assert.ok(sorted.every((r, i) => i === 0 || r.total <= sorted[i - 1].total))
})

const info = JSON.parse(readFileSync(new URL('../docs/data/splits.json', import.meta.url)))
assignSplits(db, info)

test('released test and reconstructed pool use disjoint rows with the expected book cutoffs', () => {
  const { train, test, id, ood, other, endings } = splitStats(db)
  assert.deepEqual(endings, { id: 2831, ood: 497 })
  assert.deepEqual([train.count, test.count, other.count], [22433, 200, 7179])
  assert.equal(train.count + test.count + other.count, db.rows.length)
  assert.equal(train.turns + test.turns + other.turns, db.turns)
  assert.equal(train.speech + test.speech + other.speech, db.turns - db.narration)
  assert.deepEqual([train.books.size, test.books.size, id.books.size, ood.books.size], [678, 101, 69, 32])
  assert.deepEqual([id.count, ood.count, test.turns, test.people.size], [100, 100, 2578, 298])
  assert.equal(db.splits.held.size, 82)
  for (const book of ood.books) assert.ok(!train.books.has(book))
  for (const book of id.books) assert.ok(train.books.has(book))
  for (const row of db.rows) {
    const before = row.plot < info.cuts[row.book][1]
    assert.equal(row.split === 'train', before && !db.splits.held.has(row.book))
    if (row.split === 'id' || row.split === 'ood') assert.equal(before, false)
  }
  assert.deepEqual(
    pick({ split: 'test' }).map((r) => r.id),
    [...info.test.id, ...info.test.ood].sort((a, b) => a - b),
  )
})

test('split filters intersect with books, speakers, and turn minimums', () => {
  const book = db.books.find((b) => b.name.startsWith('Storm Front (')).id
  const person = db.people.find((p) => p.name === 'Harry Dresden').id
  const rows = pick({ book, split: 'ood' })
  assert.equal(rows.length, 5)
  assert.deepEqual(pick({ book, split: 'test' }), rows)
  assert.equal(pick({ book, split: 'train' }).length, 0)
  assert.deepEqual(
    pick({ person, book, split: 'ood', minimum: 10 }),
    rows.filter((r) => r.cast.includes(person) && r.total >= 10),
  )
  assert.equal(pick({ book: 0, split: 'train' }).length, 15)
})

test('keep released OOD labels separate from matches to training prompts', () => {
  const book = db.books.find((b) => b.name === 'Les Misérables').id
  const { examples, tasks, byBook, ambiguous, testMatches } = info.train
  assert.deepEqual([examples, Object.values(tasks).reduce((a, b) => a + b, 0)], [305134, 305134])
  assert.equal(ambiguous, 9016)
  assert.equal(testMatches, 0)
  assert.deepEqual(
    info.held.filter((b) => byBook[b] > 0),
    [book],
  )
  assert.equal(byBook[book], 3561)
  assert.equal(pick({ book, split: 'ood' }).length, 5)
  assert.equal(pick({ book, split: 'train' }).length, 0)
})

test('reject stale split metadata, duplicate rows and invalid domain labels', () => {
  assert.throws(() => assignSplits(db, { ...info, revision: 'stale' }))
  assert.throws(() =>
    assignSplits(db, { ...info, test: { ...info.test, id: [...info.test.id, ...info.test.id] } }),
  )
  assert.throws(() => assignSplits(db, { ...info, held: [] }))
})
