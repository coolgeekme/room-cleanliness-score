export interface ZoneScore {
  label: string
  score: number
  note: string
}

export interface AnalysisResult {
  score: number
  changedPercent: number
  shift: { x: number; y: number }
  matchQuality: number
  zones: ZoneScore[]
  heatmapUrl: string
}

interface PreparedImage {
  canvas: HTMLCanvasElement
  gray: Float32Array
  width: number
  height: number
}

const MAX_WIDTH = 720
const DETAIL_RADIUS = 7
const CHANGE_THRESHOLD = 24

export function scoreFromChangedFraction(changedFraction: number): number {
  return Math.round(Math.max(0, Math.min(100, (1 - changedFraction) * 100)))
}

async function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    await image.decode()
    return image
  } finally {
    // The decoded image keeps its pixels after the object URL is released.
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}

async function prepare(blob: Blob, target?: { width: number; height: number }): Promise<PreparedImage> {
  const image = await blobToImage(blob)
  const scale = Math.min(1, MAX_WIDTH / image.naturalWidth)
  const width = target?.width ?? Math.max(1, Math.round(image.naturalWidth * scale))
  const height = target?.height ?? Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas image processing is not available in this browser.')
  context.drawImage(image, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height).data
  const gray = new Float32Array(width * height)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114
  }
  return { canvas, gray, width, height }
}

function detailMap(gray: Float32Array, width: number, height: number): Float32Array {
  const integral = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y++) {
    let rowSum = 0
    for (let x = 0; x < width; x++) {
      rowSum += gray[y * width + x]
      integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + rowSum
    }
  }

  const result = new Float32Array(gray.length)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - DETAIL_RADIUS)
    const y1 = Math.min(height - 1, y + DETAIL_RADIUS)
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - DETAIL_RADIUS)
      const x1 = Math.min(width - 1, x + DETAIL_RADIUS)
      const stride = width + 1
      const sum = integral[(y1 + 1) * stride + x1 + 1] - integral[y0 * stride + x1 + 1]
        - integral[(y1 + 1) * stride + x0] + integral[y0 * stride + x0]
      const mean = sum / ((x1 - x0 + 1) * (y1 - y0 + 1))
      result[y * width + x] = Math.abs(gray[y * width + x] - mean)
    }
  }
  return result
}

/**
 * Samples `data` (a width x height grid) at floating-point coordinates using
 * bilinear interpolation. Returns null when the coordinate falls outside the
 * grid, so callers can skip out-of-bounds samples.
 */
function sampleBilinear(data: Float32Array, width: number, height: number, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return null
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(x0 + 1, width - 1)
  const y1 = Math.min(y0 + 1, height - 1)
  const fx = x - x0
  const fy = y - y0
  const top = data[y0 * width + x0] * (1 - fx) + data[y0 * width + x1] * fx
  const bottom = data[y1 * width + x0] * (1 - fx) + data[y1 * width + x1] * fx
  return top * (1 - fy) + bottom * fy
}

export interface Alignment {
  x: number
  y: number
  scale: number
  error: number
}

/**
 * The margin used for the *content comparison* loop, kept deliberately small.
 * This used to reuse the wide alignment-search radius (~22% of the shorter
 * side), which silently excluded a large band — most damagingly the bottom
 * of the frame, where floor clutter accumulates — from ever being compared.
 * Per-pixel sampling (sampleBilinear) already safely skips samples that land
 * outside the transformed image after alignment, so this only needs a few
 * pixels of slack for the detail-map convolution radius at the frame edge.
 */
export function comparisonMargin(width: number, height: number): number {
  return Math.max(1, Math.min(DETAIL_RADIUS, Math.floor(Math.min(width, height) * 0.05)))
}

/**
 * Finds the translation (and mild zoom) that best maps `current` onto
 * `reference`. Two shots of the same static room taken hand-held will never
 * line up pixel-for-pixel — the photographer stands a little closer or
 * farther away, or a step to one side. A narrow, translation-only search
 * (the original +-14px window) leaves that drift unresolved, so every
 * furniture edge in the photo reads as "changed" purely from misalignment,
 * not real room mess. This searches a much wider offset range and a small
 * range of zoom factors, first coarsely then refined, to find the best
 * geometric match before any content comparison happens.
 */
export function findAlignment(reference: Float32Array, current: Float32Array, width: number, height: number): Alignment {
  const cx = width / 2
  const cy = height / 2
  const maxOffset = Math.round(Math.min(width, height) * 0.22)
  const scales = [1, 0.98, 1.02, 0.96, 1.04, 0.94, 1.06]

  const scoreAt = (dx: number, dy: number, scale: number, step: number) => {
    let error = 0
    let samples = 0
    for (let y = maxOffset; y < height - maxOffset; y += step) {
      for (let x = maxOffset; x < width - maxOffset; x += step) {
        // Maps a reference coordinate to where that same room content should
        // land in the current photo under a candidate (dx, dy, scale) camera
        // transform: zoom around the frame center first, then shift.
        const sx = cx + (x - cx) * scale + dx
        const sy = cy + (y - cy) * scale + dy
        const sample = sampleBilinear(current, width, height, sx, sy)
        if (sample === null) continue
        error += Math.abs(reference[y * width + x] - sample)
        samples++
      }
    }
    return samples > 0 ? error / samples : Number.POSITIVE_INFINITY
  }

  // Coarse pass: wide net, large stride, every candidate scale.
  let best: Alignment = { x: 0, y: 0, scale: 1, error: Number.POSITIVE_INFINITY }
  const coarseStep = 6
  for (const scale of scales) {
    for (let dy = -maxOffset; dy <= maxOffset; dy += 4) {
      for (let dx = -maxOffset; dx <= maxOffset; dx += 4) {
        const error = scoreAt(dx, dy, scale, coarseStep)
        if (error < best.error) best = { x: dx, y: dy, scale, error }
      }
    }
  }

  // Refine pass: search +-3px around the coarse winner at pixel resolution,
  // holding the winning scale, using a finer sampling stride for accuracy.
  const fineStep = 3
  for (let dy = best.y - 3; dy <= best.y + 3; dy++) {
    for (let dx = best.x - 3; dx <= best.x + 3; dx++) {
      const error = scoreAt(dx, dy, best.scale, fineStep)
      if (error < best.error) best = { x: dx, y: dy, scale: best.scale, error }
    }
  }

  return best
}

/**
 * Clears any changed-pixel cluster smaller than `minClusterSize` from a
 * boolean change mask, using 4-connected flood fill. Real mess (a pile of
 * laundry, a moved box) shows up as a solid blob of changed pixels. Residual
 * sub-pixel misalignment — a shelf edge that lands half a pixel off after
 * alignment — shows up as thin, scattered, one-or-two-pixel-wide fringe along
 * static object outlines. This removes the fringe while keeping real mess
 * intact, without needing perfect pixel-level alignment.
 */
export function filterSmallChangeClusters(mask: Uint8Array, width: number, height: number, minClusterSize: number): Uint8Array {
  const visited = new Uint8Array(mask.length)
  const result = new Uint8Array(mask.length)
  const stack: number[] = []

  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1 || visited[start]) continue

    const cluster: number[] = []
    stack.push(start)
    visited[start] = 1
    while (stack.length > 0) {
      const index = stack.pop()!
      cluster.push(index)
      const x = index % width
      const y = Math.floor(index / width)
      const neighbors = [
        x > 0 ? index - 1 : -1,
        x < width - 1 ? index + 1 : -1,
        y > 0 ? index - width : -1,
        y < height - 1 ? index + width : -1,
      ]
      for (const neighbor of neighbors) {
        if (neighbor >= 0 && mask[neighbor] === 1 && !visited[neighbor]) {
          visited[neighbor] = 1
          stack.push(neighbor)
        }
      }
    }

    if (cluster.length >= minClusterSize) {
      for (const index of cluster) result[index] = 1
    }
  }

  return result
}

function zoneNote(score: number): string {
  if (score >= 92) return 'Very close to baseline'
  if (score >= 80) return 'A few visible changes'
  if (score >= 65) return 'Noticeable change'
  return 'Significant change detected'
}

function makeHeatmap(current: HTMLCanvasElement, differences: Float32Array, width: number, height: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Unable to render the change map.')
  context.drawImage(current, 0, 0)
  const overlayCanvas = document.createElement('canvas')
  overlayCanvas.width = width
  overlayCanvas.height = height
  const overlayContext = overlayCanvas.getContext('2d')
  if (!overlayContext) throw new Error('Unable to render the change map overlay.')
  const overlay = overlayContext.createImageData(width, height)
  for (let i = 0; i < differences.length; i++) {
    const strength = Math.max(0, Math.min(1, (differences[i] - CHANGE_THRESHOLD) / 48))
    const p = i * 4
    overlay.data[p] = 255
    overlay.data[p + 1] = Math.round(185 * (1 - strength))
    overlay.data[p + 2] = 45
    overlay.data[p + 3] = Math.round(strength * 190)
  }
  overlayContext.putImageData(overlay, 0, 0)
  context.drawImage(overlayCanvas, 0, 0)
  return canvas.toDataURL('image/jpeg', 0.9)
}

export async function analyzeRoom(baselineBlob: Blob, currentBlob: Blob): Promise<AnalysisResult> {
  const baseline = await prepare(baselineBlob)
  const current = await prepare(currentBlob, { width: baseline.width, height: baseline.height })
  const referenceDetail = detailMap(baseline.gray, baseline.width, baseline.height)
  const currentDetail = detailMap(current.gray, current.width, current.height)
  // Wide-range, zoom-tolerant alignment (see findAlignment doc comment): a
  // hand-held "current" photo is rarely framed identically to the baseline,
  // so we search for the best camera offset/zoom before comparing content —
  // otherwise ordinary framing drift reads as room mess.
  const alignment = findAlignment(referenceDetail, currentDetail, baseline.width, baseline.height)
  const referenceMean = baseline.gray.reduce((sum, value) => sum + value, 0) / baseline.gray.length
  const currentMean = current.gray.reduce((sum, value) => sum + value, 0) / current.gray.length
  const differences = new Float32Array(referenceDetail.length)
  const rawMask = new Uint8Array(referenceDetail.length)
  const cx = baseline.width / 2
  const cy = baseline.height / 2

  const margin = comparisonMargin(baseline.width, baseline.height)
  for (let y = margin; y < baseline.height - margin; y++) {
    for (let x = margin; x < baseline.width - margin; x++) {
      const sx = cx + (x - cx) * alignment.scale + alignment.x
      const sy = cy + (y - cy) * alignment.scale + alignment.y
      const currentDetailSample = sampleBilinear(currentDetail, current.width, current.height, sx, sy)
      const currentGraySample = sampleBilinear(current.gray, current.width, current.height, sx, sy)
      if (currentDetailSample === null || currentGraySample === null) continue

      const index = y * baseline.width + x
      const detailDifference = Math.abs(referenceDetail[index] - currentDetailSample)
      // Mean-centering removes whole-photo brightness shifts while retaining broad
      // changes (a blanket, laundry pile, or box) that edge-only maps can miss.
      const toneDifference = Math.abs(
        (baseline.gray[index] - referenceMean) - (currentGraySample - currentMean),
      ) * 0.8
      const difference = Math.max(detailDifference, toneDifference)
      differences[index] = difference
      if (difference > CHANGE_THRESHOLD) rawMask[index] = 1
    }
  }

  // Even a well-aligned pair of photos still has sub-pixel jitter along every
  // static edge (a shelf, a window frame). That jitter shows up as thin,
  // scattered fringe in rawMask. Real mess is a solid blob. Filtering out
  // small clusters keeps the score from punishing camera-placement drift
  // while still catching actual clutter.
  const minClusterSize = Math.max(6, Math.round(baseline.width * baseline.height * 0.00025))
  const mask = filterSmallChangeClusters(rawMask, baseline.width, baseline.height, minClusterSize)

  const zoneChanged = [0, 0, 0]
  const zoneTotal = [0, 0, 0]
  let changed = 0
  let total = 0
  for (let y = margin; y < baseline.height - margin; y++) {
    for (let x = margin; x < baseline.width - margin; x++) {
      const index = y * baseline.width + x
      const zone = y < baseline.height * 0.34 ? 0 : y < baseline.height * 0.64 ? 1 : 2
      zoneTotal[zone]++
      total++
      if (mask[index] === 1) {
        zoneChanged[zone]++
        changed++
      } else {
        // Don't let filtered-out fringe still paint the heatmap.
        differences[index] = 0
      }
    }
  }

  const changedFraction = changed / Math.max(total, 1)
  const zoneLabels = [
    ['Upper room', 'Walls, shelves, and tall furniture'],
    ['Mid-room', 'Bed, furniture, and work surfaces'],
    ['Floor zone', 'Floor, walking paths, and low clutter'],
  ]
  const zones = zoneLabels.map(([label, note], index) => {
    const score = scoreFromChangedFraction(zoneChanged[index] / Math.max(zoneTotal[index], 1))
    return { label, score, note: `${note} · ${zoneNote(score)}` }
  })

  return {
    score: scoreFromChangedFraction(changedFraction),
    changedPercent: Math.round(changedFraction * 1000) / 10,
    shift: { x: Math.round(alignment.x), y: Math.round(alignment.y) },
    matchQuality: Math.round(Math.max(0, Math.min(100, 100 - alignment.error * 4))),
    zones,
    heatmapUrl: makeHeatmap(current.canvas, differences, current.width, current.height),
  }
}
