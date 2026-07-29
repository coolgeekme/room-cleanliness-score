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

function findTranslation(reference: Float32Array, current: Float32Array, width: number, height: number) {
  const limit = Math.max(4, Math.min(14, Math.floor(Math.min(width, height) * 0.04)))
  let best = { x: 0, y: 0, error: Number.POSITIVE_INFINITY }
  for (let dy = -limit; dy <= limit; dy += 2) {
    for (let dx = -limit; dx <= limit; dx += 2) {
      let error = 0
      let samples = 0
      for (let y = limit; y < height - limit; y += 4) {
        for (let x = limit; x < width - limit; x += 4) {
          const otherX = x + dx
          const otherY = y + dy
          error += Math.abs(reference[y * width + x] - current[otherY * width + otherX])
          samples++
        }
      }
      const average = error / Math.max(samples, 1)
      if (average < best.error) best = { x: dx, y: dy, error: average }
    }
  }
  return best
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
  const shift = findTranslation(referenceDetail, currentDetail, baseline.width, baseline.height)
  const referenceMean = baseline.gray.reduce((sum, value) => sum + value, 0) / baseline.gray.length
  const currentMean = current.gray.reduce((sum, value) => sum + value, 0) / current.gray.length
  const differences = new Float32Array(referenceDetail.length)
  const zoneChanged = [0, 0, 0]
  const zoneTotal = [0, 0, 0]
  let changed = 0
  let total = 0

  const margin = Math.max(Math.abs(shift.x), Math.abs(shift.y), 8)
  for (let y = margin; y < baseline.height - margin; y++) {
    for (let x = margin; x < baseline.width - margin; x++) {
      const otherX = x + shift.x
      const otherY = y + shift.y
      const index = y * baseline.width + x
      const otherIndex = otherY * baseline.width + otherX
      const detailDifference = Math.abs(referenceDetail[index] - currentDetail[otherIndex])
      // Mean-centering removes whole-photo brightness shifts while retaining broad
      // changes (a blanket, laundry pile, or box) that edge-only maps can miss.
      const toneDifference = Math.abs(
        (baseline.gray[index] - referenceMean) - (current.gray[otherIndex] - currentMean),
      ) * 0.8
      const difference = Math.max(detailDifference, toneDifference)
      differences[index] = difference
      const zone = y < baseline.height * 0.34 ? 0 : y < baseline.height * 0.64 ? 1 : 2
      zoneTotal[zone]++
      total++
      if (difference > CHANGE_THRESHOLD) {
        zoneChanged[zone]++
        changed++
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
    shift: { x: shift.x, y: shift.y },
    matchQuality: Math.round(Math.max(0, Math.min(100, 100 - shift.error * 4))),
    zones,
    heatmapUrl: makeHeatmap(current.canvas, differences, current.width, current.height),
  }
}
