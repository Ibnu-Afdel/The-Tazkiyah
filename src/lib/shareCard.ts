import type { HeatmapDayItem, Lang } from '@shared/types'

export interface ShareCardStat {
  label: string
  value: string
  tone?: 'accent' | 'gold' | 'neutral'
}

export type ShareCardSpec =
  | {
      kind: 'progress'
      lang: Lang
      brand: string
      tagline: string
      dateLabel: string
      displayName: string
      badgeText: string
      stats: ShareCardStat[]
      heatmap?: HeatmapDayItem[]
      heatmapCaption?: string
      footerUrl: string
    }
  | {
      kind: 'circle'
      lang: Lang
      brand: string
      tagline: string
      dateLabel: string
      circleName: string
      purposeLabel: string
      memberText: string
      weeklyLabel: string
      weeklyXp: number
      weeklyGoal: number
      ctaHint: string
      footerUrl: string
    }
  | {
      kind: 'milestone'
      lang: Lang
      brand: string
      tagline: string
      dateLabel: string
      title: string
      subtitle: string
      xpBadge: string
      stats: ShareCardStat[]
      footerUrl: string
    }

const W = 1080
const H = 1350

function fontStack(lang: Lang): string {
  if (lang === 'ar') return "'Noto Naskh Arabic', 'Manrope', system-ui, sans-serif"
  if (lang === 'am') return "'Noto Sans Ethiopic', 'Manrope', system-ui, sans-serif"
  return "'Manrope', system-ui, -apple-system, sans-serif"
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let out = text
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1)
  }
  return `${out}…`
}

function drawEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number): void {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(scale, scale)

  ctx.strokeStyle = 'rgba(110, 231, 183, 0.35)'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(0, 0, 22, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(110, 231, 183, 0.65)'
  ctx.beginPath()
  ctx.arc(0, 0, 15, 0, Math.PI * 2)
  ctx.stroke()

  ctx.fillStyle = '#34d399'
  ctx.beginPath()
  ctx.moveTo(0, -11)
  ctx.bezierCurveTo(6, -8, 9, -2, 6, 4)
  ctx.bezierCurveTo(1, 5, -5, 3, -7, -2)
  ctx.bezierCurveTo(-7, -6, -4, -9, 0, -11)
  ctx.closePath()
  ctx.fill()

  ctx.restore()
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
  const grad = ctx.createLinearGradient(0, 0, W, H)
  grad.addColorStop(0, '#04140f')
  grad.addColorStop(0.5, '#0b3326')
  grad.addColorStop(1, '#051912')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // Warm gold glow top-right & soft emerald glow bottom-left
  const goldGlow = ctx.createRadialGradient(W * 0.85, H * 0.14, 20, W * 0.85, H * 0.14, 520)
  goldGlow.addColorStop(0, 'rgba(229, 179, 77, 0.20)')
  goldGlow.addColorStop(1, 'rgba(229, 179, 77, 0)')
  ctx.fillStyle = goldGlow
  ctx.fillRect(0, 0, W, H)

  const mintGlow = ctx.createRadialGradient(W * 0.18, H * 0.82, 20, W * 0.18, H * 0.82, 540)
  mintGlow.addColorStop(0, 'rgba(52, 211, 153, 0.14)')
  mintGlow.addColorStop(1, 'rgba(52, 211, 153, 0)')
  ctx.fillStyle = mintGlow
  ctx.fillRect(0, 0, W, H)

  // Subtle botanical lattice dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
  for (let gx = 48; gx < W - 40; gx += 32) {
    for (let gy = 48; gy < H - 40; gy += 32) {
      ctx.beginPath()
      ctx.arc(gx, gy, 1.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Outer card frame + inner ornamental hairline
  ctx.strokeStyle = 'rgba(229, 179, 77, 0.30)'
  ctx.lineWidth = 2
  roundRectPath(ctx, 42, 42, W - 84, H - 84, 44)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.lineWidth = 1.5
  roundRectPath(ctx, 56, 56, W - 112, H - 112, 34)
  ctx.stroke()
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fill: string,
  border: string,
  textColor: string,
  alignRight = false,
): number {
  ctx.save()
  ctx.font = font
  const padX = 28
  const h = 56
  const tw = ctx.measureText(text).width
  const w = Math.min(tw + padX * 2, W - 180)
  const rx = alignRight ? x - w : x

  roundRectPath(ctx, rx, y, w, h, 28)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = border
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = textColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(truncateText(ctx, text, w - padX * 2), rx + w / 2, y + h / 2 + 1)
  ctx.restore()
  return w
}

function drawStatGrid(
  ctx: CanvasRenderingContext2D,
  stats: ShareCardStat[],
  y: number,
  family: string,
  isRtl: boolean,
): void {
  const margin = 96
  const gap = 22
  const cols = Math.max(1, stats.length)
  const boxW = (W - margin * 2 - gap * (cols - 1)) / cols
  const boxH = 190

  const ordered = isRtl ? [...stats].reverse() : stats
  ordered.forEach((stat, idx) => {
    const x = margin + idx * (boxW + gap)
    roundRectPath(ctx, x, y, boxW, boxH, 28)
    ctx.fillStyle =
      stat.tone === 'gold'
        ? 'rgba(229, 179, 77, 0.12)'
        : stat.tone === 'accent'
          ? 'rgba(52, 211, 153, 0.12)'
          : 'rgba(255, 255, 255, 0.06)'
    ctx.fill()
    ctx.strokeStyle =
      stat.tone === 'gold'
        ? 'rgba(229, 179, 77, 0.34)'
        : stat.tone === 'accent'
          ? 'rgba(52, 211, 153, 0.34)'
          : 'rgba(255, 255, 255, 0.12)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle =
      stat.tone === 'gold' ? '#fbbf24' : stat.tone === 'accent' ? '#6ee7b7' : '#f1f5f3'
    ctx.font = `700 48px ${family}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(truncateText(ctx, stat.value, boxW - 28), x + boxW / 2, y + 76)

    ctx.fillStyle = 'rgba(241, 245, 243, 0.72)'
    ctx.font = `600 24px ${family}`
    ctx.fillText(truncateText(ctx, stat.label, boxW - 28), x + boxW / 2, y + 140)
  })
}

function drawHeatmap(
  ctx: CanvasRenderingContext2D,
  days: HeatmapDayItem[],
  caption: string | undefined,
  y: number,
  family: string,
  isRtl: boolean,
): void {
  const margin = 96
  const cardW = W - margin * 2
  const cardH = 300
  roundRectPath(ctx, margin, y, cardW, cardH, 28)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  if (caption) {
    ctx.fillStyle = 'rgba(241, 245, 243, 0.72)'
    ctx.font = `600 24px ${family}`
    ctx.textAlign = isRtl ? 'right' : 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(caption, isRtl ? W - margin - 32 : margin + 32, y + 42)
  }

  const recent = days.slice(-91)
  const cols = 13
  const rows = 7
  const cell = 20
  const gap = 8
  const gridW = cols * cell + (cols - 1) * gap
  const startX = (W - gridW) / 2
  const startY = y + 76

  for (let i = 0; i < cols * rows; i++) {
    const col = Math.floor(i / rows)
    const row = i % rows
    const d = recent[i]
    let color = 'rgba(255, 255, 255, 0.09)'
    if (d) {
      if (d.status === 'met') color = '#34d399'
      else if (d.xp >= 15) color = 'rgba(52, 211, 153, 0.60)'
      else if (d.xp > 0) color = 'rgba(52, 211, 153, 0.30)'
      else if (d.status === 'rest' || d.status === 'frozen') color = 'rgba(251, 191, 36, 0.50)'
    }
    const cx = startX + col * (cell + gap)
    const cy = startY + row * (cell + gap)
    roundRectPath(ctx, cx, cy, cell, cell, 5)
    ctx.fillStyle = color
    ctx.fill()
  }
}

export interface RenderedShareCard {
  blob: Blob
  dataUrl: string
}

export async function renderShareCard(spec: ShareCardSpec): Promise<RenderedShareCard> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready
  }
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D unavailable')

  const isRtl = spec.lang === 'ar'
  const family = fontStack(spec.lang)
  ctx.direction = isRtl ? 'rtl' : 'ltr'

  drawBackground(ctx)

  // Header brand + date pill
  const margin = 96
  drawEmblem(ctx, isRtl ? W - margin - 26 : margin + 26, 134, 1.15)
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 38px ${family}`
  ctx.textAlign = isRtl ? 'right' : 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(spec.brand, isRtl ? W - margin - 70 : margin + 70, 136)

  if (spec.dateLabel) {
    drawPill(
      ctx,
      spec.dateLabel,
      isRtl ? margin : W - margin,
      106,
      `600 24px ${family}`,
      'rgba(255, 255, 255, 0.08)',
      'rgba(255, 255, 255, 0.16)',
      'rgba(241, 245, 243, 0.85)',
      !isRtl,
    )
  }

  // Main body by card kind
  if (spec.kind === 'progress') {
    drawPill(
      ctx,
      spec.badgeText,
      isRtl ? W - margin : margin,
      250,
      `700 26px ${family}`,
      'rgba(229, 179, 77, 0.16)',
      'rgba(229, 179, 77, 0.42)',
      '#fbbf24',
      isRtl,
    )

    ctx.fillStyle = '#ffffff'
    ctx.font = `700 66px ${family}`
    ctx.textAlign = isRtl ? 'right' : 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(
      truncateText(ctx, spec.displayName, W - margin * 2),
      isRtl ? W - margin : margin,
      338,
    )

    ctx.fillStyle = 'rgba(209, 250, 229, 0.78)'
    ctx.font = `500 30px ${family}`
    ctx.fillText(truncateText(ctx, spec.tagline, W - margin * 2), isRtl ? W - margin : margin, 430)

    drawStatGrid(ctx, spec.stats, 520, family, isRtl)

    if (spec.heatmap && spec.heatmap.length > 0) {
      drawHeatmap(ctx, spec.heatmap, spec.heatmapCaption, 754, family, isRtl)
    }
  } else if (spec.kind === 'circle') {
    drawPill(
      ctx,
      spec.purposeLabel,
      isRtl ? W - margin : margin,
      260,
      `700 26px ${family}`,
      'rgba(52, 211, 153, 0.16)',
      'rgba(52, 211, 153, 0.40)',
      '#6ee7b7',
      isRtl,
    )

    ctx.fillStyle = '#ffffff'
    ctx.font = `700 64px ${family}`
    ctx.textAlign = isRtl ? 'right' : 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(
      truncateText(ctx, spec.circleName, W - margin * 2),
      isRtl ? W - margin : margin,
      356,
    )

    ctx.fillStyle = 'rgba(209, 250, 229, 0.80)'
    ctx.font = `500 32px ${family}`
    ctx.fillText(truncateText(ctx, spec.ctaHint, W - margin * 2), isRtl ? W - margin : margin, 452)

    // Weekly goal glass card
    const boxY = 560
    const boxH = 260
    roundRectPath(ctx, margin, boxY, W - margin * 2, boxH, 32)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.fillStyle = 'rgba(241, 245, 243, 0.78)'
    ctx.font = `600 28px ${family}`
    ctx.textAlign = isRtl ? 'right' : 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(spec.weeklyLabel, isRtl ? W - margin - 40 : margin + 40, boxY + 42)

    ctx.fillStyle = '#6ee7b7'
    ctx.font = `700 44px ${family}`
    ctx.textAlign = isRtl ? 'left' : 'right'
    ctx.fillText(
      `${spec.weeklyXp} / ${spec.weeklyGoal}`,
      isRtl ? margin + 40 : W - margin - 40,
      boxY + 34,
    )

    // Progress bar
    const barX = margin + 40
    const barW = W - margin * 2 - 80
    const barY = boxY + 122
    const barH = 26
    roundRectPath(ctx, barX, barY, barW, barH, 13)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'
    ctx.fill()

    const pct = Math.max(0.04, Math.min(1, spec.weeklyXp / Math.max(1, spec.weeklyGoal)))
    const fillW = barW * pct
    roundRectPath(ctx, isRtl ? barX + (barW - fillW) : barX, barY, fillW, barH, 13)
    ctx.fillStyle = '#34d399'
    ctx.fill()

    ctx.fillStyle = 'rgba(241, 245, 243, 0.72)'
    ctx.font = `600 26px ${family}`
    ctx.textAlign = isRtl ? 'right' : 'left'
    ctx.fillText(spec.memberText, isRtl ? W - margin - 40 : margin + 40, boxY + 186)
  } else {
    drawEmblem(ctx, W / 2, 340, 2.2)

    drawPill(
      ctx,
      spec.xpBadge,
      W / 2 + 120,
      440,
      `700 32px ${family}`,
      'rgba(229, 179, 77, 0.18)',
      'rgba(229, 179, 77, 0.45)',
      '#fbbf24',
      true,
    )

    ctx.fillStyle = '#ffffff'
    ctx.font = `700 58px ${family}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(truncateText(ctx, spec.title, W - 180), W / 2, 540)

    ctx.fillStyle = 'rgba(209, 250, 229, 0.80)'
    ctx.font = `500 32px ${family}`
    ctx.fillText(truncateText(ctx, spec.subtitle, W - 180), W / 2, 628)

    drawStatGrid(ctx, spec.stats, 730, family, isRtl)
  }

  // Footer hairline & URL
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(margin, H - 154)
  ctx.lineTo(W - margin, H - 154)
  ctx.stroke()

  ctx.fillStyle = 'rgba(241, 245, 243, 0.65)'
  ctx.font = `600 24px ${family}`
  ctx.textAlign = isRtl ? 'right' : 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(truncateText(ctx, spec.tagline, 620), isRtl ? W - margin : margin, H - 108)

  ctx.fillStyle = '#6ee7b7'
  ctx.font = `700 24px 'Manrope', system-ui, sans-serif`
  ctx.textAlign = isRtl ? 'left' : 'right'
  ctx.fillText(spec.footerUrl.replace(/^https?:\/\//, ''), isRtl ? margin : W - margin, H - 108)

  const dataUrl = canvas.toDataURL('image/png')
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Share card export failed'))),
      'image/png',
    )
  })
  return { blob, dataUrl }
}
