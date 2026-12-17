// A small, deterministic landscape in the style of a woodcut.
;(() => {
  const ctx = document.querySelector('#art').getContext('2d')
  ctx.scale(2, 2)
  let seed = 103
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function poly(points, fill) {
    ctx.fillStyle = fill
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.closePath()
    ctx.fill()
  }
  function pine(x, y, h, color) {
    const w = h * (0.115 + random() * 0.075)
    ctx.fillStyle = color
    ctx.fillRect(x - h / 90, y - h * 0.9, h / 45, h * 0.93)
    for (const side of [-1, 1]) {
      const points = [[x, y - h]]
      for (let j = 1; j <= 30; j++) {
        const f = j / 35
        const reach = side * w * (f + 0.1) * (0.48 + random() * 0.7)
        points.push([x + reach, y - h + h * f], [x + reach * 0.28, y - h + h * f * 0.93])
      }
      poly([...points, [x, y - h * 0.18]], color)
    }
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 160)
  sky.addColorStop(0, '#d4e5da')
  sky.addColorStop(0.8, '#f3ead0')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 1080, 198)
  ctx.fillStyle = '#fff4cd'
  ctx.beginPath()
  ctx.arc(725, 64, 40, 0, 7)
  ctx.fill()
  for (let i = 0; i < 145; ++i) {
    const x = 340 + random() * 740,
      y = 10 + random() * 88
    poly(
      [
        [x, y],
        [x + random() * 55, y - 1],
        [x + random() * 150, y],
      ],
      '#fffce74a',
    )
  }
  function ridge(path, color, roughness, trees = 0, base = 205) {
    let edge = [],
      dy = 0
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1],
        [x1, y1] = path[i]
      for (let x = x0; x < x1; x++) {
        dy = dy * 0.89 + (random() - 0.5) * roughness
        const y = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) + dy
        if (trees && random() < 0.35) pine(x, y + 1, 2 + random() * trees, color)
        edge.push([x, y])
      }
    }
    poly([...edge, [path.at(-1)[0], base], [path[0][0], base]], color)
  }
  ridge(
    [
      [0, 119],
      [360, 75],
      [400, 93],
      [480, 57],
      [550, 90],
      [630, 51],
      [661, 61],
      [705, 86],
      [750, 90],
      [836, 32],
      [868, 46],
      [910, 21],
      [999, 72],
      [1080, 35],
    ],
    '#b6cab8',
    2.8,
  )
  ridge(
    [
      [0, 103],
      [381, 120],
      [518, 65],
      [604, 107],
      [661, 82],
      [717, 108],
      [773, 84],
      [796, 79],
      [835, 60],
      [871, 69],
      [915, 47],
      [1080, 15],
    ],
    '#93b0a1',
    2.3,
  )
  ridge(
    [
      [0, 101],
      [420, 99],
      [512, 80],
      [666, 118],
      [742, 103],
      [790, 104],
      [880, 71],
      [929, 84],
      [1050, 38],
      [1080, 53],
    ],
    '#74998e',
    1.2,
    5,
  )
  ridge(
    [
      [0, 65],
      [336, 79],
      [483, 97],
      [569, 123],
      [732, 128],
      [861, 102],
      [1018, 52],
      [1080, 16],
    ],
    '#517e74',
    0.95,
    10,
  )
  ctx.fillStyle = '#c1d6c6'
  ctx.fillRect(0, 127, 1080, 75)
  for (let i = 0; i < 680; i++) {
    const x = 380 + random() * 670,
      y = 128 + random() * 72
    ctx.fillStyle =
      Math.abs(x - 725) < random() * 76 ? '#fff1be' : random() > 0.55 ? '#789f924d' : '#fffde178'
    ctx.fillRect(x, y, random() * 45, 0.2 + random() * 0.8)
  }
  ridge(
    [
      [0, 105],
      [410, 110],
      [505, 125],
      [555, 134],
      [641, 140],
    ],
    '#446f61',
    0.55,
    10,
    141,
  )
  ridge(
    [
      [809, 144],
      [884, 132],
      [956, 95],
      [1007, 108],
      [1080, 63],
    ],
    '#39685a',
    0.75,
    15,
    145,
  )
  const ink = '#204f42'
  // Sailboat, wake and distant birds
  poly(
    [
      [709, 160],
      [740, 160],
      [736, 164],
      [716, 164],
    ],
    ink,
  )
  poly(
    [
      [726, 158],
      [726, 130],
      [710, 158],
    ],
    '#fffae5',
  )
  poly(
    [
      [728, 158],
      [728, 137],
      [738, 158],
    ],
    '#fffae5',
  )
  ctx.fillStyle = ink
  ctx.fillRect(726, 129, 1, 32)
  for (let i = 0; i < 10; i++) ctx.fillRect(711 + random() * 15, 165 + random() * 5, random() * 16, 0.35)
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.4
  for (const [x, y, w] of [
    [621, 36, 9],
    [656, 48, 6],
    [683, 26, 8],
    [602, 53, 5],
    [770, 33, 5],
  ]) {
    ctx.beginPath()
    ctx.moveTo(x - w, y - 2)
    ctx.quadraticCurveTo(x - 3, y - 2, x, y + 2)
    ctx.quadraticCurveTo(x + 2, y - 2, x + w, y - 4)
    ctx.stroke()
  }
  ridge(
    [
      [0, 102],
      [394, 124],
      [473, 147],
      [533, 171],
      [657, 187],
      [712, 203],
    ],
    '#416d5b',
    1,
    14,
  )
  ridge(
    [
      [706, 208],
      [820, 186],
      [914, 172],
      [992, 140],
      [1080, 125],
    ],
    '#2d594d',
    1.2,
    18,
  )
  for (let i = 0; i < 78; i++) {
    const x = random() * 236
    pine(1090 - x, 193 + x * 0.08, 30 + (1 - x / 250) * random() * 120, '#234f43')
    pine(320 + x, 183 + x * 0.14, 25 + (1 - x / 280) * random() * 76, '#335f51')
  }
  for (const [x, y, h] of [
    [1058, 184, 199],
    [1006, 182, 152],
    [979, 191, 112],
    [935, 194, 88],
    [892, 204, 62],
    [459, 200, 101],
    [493, 202, 73],
    [518, 208, 65],
  ])
    pine(x, y, h, '#173f35')
  ridge(
    [
      [790, 203],
      [926, 180],
      [995, 160],
      [1080, 144],
    ],
    '#173f35',
    1.7,
  )
  const pixels = ctx.getImageData(0, 0, 2160, 396)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = (random() - 0.5) * 17
    for (let j = 0; j < 3; j++) pixels.data[i + j] += n
  }
  ctx.putImageData(pixels, 0, 0)
})()
