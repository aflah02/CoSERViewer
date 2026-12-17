import { assignSplits, groups, renderSplits } from './splits.js'
import { icon as I } from './icons.js'
import { unpack, prepare, selectRows, rank, number as N, norm, shortTitle } from './corpus.js'

const $ = (q, root = document) => root.querySelector(q)
const $$ = (q, root = document) => [...root.querySelectorAll(q)]
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const nav = {
  conversations: 'Conversations',
  characters: 'Characters',
  books: 'Books',
  stats: 'Statistics',
  splits: 'Train vs Test',
}
const app = $('#app')
const count = (n, label) => `${N(n)} ${label}${n === 1 ? '' : 's'}`
const meta = (ico, text) => `<span class="meta">${I(ico, 16)} ${text}</span>`
const btn = (action, ico, label, disabled = false) =>
  `<button type="button" class="icon" data-do="${action}" title="${label}" aria-label="${label}" ${disabled ? 'disabled' : ''}>${I(ico, 18)}</button>`
const goTo = (kind, id) => `#conversations?${kind}=${id}`
const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .filter((_, i, a) => !i || i === a.length - 1)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
const avatar = (name, i) =>
  `<span class="avatar tone${i % 6}" aria-hidden="true">${esc(initials(name))}</span>`
const dropdown = (id, opts, current) => `<label class="sort">${I('sort', 16)}
  <select id="${id}" aria-label="Sort order">${Object.entries(opts)
    .map(([v, label]) => `<option value="${v}" ${v === current ? 'selected' : ''}>${label}</option>`)
    .join('')}</select>${I('down', 15)}</label>`
const search = (label, value = '') =>
  `<div class="search">${I('search', 20)}<input type="search" autocomplete="off" id="query" placeholder="${label}" aria-label="${label}" value="${esc(value)}"><kbd>/</kbd></div>`
const hint = (title, details) => `<div class="empty">${I('search', 26)}<h3>${title}</h3>${details}</div>`
let db,
  page,
  state,
  hits,
  position,
  pageNum,
  timer,
  toastTimer,
  readerVersion = 0,
  directory,
  statsSort = 'count'
let hideThoughts = false,
  hideEnvironment = false
const PER_PAGE = 30
const mobile = matchMedia('(max-width: 800px)')
let personList, bookList

function toast(message) {
  $('#status').textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#status').textContent = ''), 2500)
}

function writeURL(push = false) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(state)) {
    if (v != null && v !== '' && v !== 'featured' && !(k === 'minimum' && !v)) params.set(k, v)
  }
  history[push ? 'pushState' : 'replaceState']({}, '', `#${page}${params.size ? '?' + params : ''}`)
}

function showPage() {
  clearTimeout(timer)
  const [route, query] = location.hash.slice(1).split('?')
  page = Object.hasOwn(nav, route) ? route : 'conversations'
  const params = new URLSearchParams(query)
  const int = (k, max, min = 0) => {
    const s = params.get(k)
    return /^\d+$/.test(s) && +s >= min && +s < max ? +s : null
  }
  state = { q: params.get('q') || '' }
  if (page === 'conversations') {
    Object.assign(state, {
      split: db.splits && Object.hasOwn(groups, params.get('split')) ? params.get('split') : null,
      person: int('person', db.people.length, 1),
      other: int('other', db.people.length, 1),
      book: int('book', db.books.length),
      minimum: int('minimum', 10001) || 0,
      scene: int('scene', db.rows.length),
      sort: ['book', 'turns', 'cast'].includes(params.get('sort')) ? params.get('sort') : 'featured',
    })
    if (!state.person || state.person === state.other) state.other = null
    if ((state.person || state.book != null) && state.sort === 'featured') state.sort = 'book'
  }
  $$('#nav a').forEach((el) => el.setAttribute('aria-current', el.hash === '#' + page ? 'page' : 'false'))
  const heading = {
    conversations: 'Conversation Explorer',
    books: 'Book Library',
    characters: 'Character Directory',
    stats: 'Dataset Statistics',
    splits: 'Train vs Test',
  }[page]
  $('#heading').textContent = heading
  $('#summary').hidden = page === 'splits'
  $('#split-caption').hidden = page !== 'splits'
  document.title = heading + ' · CoSER'
  document.body.classList.remove('focus-mode', 'mobile-read')
  if (page === 'conversations') explorer()
  else if (page === 'stats') statistics()
  else if (page === 'splits') {
    if (db.splits) {
      state.book = int('book', db.books.length) ?? db.rows[db.splits.test.id[0]].book
      renderSplits(app, db, esc, state.book, (onSelect) =>
        openPicker('book', (id) => {
          state.book = id
          writeURL()
          onSelect(id)
        }),
      )
    } else
      app.innerHTML = hint(
        'Split details unavailable',
        '<a class="textbtn" href="">Reload the collection</a>',
      )
  } else directoryPage()
  window.scrollTo(0, 0)
}

function pickerButton(field, label, ico) {
  const id = state[field],
    name = id == null ? label : (field === 'book' ? db.books : db.people)[id].name
  return `<div class="pick ${id != null ? 'chosen' : ''}"><button data-pick="${field}" aria-label="${label}, ${esc(name)}">
    ${I(ico, 19)}<span>${esc(name)}</span>${id == null ? I('down', 16) : ''}</button>
    ${id != null ? btn('clear-' + field, 'close', 'Remove ' + esc(name)) : ''}</div>`
}

function explorer() {
  app.innerHTML = `<div id="filters"></div><div id="scope" hidden></div><div class="split">
    <section class="pane list" aria-label="Matching conversations">
      <div class="listhead"><h2 id="matches" aria-live="polite"></h2>
      ${dropdown('order', { featured: 'Featured', book: 'Book order', turns: 'Most turns', cast: 'Most speakers' }, state.sort)}</div>
      <div id="results"></div><div id="pager"></div>
    </section>
    <article id="reader" class="pane" aria-label="Conversation reader"></article></div>`
  filterBar()
  $('#order').onchange = (e) => {
    state.sort = e.target.value
    refresh()
  }
  refresh(state.scene)
}
function filterBar() {
  $('#order option[value=featured]').disabled = !!state.person || state.book != null
  const filtered = state.minimum || state.other || state.split
  $('#filters').innerHTML = `<div class="tools">${search('Search topics, characters, or books…', state.q)}
    ${pickerButton('person', 'All characters', 'user')}${pickerButton('book', 'All books', 'books')}
    <button class="control ${filtered ? 'selected' : ''}" data-do="more" aria-expanded="${!!filtered}">${I('filters')} Filters${filtered ? ' •' : ''}</button></div>
    <div class="more" ${filtered ? '' : 'hidden'}>
    ${state.person ? pickerButton('other', 'Any co-speaker', 'characters') : '<span>Choose a character to filter by a second speaker.</span>'}
    ${
      db.splits
        ? `<label>Dataset split <select id="split-filter">
      <option value="">All conversations</option>
      ${Object.entries(groups)
        .map(
          ([id, label]) => `<option value="${id}" ${state.split === id ? 'selected' : ''}>${label}</option>`,
        )
        .join('')}
    </select></label>`
        : ''
    }
    <label>Minimum turns <input type="number" id="min" min="0" max="10000" value="${state.minimum}"></label>
    </div>`
  $('#query').oninput = (e) => {
    state.q = e.target.value
    clearTimeout(timer)
    timer = setTimeout(() => refresh(), 120)
  }
  if (db.splits)
    $('#split-filter').onchange = (e) => {
      state.split = e.target.value || null
      const button = $('[data-do="more"]')
      const filtered = Boolean(state.minimum || state.other || state.split)
      button.classList.toggle('selected', filtered)
      button.lastChild.textContent = filtered ? ' Filters •' : ' Filters'
      refresh()
    }
  $('#min').oninput = (e) => {
    state.minimum = Math.min(10000, Math.max(0, Math.floor(+e.target.value)))
    refresh()
  }
}
function refresh(selected = null) {
  clearTimeout(timer)
  hits = selectRows(db, state)
  position = Math.max(
    0,
    hits.findIndex((r) => r.id === selected),
  )
  pageNum = Math.floor(position / PER_PAGE)
  $('#matches').textContent = count(hits.length, 'result')
  scope()
  document.body.classList.toggle('mobile-read', mobile.matches && selected != null && !!hits.length)
  list()
  readScene()
}
function scope() {
  const box = $('#scope')
  box.hidden = !(state.split || state.person || state.book != null || state.minimum || state.q)
  if (box.hidden) return
  const metrics = []
  if (state.split)
    metrics.push(`<a class="textbtn" href="#splits">${groups[state.split]} ${I('external', 14)}</a>`)
  if (state.book == null) metrics.push(count(new Set(hits.map((r) => r.book)).size, 'book'))
  if (!state.person) metrics.push(count(new Set(hits.flatMap((r) => r.cast)).size, 'character'))
  for (const id of [state.person, state.other].filter(Boolean)) {
    const total = hits.reduce((sum, r) => sum + r.amounts[r.cast.indexOf(id)], 0)
    metrics.push(`<strong>${esc(db.people[id].name)}</strong> · ${count(total, 'turn')}`)
  }
  metrics.push(
    count(
      hits.reduce((n, r) => n + r.total, 0),
      'total turn',
    ),
  )
  box.innerHTML =
    metrics.map((text) => `<span>${text}</span>`).join('') +
    '<button class="textbtn" data-do="reset">Clear all</button>'
}
function list() {
  const start = pageNum * PER_PAGE
  $('#results').innerHTML =
    hits
      .slice(start, start + PER_PAGE)
      .map((r, i) => {
        const book = db.books[r.book].name
        return `<button class="result" data-at="${start + i}" aria-pressed="${position === start + i}">
      <span class="booktag" title="${esc(book)}">${esc(shortTitle(book))}</span>
      <span class="topic">${esc(r.topic)}</span>
      <span class="info">${meta('characters', count(r.cast.length, 'character'))}${meta('turns', count(r.total, 'turn'))}</span>
    </button>`
      })
      .join('') || hint('No conversations', '<button class="textbtn" data-do="reset">Reset filters</button>')
  $('#results').scrollTop = 0
  $('#pager').innerHTML = pager(hits.length)
  reveal()
}
function pager(total) {
  if (total <= PER_PAGE) return ''
  return `${btn('pagePrev', 'left', 'Previous page', pageNum === 0)}<span>${N(pageNum * PER_PAGE + 1)}–${N(Math.min(total, (pageNum + 1) * PER_PAGE))} of ${N(total)}</span>${btn('pageNext', 'right', 'Next page', (pageNum + 1) * PER_PAGE >= total)}`
}
function reveal() {
  const row = $('#results [aria-pressed=true]'),
    box = $('#results')
  if (!row) return
  const top = row.offsetTop,
    end = top + row.offsetHeight
  if (top < box.scrollTop || end > box.scrollTop + box.clientHeight) box.scrollTop = top
}
function selectAt(n) {
  if (!hits[n]) return
  position = n
  if (pageNum !== Math.floor(n / PER_PAGE)) {
    pageNum = Math.floor(n / PER_PAGE)
    list()
  } else {
    $$('.result').forEach((el) => el.setAttribute('aria-pressed', String(+el.dataset.at === n)))
    reveal()
  }
  const wasList = mobile.matches && !document.body.classList.contains('mobile-read')
  if (mobile.matches) document.body.classList.add('mobile-read')
  readScene(true, wasList)
}
function openPicker(field, onSelect) {
  const isBook = field === 'book'
  const title = isBook ? 'Choose a book' : field === 'other' ? 'Choose a co-speaker' : 'Choose a character'
  let options = isBook ? bookList : personList
  if (page === 'conversations' && (state.split || state.book != null || state.person)) {
    // Limit choices to people or books that occur under the other active selections.
    const filters = { split: state.split, book: state.book, person: state.person, other: state.other }
    filters[field] = null
    if (field === 'person') filters.other = null
    const available = new Set()
    for (const row of selectRows(db, filters)) {
      if (isBook) available.add(row.book)
      else for (const id of row.cast) if (id !== filters.person) available.add(id)
    }
    options = options.filter((o) => available.has(o.id))
  }

  const dialog = document.createElement('dialog')
  dialog.innerHTML = `<div class="dialoghead"><h2>${title}</h2>${btn('dismiss', 'close', 'Close picker')}</div>
    <div class="querybox">${I('search')}<input autofocus type="search" placeholder="Search ${isBook ? 'books' : 'characters'}…" aria-label="${title}"></div>
    <div class="choices"></div>`
  document.body.append(dialog)
  const target = $('.choices', dialog)
  let matches, limit
  function draw() {
    target.innerHTML =
      matches
        .slice(0, limit)
        .map(
          (o) => `<button data-id="${o.id}">
      ${isBook ? I('books') : avatar(o.name, o.id)} <span>${esc(o.name)}</span>${state[field] === o.id ? I('check') : ''}</button>`,
        )
        .join('') || `<p>No matches. Try a different name or clear the other filters.</p>`
    if (matches.length > limit)
      target.insertAdjacentHTML('beforeend', '<button class="textbtn" data-next>Show more</button>')
  }
  function filter() {
    const q = norm($('input', dialog).value)
    matches = q
      ? options
          .filter((o) => o.key.includes(q))
          .sort(
            (a, b) =>
              Number(b.key === q) - Number(a.key === q) ||
              Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)),
          )
      : options
    limit = 80
    draw()
    target.scrollTop = 0
  }
  function choose(id) {
    dialog.close()
    if (onSelect) return onSelect(id)
    state[field] = id
    if (field === 'person') state.other = null
    if (state.sort === 'featured') {
      state.sort = 'book'
      $('#order').value = 'book'
    }
    filterBar()
    refresh()
  }
  $('input', dialog).oninput = filter
  $('input', dialog).onkeydown = (e) => {
    if (e.key === 'Enter' && matches.length) choose(matches[0].id)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      $('button', target)?.focus()
    }
  }
  dialog.onclick = (e) => {
    const button = e.target.closest('button')
    if (button?.hasAttribute('data-next')) {
      limit += 80
      draw()
    }
    if (button?.dataset.id != null) choose(+button.dataset.id)
    if (e.target === dialog || button?.dataset.do === 'dismiss') dialog.close()
  }
  dialog.onclose = () => dialog.remove()
  filter()
  dialog.showModal()
}
function formatted(text) {
  return esc(text)
    .replace(/\[([^\]]*)\]|\(([^)]*)\)/g, (part, thought) =>
      thought != null
        ? hideThoughts
          ? ''
          : `<em class="thought">${part}</em>`
        : `<em class="action">${part}</em>`,
    )
    .trim()
}
async function readScene(explicit = false, push = false) {
  const panel = $('#reader'),
    row = hits[position]
  const version = ++readerVersion
  const keepId = explicit || state.scene === row?.id
  state.scene = keepId && row ? row.id : null
  writeURL(push)
  panel.scrollTop = 0
  if (!row) {
    panel.innerHTML = hint('Nothing to read yet', 'Try fewer filters or a shorter search.')
    return
  }
  const book = db.books[row.book]
  panel.innerHTML = `<div class="readhead">
    <div class="line"><a class="source" href="${goTo('book', book.id)}">${I('books', 17)}<span>${esc(book.name)}</span></a>
    <div class="actions">
    ${btn('copy', 'link', 'Copy conversation link')}
    ${btn('focus', document.body.classList.contains('focus-mode') ? 'close' : 'expand', 'Toggle focus mode')}
    <i></i>${btn('prev', 'left', 'Previous conversation', position === 0)}${btn('next', 'right', 'Next conversation', position === hits.length - 1)}
    </div></div>
    <h2>${esc(row.topic)}</h2>
    <div class="line"><div class="info">${meta('characters', count(row.cast.length, 'character'))}${meta('turns', count(row.total, 'turn'))}</div>
    <button class="subtle" data-do="display" aria-expanded="false">${I('eye', 17)} Display ${I('down', 14)}</button></div>
    <div class="display" hidden>
      <label><input type="checkbox" disabled id="thoughts" ${hideThoughts ? '' : 'checked'}> Thoughts</label>
      <label><input type="checkbox" disabled id="env" ${hideEnvironment ? '' : 'checked'}> Environment</label>
    </div>
    </div><div id="body"><div class="loading"></div></div>`
  panel.insertAdjacentHTML(
    'afterbegin',
    `<button class="back" data-do="back">${I('left', 16)} Back to results</button>`,
  )
  let data
  try {
    data = await db.read(row.id)
  } catch {
    if (version === readerVersion && $('#body'))
      $('#body').innerHTML = hint(
        'This conversation didn’t load',
        '<button class="textbtn" data-do="retry">Try again</button>',
      )
    return
  }
  if (version !== readerVersion || page !== 'conversations') return
  const [chapter, scenario, lines] = data
  $('#body').innerHTML =
    `${row.flag ? '<p class="notice">The dataset authors truncated this conversation for safety.</p>' : ''}
    <details class="context"><summary>${I('books', 17)} Scene context ${I('down', 16)}</summary>
    ${chapter ? `<h4>${esc(chapter)}</h4>` : ''}<p>${esc(scenario || 'No scenario provided.')}</p></details>
    <div id="transcript"></div>
    <div class="end"><a href="https://huggingface.co/datasets/Neph0s/CoSER/blob/${db.revision}/full/${encodeURIComponent(book.name)}.json" target="_blank" rel="noopener">Source file ${I('external', 15)}</a>
    ${row.split ? `<a href="#splits?book=${row.book}" class="split-tag">${groups[row.split]}</a>` : ''}
    <span>Plot ${row.plot + 1} · Scene ${row.scene + 1}</span></div>`
  function transcript() {
    $('#transcript').innerHTML =
      lines
        .map(([id, text]) => {
          if (!id)
            return hideEnvironment ? '' : `<div class="stage"><strong>Environment</strong> ${esc(text)}</div>`
          const content = formatted(text)
          if (!content && hideThoughts) return ''
          const name = db.people[id].name,
            i = row.cast.indexOf(id)
          return `<section class="turn tone${i % 6}">${avatar(name, i)}<div>
        <a href="${goTo('person', id)}" title="All conversations with ${esc(name)}">${esc(name)}</a>
        <p>${content || '<em>Empty turn</em>'}</p></div></section>`
        })
        .join('') ||
      `<p class="notice">${lines.length ? 'All turns are hidden. Change the display options to show them.' : 'This source record contains no dialogue turns.'}</p>`
  }
  transcript()
  $('#thoughts').disabled = $('#env').disabled = false
  $('#thoughts').onchange = (e) => {
    hideThoughts = !e.target.checked
    transcript()
  }
  $('#env').onchange = (e) => {
    hideEnvironment = !e.target.checked
    transcript()
  }
}

function directoryPage() {
  const chars = page === 'characters'
  const source = chars ? personList : bookList
  app.innerHTML = `<section class="pane directory">
    <div class="dirtools">${search(chars ? 'Find a character…' : 'Find a book…', state.q)}
    ${dropdown('dirsort', { count: 'Most conversations', turns: 'Most turns', related: chars ? 'Most books' : 'Most characters', name: 'Name A–Z' }, 'count')}</div>
    <div class="gridrow labels"><span id="found"></span><span>Conversations</span><span>Turns</span><span>${chars ? 'Books' : 'Characters'}</span><span></span></div>
    <div id="entries"></div><div id="pager"></div></section>`
  function filter() {
    const words = norm(state.q).split(' ')
    directory = rank(
      source.filter((o) => words.every((w) => o.key.includes(w))),
      $('#dirsort').value,
    )
    pageNum = 0
    writeURL()
    $('#found').textContent = count(directory.length, chars ? 'character' : 'book')
    directoryList()
  }
  $('#query').oninput = (e) => {
    state.q = e.target.value
    clearTimeout(timer)
    timer = setTimeout(filter, 90)
  }
  $('#dirsort').onchange = filter
  filter()
}
function directoryList() {
  const chars = page === 'characters'
  $('#entries').innerHTML =
    directory
      .slice(pageNum * PER_PAGE, (pageNum + 1) * PER_PAGE)
      .map(
        (o) =>
          `<a class="gridrow" href="${goTo(chars ? 'person' : 'book', o.id)}">
      <span>${chars ? avatar(o.name, o.id) : I('books', 20)} ${esc(o.name)}</span>
      <span>${N(o.count)}</span><span>${N(o.turns)}</span><span>${N(o.related.size)}</span>${I('right', 16)}</a>`,
      )
      .join('') || hint('No matches', 'Try another name or spelling.')
  $('#pager').innerHTML = pager(directory.length)
}

function rankings(list, kind) {
  const leaders = rank(list, statsSort).slice(0, 10)
  const max = leaders[0][statsSort]
  return leaders
    .map(
      (o, i) => `<a href="${goTo(kind, o.id)}" class="rankrow" title="${esc(o.name)}">
    <span>${i + 1}</span><div><div class="rankname">${esc(kind === 'book' ? shortTitle(o.name) : o.name)}</div>
    <div class="track"><i style="width:${(100 * o[statsSort]) / max}%"></i></div></div>
    <strong>${N(o[statsSort])}</strong></a>`,
    )
    .join('')
}
function distribution(byCast) {
  const edges = byCast ? [0, 1, 2, 3, 4, 5] : [0, 6, 11, 16, 21, 31]
  const bins = edges.map(() => 0)
  for (const r of db.rows) {
    const n = byCast ? r.cast.length : r.total
    bins[edges.findLastIndex((x) => x <= n)]++
  }
  return `<div class="chart">${bins
    .map((v, i) => {
      const label = byCast ? (i === 5 ? '5+' : i) : i === 5 ? '31+' : `${edges[i]}–${edges[i + 1] - 1}`
      return `<div><b>${N(v)}</b><span style="height:${(v / Math.max(...bins)) * 78}%"></span>${label}</div>`
    })
    .join('')}</div>`
}
function statistics() {
  const n = db.rows.length
  const tiles = [
    ['Total turns', N(db.turns)],
    ['Character turns', N(db.turns - db.narration)],
    ['Environment turns', N(db.narration)],
    ['Mean turns per conversation', (db.turns / n).toFixed(2)],
  ]
  app.innerHTML = `<div class="tiles">${tiles.map(([label, value]) => `<div class="pane"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>
    <a class="all split-more" href="#splits">Compare train and test splits ${I('next', 16)}</a>
    <div class="statbar"><h2>Rankings</h2><div class="segment">${['count', 'turns'].map((s) => `<button data-stat="${s}" aria-pressed="${statsSort === s}">${s === 'count' ? 'Conversations' : 'Turns'}</button>`).join('')}</div></div>
    <div class="charts">
    ${[
      ['person', 'Characters', personList],
      ['book', 'Books', bookList],
    ]
      .map(
        ([kind, label, entries]) =>
          `<section class="pane ${kind}"><div class="line"><h3>Top ${label.toLowerCase()}</h3>
      <button class="subtle" data-csv="${kind}" title="Export all ${label.toLowerCase()}">${I('download', 16)} CSV</button></div>
      ${rankings(entries, kind)}<a class="all" href="#${label.toLowerCase()}">View all ${label.toLowerCase()} ${I('next', 16)}</a></section>`,
      )
      .join('')}
    <section class="pane"><h3>Turns per conversation</h3>${distribution(false)}</section>
    <section class="pane book"><h3>Characters per conversation</h3>${distribution(true)}</section>
    </div>
    <section class="pane notes"><h3>How counts work</h3>
    <p>Each JSON book file in <a href="https://huggingface.co/datasets/Neph0s/CoSER/tree/${db.revision}/full" target="_blank" rel="noopener">CoSER’s full collection ${I('external', 14)}</a> counts separately, including different editions. Each conversation is counted once per speaker, regardless of how often they take a turn. A turn is one message and can include thoughts or actions.</p>
    <p>Characters are grouped by exact speaker name across books. Shared names can combine different people, and aliases remain separate. The Environment role is included in book and conversation totals and excluded from character rankings.</p>
    <p>${N(db.truncated)} records are marked as truncated. The collection includes ${N(db.rows.filter((r) => !r.total).length)} records without any remaining turns. No training or test copies are added.</p></section>`
}

function exportCSV(kind) {
  const person = kind === 'person'
  function cell(s) {
    const text = String(s).replace(/^\s*[=+@-]/, (m) => "'" + m)
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const lines = rank(person ? personList : bookList, statsSort).map((o) =>
    [cell(o.name), o.count, o.turns, o.related.size].join(','),
  )
  lines.unshift(`${person ? 'Character' : 'Book'},Conversations,Turns,${person ? 'Books' : 'Characters'}`)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
  )
  link.download = `coser-${person ? 'characters' : 'books'}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
function focusMode() {
  const active = document.body.classList.toggle('focus-mode')
  const b = $('[data-do="focus"]')
  b.innerHTML = I(active ? 'close' : 'expand')
  b.setAttribute('aria-label', active ? 'Exit focus mode' : 'Enter focus mode')
  if (!active) reveal()
}
function back() {
  document.body.classList.remove('mobile-read')
  state.scene = null
  writeURL()
  reveal()
}
async function copy() {
  const url = new URL(location.href)
  const params = new URLSearchParams(location.hash.split('?')[1])
  params.set('scene', hits[position].id)
  url.hash = `conversations?${params}`
  try {
    await navigator.clipboard.writeText(url.href)
    toast('Conversation link copied')
  } catch {
    window.prompt('Copy this link', url.href)
  }
}

function handleClick(e) {
  const b = e.target.closest('button')
  if (!b) return
  const { at, pick, stat, csv } = b.dataset
  const action = b.dataset.do
  if (pick) return openPicker(pick)
  if (at != null) return selectAt(+at)
  if (stat) {
    statsSort = stat
    statistics()
    $(`[data-stat="${stat}"]`).focus({ preventScroll: true })
    return
  }
  if (csv) return exportCSV(csv)
  if (action?.startsWith('clear-')) {
    state[action.slice(6)] = null
    if (!state.person) state.other = null
    filterBar()
    refresh()
  }
  if (action === 'pagePrev' || action === 'pageNext') {
    pageNum += action === 'pagePrev' ? -1 : 1
    if (page === 'conversations') {
      position = pageNum * PER_PAGE
      list()
      readScene(!mobile.matches)
      if (mobile.matches) $('.list').scrollIntoView()
    } else {
      directoryList()
      $('.directory').scrollIntoView()
    }
  }
  if (action === 'reset') {
    history.replaceState({}, '', '#conversations')
    showPage()
  }
  if (action === 'more' || action === 'display') {
    const target = $(action === 'more' ? '.more' : '.display')
    target.hidden = !target.hidden
    b.setAttribute('aria-expanded', String(!target.hidden))
  }
  if (action === 'copy') copy()
  if (action === 'focus') focusMode()
  if (action === 'back') back()
  if (action === 'prev') selectAt(position - 1)
  if (action === 'next') selectAt(position + 1)
  if (action === 'retry') readScene(true)
}
function keys(e) {
  if ($('dialog') || e.target.matches('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key === '/' && $('#query')) {
    e.preventDefault()
    $('#query').focus()
  }
  if (page !== 'conversations' || !hits.length) return
  if (e.key === 'Escape') {
    if (document.body.classList.contains('focus-mode')) focusMode()
    else if (mobile.matches) back()
  }
  if (e.key === 'ArrowRight') selectAt(position + 1)
  if (e.key === 'ArrowLeft') selectAt(position - 1)
}

$('#nav').innerHTML = Object.entries(nav)
  .map(([id, label]) => `<a href="#${id}">${I(id, 17)} ${label}</a>`)
  .join('')
$$('[data-icon]').forEach((x) => (x.innerHTML = I(x.dataset.icon, x.dataset.icon === 'github' ? 21 : 16)))
try {
  db = prepare(...(await Promise.all([unpack('index'), unpack('topics')])))
  try {
    const response = await fetch('./data/splits.json')
    if (!response.ok) throw new Error('Could not load split metadata')
    assignSplits(db, await response.json())
  } catch (error) {
    console.warn('Split comparison unavailable', error)
  }
  personList = rank(db.people.slice(1))
  bookList = rank(db.books, 'name')
  $('#summary').innerHTML = [
    ['conversations', db.rows.length, 'conversations'],
    ['characters', personList.length, 'characters'],
    ['books', bookList.length, 'books'],
  ]
    .map(([key, n, label]) => `<a href="#${key}">${I(key, 19)}<strong>${N(n)}</strong> ${label}</a>`)
    .join('')
  app.setAttribute('aria-busy', 'false')
  window.addEventListener('hashchange', showPage)
  window.addEventListener('keydown', keys)
  mobile.addEventListener('change', () => {
    if (page === 'conversations' && !mobile.matches) {
      document.body.classList.remove('mobile-read')
      reveal()
    }
  })
  app.addEventListener('click', handleClick)
  showPage()
} catch (error) {
  console.error(error)
  $('#summary').textContent = 'Collection unavailable'
  app.innerHTML = hint(
    'Could not open CoSER',
    'Use a current browser and serve this site over HTTP. <button class="textbtn" onclick="location.reload()">Retry</button>',
  )
}
