export const SHARPNESS_LOW_THRESHOLD = 18

export function computeGrayscaleSharpnessScore(rgbaPixels, width, height) {
  const w = Number(width)
  const h = Number(height)
  if (!rgbaPixels || !Number.isInteger(w) || !Number.isInteger(h) || w < 3 || h < 3) {
    return 0
  }
  if (rgbaPixels.length < w * h * 4) return 0

  const gray = new Float32Array(w * h)
  for (let i = 0, p = 0; i < w * h; i += 1, p += 4) {
    gray[i] = 0.299 * rgbaPixels[p] + 0.587 * rgbaPixels[p + 1] + 0.114 * rgbaPixels[p + 2]
  }

  let sum = 0
  let sumSq = 0
  let count = 0
  for (let y = 1; y < h - 1; y += 1) {
    const rowOffset = y * w
    for (let x = 1; x < w - 1; x += 1) {
      const idx = rowOffset + x
      const lap = 4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - w] - gray[idx + w]
      sum += lap
      sumSq += lap * lap
      count += 1
    }
  }
  if (count === 0) return 0
  const mean = sum / count
  const variance = Math.max(0, sumSq / count - mean * mean)
  const scaled = Math.sqrt(variance) * 0.45
  return Math.min(100, Number(scaled.toFixed(2)))
}

export async function estimateImageSharpnessScore(file) {
  if (
    !file
    || typeof document === 'undefined'
    || typeof createImageBitmap !== 'function'
  ) {
    return null
  }
  let bitmap = null
  try {
    bitmap = await createImageBitmap(file)
    const maxDim = 160
    const scale = Math.min(1, maxDim / Math.max(bitmap.width || 1, bitmap.height || 1))
    const w = Math.max(3, Math.round((bitmap.width || 1) * scale))
    const h = Math.max(3, Math.round((bitmap.height || 1) * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, w, h)
    const imgData = ctx.getImageData(0, 0, w, h)
    return computeGrayscaleSharpnessScore(imgData.data, w, h)
  } catch {
    return null
  } finally {
    bitmap?.close?.()
  }
}

export function classifySharpnessScore(rawScore) {
  if (rawScore === null || rawScore === undefined || String(rawScore).trim() === '') return null
  const num = Number(rawScore)
  if (!Number.isFinite(num) || num < 0) return null
  if (num < SHARPNESS_LOW_THRESHOLD) {
    return {
      blurry: true,
      score: num,
      label: `⚠ Ảnh mờ (${num.toFixed(1)})`,
      tone: 'warn',
    }
  }
  return {
    blurry: false,
    score: num,
    label: `✓ Rõ nét (${num.toFixed(1)})`,
    tone: 'ok',
  }
}
