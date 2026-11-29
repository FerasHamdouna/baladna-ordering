/**
 * Minimal QR Code encoder (ISO/IEC 18004), byte mode, versions 1–10: enough for a table URL.
 * No dependencies. Follows the structure of Project Nayuki's reference implementation (MIT).
 *
 *   const m = encodeQr('https://baladna.ps/t/abc', 'Q') // boolean[][], true = dark, no quiet zone
 */

export type Ecc = 'L' | 'M' | 'Q' | 'H'

const ECC_FORMAT: Record<Ecc, number> = { L: 1, M: 0, Q: 3, H: 2 }
// Index = version (1..10); [0] unused.
const ECC_PER_BLOCK: Record<Ecc, number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
  H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
}
const NUM_BLOCKS: Record<Ecc, number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
  H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
}
const MAX_VERSION = 10

const bit = (x: number, i: number) => ((x >>> i) & 1) !== 0

function rawDataModules(ver: number): number {
  let result = (16 * ver + 128) * ver + 64
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2
    result -= (25 * numAlign - 10) * numAlign - 55
    if (ver >= 7) result -= 36
  }
  return result
}
const dataCodewords = (ver: number, ecc: Ecc) =>
  Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ecc][ver]! * NUM_BLOCKS[ecc][ver]!

// ── Reed–Solomon over GF(2^8), polynomial 0x11D ─────────────────────────────
export function gfMul(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z & 0xff
}
function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0)
  result[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j]!, root)
      if (j + 1 < result.length) result[j]! ^= result[j + 1]!
    }
    root = gfMul(root, 0x02)
  }
  return result
}
export function rsRemainder(data: number[], degree: number): number[] {
  const divisor = rsDivisor(degree)
  const result = new Array<number>(degree).fill(0)
  for (const b of data) {
    const factor = b ^ result.shift()!
    result.push(0)
    divisor.forEach((coef, i) => (result[i]! ^= gfMul(coef, factor)))
  }
  return result
}

function addEccAndInterleave(data: number[], ver: number, ecc: Ecc): number[] {
  const numBlocks = NUM_BLOCKS[ecc][ver]!
  const blockEccLen = ECC_PER_BLOCK[ecc][ver]!
  const rawCodewords = Math.floor(rawDataModules(ver) / 8)
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks)
  const shortBlockLen = Math.floor(rawCodewords / numBlocks)
  const blocks: number[][] = []
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1))
    k += dat.length
    const eccBytes = rsRemainder(dat, blockEccLen)
    if (i < numShortBlocks) dat.push(0)
    blocks.push(dat.concat(eccBytes))
  }
  const result: number[] = []
  for (let i = 0; i < blocks[0]!.length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) result.push(block[i]!)
    })
  }
  return result
}

/** Format bits (15) for an ECC level and mask, BCH-coded and XOR-masked. Exported for tests. */
export function formatBits(ecc: Ecc, mask: number): number {
  const data = (ECC_FORMAT[ecc] << 3) | mask
  let rem = data
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  return ((data << 10) | rem) ^ 0x5412
}
/** Version bits (18) for versions ≥ 7. Exported for tests. */
export function versionBits(ver: number): number {
  let rem = ver
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  return (ver << 12) | rem
}

// ── Encoder ─────────────────────────────────────────────────────────────────
export function encodeQr(text: string, ecc: Ecc = 'Q'): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text))

  let ver = 1
  for (; ver <= MAX_VERSION; ver++) {
    const ccBits = ver <= 9 ? 8 : 16
    if (4 + ccBits + bytes.length * 8 <= dataCodewords(ver, ecc) * 8) break
  }
  if (ver > MAX_VERSION) throw new Error('qr: text too long')

  // Data bits: mode (byte = 0100), count, payload, terminator, padding.
  const bits: number[] = []
  const append = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1)
  }
  append(0b0100, 4)
  append(bytes.length, ver <= 9 ? 8 : 16)
  for (const b of bytes) append(b, 8)
  const capacity = dataCodewords(ver, ecc) * 8
  append(0, Math.min(4, capacity - bits.length))
  append(0, (8 - (bits.length % 8)) % 8)
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) append(pad, 8)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))

  const size = ver * 4 + 17
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const isFn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const setFn = (x: number, y: number, dark: boolean) => {
    modules[y]![x] = dark
    isFn[y]![x] = true
  }

  // Timing, finders, alignment, format (placeholder), version.
  for (let i = 0; i < size; i++) {
    setFn(6, i, i % 2 === 0)
    setFn(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        const xx = cx + dx
        const yy = cy + dy
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFn(xx, yy, d !== 2 && d !== 4)
      }
  }
  const align: number[] = []
  if (ver > 1) {
    const numAlign = Math.floor(ver / 7) + 2
    const step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2
    align.push(6)
    for (let pos = size - 7; align.length < numAlign; pos -= step) align.splice(1, 0, pos)
  }
  const last = align.length - 1
  align.forEach((ax, i) =>
    align.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }),
  )
  const drawFormat = (mask: number) => {
    const f = formatBits(ecc, mask)
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(f, i))
    setFn(8, 7, bit(f, 6))
    setFn(8, 8, bit(f, 7))
    setFn(7, 8, bit(f, 8))
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(f, i))
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(f, i))
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(f, i))
    setFn(8, size - 8, true) // the dark module
  }
  drawFormat(0)
  if (ver >= 7) {
    const v = versionBits(ver)
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3)
      const b = Math.floor(i / 3)
      setFn(a, b, bit(v, i))
      setFn(b, a, bit(v, i))
    }
  }

  // Codewords in the zig-zag order.
  const all = addEccAndInterleave(data, ver, ecc)
  let i = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? size - 1 - vert : vert
        if (!isFn[y]![x] && i < all.length * 8) {
          modules[y]![x] = bit(all[i >>> 3]!, 7 - (i & 7))
          i++
        }
      }
    }
  }

  // Pick the mask with the lowest penalty.
  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (isFn[y]![x]) continue
        let inv: boolean
        switch (mask) {
          case 0:
            inv = (x + y) % 2 === 0
            break
          case 1:
            inv = y % 2 === 0
            break
          case 2:
            inv = x % 3 === 0
            break
          case 3:
            inv = (x + y) % 3 === 0
            break
          case 4:
            inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0
            break
          case 5:
            inv = ((x * y) % 2) + ((x * y) % 3) === 0
            break
          case 6:
            inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0
            break
          default:
            inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
        }
        if (inv) modules[y]![x] = !modules[y]![x]
      }
  }
  let best = 0
  let bestScore = Infinity
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask)
    drawFormat(mask)
    const score = penalty(modules)
    if (score < bestScore) {
      bestScore = score
      best = mask
    }
    applyMask(mask) // undo (XOR)
  }
  applyMask(best)
  drawFormat(best)
  return modules
}

/** Penalty rules 1 (runs), 2 (2×2 blocks), 3 (finder-like patterns) and 4 (dark balance). */
function penalty(m: boolean[][]): number {
  const n = m.length
  let score = 0
  const line = (get: (k: number) => boolean) => {
    let run = 1
    for (let k = 1; k <= n; k++) {
      if (k < n && get(k) === get(k - 1)) run++
      else {
        if (run >= 5) score += run - 2
        run = 1
      }
    }
    for (let k = 0; k + 10 < n; k++) {
      const s = Array.from({ length: 11 }, (_, t) => get(k + t))
      const a = [true, false, true, true, true, false, true, false, false, false, false]
      const b = [false, false, false, false, true, false, true, true, true, false, true]
      if (s.every((v, t) => v === a[t]) || s.every((v, t) => v === b[t])) score += 40
    }
  }
  for (let y = 0; y < n; y++) line((x) => m[y]![x]!)
  for (let x = 0; x < n; x++) line((y) => m[y]![x]!)
  let dark = 0
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (m[y]![x]) dark++
      if (x + 1 < n && y + 1 < n) {
        const c = m[y]![x]
        if (c === m[y]![x + 1] && c === m[y + 1]![x] && c === m[y + 1]![x + 1]) score += 3
      }
    }
  const total = n * n
  score += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10
  return score
}

/** SVG path data (one unit per module, with a `quiet`-module margin) for an <svg viewBox>. */
export function qrSvgPath(m: boolean[][], quiet = 4): { d: string; size: number } {
  let d = ''
  m.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x + quiet},${y + quiet}h1v1h-1z`)))
  return { d, size: m.length + quiet * 2 }
}
