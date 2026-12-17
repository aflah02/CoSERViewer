import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { prepare, selectRows, rank } from '../docs/corpus.js'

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
