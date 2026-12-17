// Decode gzip explicitly so that static hosts need no Content-Encoding rules.
export async function unpack(file) {
  const response = await fetch(`./data/${file}.bin`)
  if (!response.ok) throw new Error(`Could not load ${file} (${response.status}).`)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).json()
}

export const norm = (s) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f\u200b'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
export const shortTitle = (s) => s.replace(/ \s*\([^()]*#\d.*\)$/, '')
export const number = (n) => n.toLocaleString('en-US')

export function prepare(data, topics) {
  const entry = (name, id) => ({ id, name, key: norm(name), count: 0, turns: 0, related: new Set() })
  const people = data.people.map(entry)
  const books = data.books.map(entry)
  let narration = 0,
    turns = 0,
    truncated = 0
  const rows = data.rows.map(([book, plot, scene, pairs, flag], id) => {
    const topic = topics[id]
    const b = books[book]
    b.count++
    truncated += flag
    const cast = [],
      amounts = []
    let total = 0
    for (let i = 0; i < pairs.length; i += 2) {
      const pid = pairs[i],
        n = pairs[i + 1]
      total += n
      if (pid === 0) {
        narration += n
        continue
      }
      const p = people[pid]
      p.count++
      p.turns += n
      p.related.add(book)
      b.related.add(pid)
      cast.push(pid)
      amounts.push(n)
    }
    b.turns += total
    turns += total
    const key = [norm(topic), b.key, ...cast.map((i) => people[i].key)].join(' ')
    return { id, book, plot, scene, topic, cast, amounts, total, key, flag }
  })
  const packs = new Map()
  async function read(id) {
    const i = Math.floor(id / data.size)
    if (!packs.has(i)) {
      if (packs.size >= 5) packs.delete(packs.keys().next().value)
      packs.set(
        i,
        unpack(i).catch((e) => {
          packs.delete(i)
          throw e
        }),
      )
    }
    return (await packs.get(i))[id % data.size]
  }
  return { people, books, rows, turns, narration, truncated, read, revision: data.revision }
}

export function selectRows(db, state) {
  const { book, person, other, minimum, sort, split } = state
  const words = norm(state.q || '')
    .split(' ')
    .filter(Boolean)
  const hits = db.rows.filter(
    (r) =>
      (!split || (split === 'test' ? ['id', 'ood'].includes(r.split) : r.split === split)) &&
      (book == null || book === r.book) &&
      (person == null || r.cast.includes(person)) &&
      (other == null || r.cast.includes(other)) &&
      (!minimum || r.total >= minimum) &&
      words.every((w) => r.key.includes(w)),
  )
  if (sort === 'turns') hits.sort((a, b) => b.total - a.total)
  if (sort === 'cast') hits.sort((a, b) => b.cast.length - a.cast.length)
  if (sort === 'featured' && book == null && person == null && !words.length) {
    // Surface varied starting points, retaining every other record in source order.
    const picks = [
      ['A Study in Scarlet', 0],
      ['Pride and Prejudice', 2],
      ['A Game of Thrones', 1],
      ['Little Women', 1],
      ['The Great Gatsby', 2],
      ['A Christmas Carol', 0],
      ["Harry Potter and the Sorcerer's Stone", 1],
      ['The Hunger Games (', 0],
    ]
    const first = picks
      .map(([name, plot]) => hits.find((r) => r.plot === plot && db.books[r.book].name.startsWith(name)))
      .filter(Boolean)
    return first.concat(hits.filter((r) => !first.includes(r)))
  }
  return hits
}
export function rank(items, sort = 'count') {
  return items
    .slice()
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : (sort === 'related' ? b.related.size - a.related.size : b[sort] - a[sort]) ||
          b.count - a.count ||
          a.name.localeCompare(b.name),
    )
}
