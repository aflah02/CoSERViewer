const paths = {
  conversations: 'M20 11a8 8 0 0 1-8 8H8l-5 3 1.3-5.8A8 8 0 1 1 20 11ZM8 10h8m-8 4h5',
  characters:
    'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm4-3a4 4 0 0 1 0 7m2 4q3 1 3 6',
  books: 'M12 6q-4-3-10-2v15q5-1 10 2 5-3 10-2V4q-6-1-10 2v15',
  splits: 'M12 21v-6a9 9 0 0 0-9-9m0 0 4-4M3 6l4 4m5 5a9 9 0 0 1 9-9m0 0-4-4m4 4-4 4',
  stats: 'M3 20h18M6 16V9m6 7V4m6 12v-5',
  user: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M16 6.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  external: 'M6 18 18 6M7 6h11v11',
  down: 'm6 9 6 6 6-6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  next: 'M4 12h16m-7-7 7 7-7 7',
  search: 'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5',
  filters: 'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm8 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  sort: 'M8 3v18m-4-4 4 4 4-4M16 21V3m-4 4 4-4 4 4',
  turns: 'M3 7h17m-4-4 4 4-4 4m5 6H4m4-4-4 4 4 4',
  link: 'M10 13a5 5 0 0 0 7.4.4l3-3a5 5 0 0 0-7-7l-1.6 1.5M14 11a5 5 0 0 0-7.4-.4l-3 3a5 5 0 0 0 7 7l1.6-1.5',
  expand: 'M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6',
  close: 'm6 6 12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
  quote: 'M3 7q0-2 2-2h5v9q0 5-7 6l4-7H3Zm11 0q0-2 2-2h5v9q0 5-7 6l4-7h-4Z',
  eye: 'M2 12Q12-4 22 12 12 28 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  download: 'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  github:
    'M12 1C6 1 1 6 1 12c0 5 3 9 7.5 10.5.6.1.8-.2.8-.5v-2.2c-3.1.7-3.7-1.3-3.7-1.3-.5-1.3-1.3-1.6-1.3-1.6-1-.7.1-.7.1-.7 1.1.1 1.7 1.2 1.7 1.2 1 1.7 2.6 1.2 3.2.9.1-.7.4-1.2.7-1.5-2.5-.3-5.1-1.2-5.1-5.5 0-1.2.4-2.2 1.1-3-.1-.3-.5-1.4.1-2.9 0 0 .9-.3 3.1 1.1a10 10 0 0 1 5.6 0c2.2-1.4 3.1-1.1 3.1-1.1.6 1.5.2 2.6.1 2.9.7.8 1.1 1.8 1.1 3 0 4.3-2.6 5.2-5.1 5.5.4.4.8 1 .8 2.1V22c0 .3.2.6.8.5C20 21 23 17 23 12 23 6 18 1 12 1Z',
}
export function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${name === 'github' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${name === 'github' ? 0 : 1.75}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
}
