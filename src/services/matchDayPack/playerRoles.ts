import qrcode from 'qrcode-generator'
import { formationPointToGlobal } from '@/domain'
import type {
  MatchFormatId,
  PlayerInstructionTag,
  PlayerPosition,
  SessionWorkspace,
  Squad,
  TeamSide,
} from '@/domain'
import {
  fillRoundedRect,
  fontString,
  roundedRectPath,
  wrapLines,
} from './canvas'
import {
  instructionTagLabel,
  packCopy,
  positionLabel,
  teamHeading,
} from './copy'
import type { PackLanguage } from './copy'
import { resolvePackBranding } from './branding'

export const ROLE_CARD_WIDTH = 2480
export const ROLE_CARD_HEIGHT = 3508

export interface PlayerRoleCard {
  key: string
  side: TeamSide
  slotId: string
  playerId: string
  playerName: string
  shirtNumber: number
  position: PlayerPosition
  positionLabel: string
  teamName: string
  role: string
  attack: string
  defense: string
  setPieces: string
  photoUrl: string | null
}

export interface FormationSnapshotMarker {
  key: string
  side: TeamSide
  slotId: string
  playerId: string | null
  playerName: string
  shirtNumber: number | null
  positionLabel: string
  x: number
  y: number
}

/** Every lineup slot in global normalized pitch space, used by the mobile brief. */
export function formationSnapshotMarkers(
  workspace: Pick<SessionWorkspace, 'home' | 'away'>,
  squads: readonly Squad[],
  language: PackLanguage,
): FormationSnapshotMarker[] {
  const players = new Map<string, Squad['players'][number]>()
  for (const squad of squads) for (const player of squad.players) players.set(player.id, player)
  return (['home', 'away'] as const).flatMap((side) =>
    workspace[side].lineup.map((slot) => {
      const player = slot.playerId ? players.get(slot.playerId) : undefined
      const point = formationPointToGlobal(slot, side)
      return {
        key: slot.playerId ?? slot.id,
        side,
        slotId: slot.id,
        playerId: slot.playerId,
        playerName: player?.fullName.trim() || slot.label,
        shirtNumber: player?.shirtNumber ?? null,
        positionLabel: positionLabel(slot.position, language),
        x: point.x,
        y: point.y,
      }
    }))
}

export interface PlayerRoleCardsModel {
  language: PackLanguage
  format: MatchFormatId
  title: string
  teamName: string
  coachName: string | null
  dateLabel: string
  cards: PlayerRoleCard[]
  /** Shared brief URL; QR codes are omitted until a real link exists. */
  shareUrl: string | null
  isPro: boolean
  branding: ReturnType<typeof resolvePackBranding>
}

type PositionGroup = 'GK' | 'DEF' | 'MID' | 'ATT'

const DEFAULTS: Record<PositionGroup, Record<'attack' | 'defense' | 'setPieces', { en: string; ar: string }>> = {
  GK: {
    attack: { en: 'Offer as the safe recycling option behind the first line.', ar: 'اعرض نفسك كخيار آمن لإعادة التدوير خلف الخط الأول.' },
    defense: { en: 'Organise the line and protect the goal before the shot.', ar: 'نظّم الخط واحمِ المرمى قبل التسديد.' },
    setPieces: { en: 'Own the first ball and command the penalty area.', ar: 'امتلك الكرة الأولى وتحكّم في منطقة الجزاء.' },
  },
  DEF: {
    attack: { en: 'Step forward with the ball when the press opens.', ar: 'تقدم بالكرة عند انفتاح الضغط.' },
    defense: { en: 'Hold the line, cover the far post and track your runner.', ar: 'حافظ على الخط وغطِّ القائم البعيد وتابع تحرك مهاجمك.' },
    setPieces: { en: 'Attack the first contact and guard your assigned runner.', ar: 'اهجم على الكرة الأولى وراقب اللاعب المكلّف به.' },
  },
  MID: {
    attack: { en: 'Receive between the lines and play forward early.', ar: 'استلم بين الخطوط ومرّر إلى الأمام مبكراً.' },
    defense: { en: 'Screen the central lane and track runners into the box.', ar: 'احمِ الممر الأوسط وتابع المتسللين داخل منطقة الجزاء.' },
    setPieces: { en: 'Control the second ball and start the counter.', ar: 'تحكّم في الكرة الثانية وابدأ الهجمة المرتدة.' },
  },
  ATT: {
    attack: { en: 'Attack the space behind and stay ready in the box.', ar: 'اهجم على المساحة خلف الدفاع وابقَ جاهزاً داخل المنطقة.' },
    defense: { en: 'Press the first outlet and protect the weak side.', ar: 'اضغط على أول مخرج للكرة واحمِ الجهة الضعيفة.' },
    setPieces: { en: 'Occupy the near or far post and attack deliveries.', ar: 'اشغل القائم القريب أو البعيد واهجم على العرضيات.' },
  },
}

const DEFENSIVE_TAGS = new Set<PlayerInstructionTag>([
  'hold-position', 'drop-deeper', 'press-aggressively', 'delay-press', 'man-mark',
  'cover-space', 'sweeper-keeper', 'drop-between-defenders', 'stay-back-while-attacking',
  'come-back-on-defence', 'cut-passing-lanes', 'tackle-harder', 'fly-keeper-join-build-up',
])
const SET_PIECE_TAGS = new Set<PlayerInstructionTag>(['mark-posts'])
const SET_PIECE_NOTE = /\b(corner|free[- ]kick|penalt|set[- ]piece|throw[- ]in|kick[- ]off|wide free kick)\b|(ركني|ركلة حرة|ركلة جزاء|كرة ثابتة|رمية تماس)/i

function positionGroup(position: PlayerPosition): PositionGroup {
  if (position === 'GK') return 'GK'
  if (['LB', 'LCB', 'CB', 'RCB', 'RB', 'LWB', 'RWB'].includes(position)) return 'DEF'
  if (['CDM', 'CM', 'CAM', 'LM', 'RM'].includes(position)) return 'MID'
  return 'ATT'
}

function short(value: string): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  return Array.from(clean).length > 118 ? `${Array.from(clean).slice(0, 115).join('').trimEnd()}…` : clean
}

function noteLines(note: string): string[] {
  return note.split(/\r?\n/).map((line) => line.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean)
}

/** Three concise role tasks: coach instructions first, deliberately titled role defaults last. */
export function buildRoleTasks(
  slot: { position: PlayerPosition; instruction: { duty: 'defend' | 'support' | 'attack'; tags: PlayerInstructionTag[]; note: string } },
  language: PackLanguage,
): { attack: string; defense: string; setPieces: string } {
  const group = positionGroup(slot.position)
  const fallback = DEFAULTS[group]
  const attack: string[] = []
  const defense: string[] = []
  const setPieces: string[] = []
  for (const tag of slot.instruction.tags) {
    const label = instructionTagLabel(tag, language)
    if (SET_PIECE_TAGS.has(tag)) setPieces.push(label)
    else if (DEFENSIVE_TAGS.has(tag)) defense.push(label)
    else attack.push(label)
  }
  const notes = noteLines(slot.instruction.note)
  for (const line of notes) {
    if (SET_PIECE_NOTE.test(line)) setPieces.push(line)
  }
  const untaggedNotes = notes.filter((line) => !SET_PIECE_NOTE.test(line))
  if (untaggedNotes.length) {
    const target = slot.instruction.duty === 'defend'
      ? defense
      : slot.instruction.duty === 'attack'
        ? attack
        : attack.length <= defense.length ? attack : defense
    if (!target.length) target.push(...untaggedNotes)
  }
  return {
    attack: short(attack.join(' · ') || fallback.attack[language]),
    defense: short(defense.join(' · ') || fallback.defense[language]),
    setPieces: short(setPieces.join(' · ') || fallback.setPieces[language]),
  }
}

/** Starting-lineup role cards. Real assigned squad players only; no invented names. */
export function listPlayerRoleCards(
  workspace: Pick<SessionWorkspace, 'home' | 'away'>,
  squads: readonly Squad[],
  language: PackLanguage,
): PlayerRoleCard[] {
  const players = new Map<string, Squad['players'][number]>()
  for (const squad of squads) for (const player of squad.players) if (!players.has(player.id)) players.set(player.id, player)
  const cards: PlayerRoleCard[] = []
  for (const side of ['home', 'away'] as const) {
    const team = workspace[side]
    for (const slot of team.lineup) {
      if (!slot.playerId) continue
      const player = players.get(slot.playerId)
      if (!player) continue
      const tasks = buildRoleTasks(slot, language)
      cards.push({
        key: `${side}:${slot.id}`,
        side,
        slotId: slot.id,
        playerId: player.id,
        playerName: player.fullName.trim() || slot.label,
        shirtNumber: player.shirtNumber,
        position: slot.position,
        positionLabel: positionLabel(slot.position, language),
        teamName: teamHeading(team.name, side, language),
        role: player.tacticalRole.trim() || positionLabel(slot.position, language),
        ...tasks,
        photoUrl: null,
      })
    }
  }
  return cards
}

/** Resolve the ?player= focus from either a lineup slot id or a squad player id. */
export function roleCardForPlayer(cards: readonly PlayerRoleCard[], playerKey: string | null | undefined): PlayerRoleCard | null {
  const key = (playerKey ?? '').trim()
  if (!key) return null
  return cards.find((card) => card.slotId === key || card.playerId === key) ?? null
}

/** Role-card QRs always open the no-login mobile brief route. */
function briefTarget(shareUrl: string): string {
  const base = shareUrl.split('#')[0]!
  try {
    const url = new URL(base)
    const match = url.pathname.match(/^\/share\/([A-Za-z0-9_-]+)$/)
    if (match) url.pathname = `/brief/${match[1]}`
    return url.toString()
  } catch {
    return base.replace(/\/share\/([A-Za-z0-9_-]+)(?=$|[/?#])/, '/brief/$1')
  }
}

export function playerRoleQrUrl(shareUrl: string | null, card: PlayerRoleCard | null, isPro: boolean): string | null {
  const trimmed = (shareUrl ?? '').trim()
  if (!trimmed) return null
  const base = briefTarget(trimmed)
  if (!isPro || !card) return base
  const separator = base.includes('?') ? '&' : '?'
  return `${base}${separator}player=${encodeURIComponent(card.slotId)}`
}

export interface BuildRoleCardsModelInput {
  workspace: SessionWorkspace
  squads: readonly Squad[]
  language: PackLanguage
  title?: string | null
  date?: Date
  shareUrl?: string | null
  isPro?: boolean
  brandKit?: unknown
}

export function buildPlayerRoleCardsModel(input: BuildRoleCardsModelInput): PlayerRoleCardsModel {
  const { workspace, squads, language } = input
  const date = input.date ?? new Date()
  const branding = resolvePackBranding(input.brandKit, { pro: input.isPro !== false })
  return {
    language,
    format: workspace.format,
    title: input.title?.trim() || packCopy(language).playerRoleCardsTitle,
    teamName: workspace.home.name.trim() || resolvePackBranding(input.brandKit).teamName,
    coachName: branding.coachName,
    dateLabel: date.toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    cards: listPlayerRoleCards(workspace, squads, language),
    shareUrl: input.shareUrl?.trim() || null,
    isPro: input.isPro !== false,
    branding,
  }
}

export function roleCardStartPoint(
  workspace: Pick<SessionWorkspace, 'home' | 'away'>,
  card: Pick<PlayerRoleCard, 'side' | 'slotId'>,
): { x: number; y: number } | null {
  const slot = workspace[card.side].lineup.find((entry) => entry.id === card.slotId)
  return slot ? formationPointToGlobal(slot, card.side) : null
}

/** Draws a quiet-zone QR module matrix with crisp integer-aligned modules. */
export function drawQrMatrix(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number): void {
  const code = qrcode(0, 'M')
  code.addData(value)
  code.make()
  const count = code.getModuleCount()
  const quiet = 4
  const total = count + quiet * 2
  ctx.save()
  ctx.fillStyle = '#FFFFFF'
  fillRoundedRect(ctx, x, y, size, size, 18, '#FFFFFF')
  const cell = size / total
  ctx.fillStyle = '#0B1411'
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (!code.isDark(row, column)) continue
      ctx.fillRect(x + (column + quiet) * cell, y + (row + quiet) * cell, Math.ceil(cell), Math.ceil(cell))
    }
  }
  ctx.restore()
}

/**
 * Single-page A4 role-card sheet with two columns. Individual QR codes are
 * Pro-only; Free output keeps one team QR in the header.
 */
export function renderPlayerRoleCardsCanvas(
  model: PlayerRoleCardsModel,
  target: HTMLCanvasElement = document.createElement('canvas'),
): HTMLCanvasElement {
  const W = ROLE_CARD_WIDTH
  const H = ROLE_CARD_HEIGHT
  const M = 96
  if (target.width !== W) target.width = W
  if (target.height !== H) target.height = H
  const ctx = target.getContext('2d')
  if (!ctx) throw new Error('This browser cannot create the Player Role Cards.')
  const ar = model.language === 'ar'
  const direction = ar ? 'rtl' : 'ltr'
  const startX = ar ? W - M : M
  ctx.fillStyle = '#F4F2EA'
  ctx.fillRect(0, 0, W, H)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = model.branding.primaryColor
  ctx.fillRect(0, 0, W, 264)
  ctx.fillStyle = model.branding.secondaryColor
  ctx.fillRect(0, 264, W, 10)
  ctx.direction = direction
  ctx.textAlign = ar ? 'right' : 'left'
  ctx.fillStyle = '#F5FAF6'
  ctx.font = fontString(800, 72, model.language)
  ctx.fillText(model.title, startX, 128, W - M * 2 - 300)
  ctx.fillStyle = '#B7D7C2'
  ctx.font = fontString(600, 30, model.language)
  const subtitle = [model.teamName, model.coachName ? `${packCopy(model.language).coachLabel}: ${model.coachName}` : null, model.dateLabel].filter(Boolean).join('  ·  ')
  ctx.fillText(subtitle, startX, 190, W - M * 2 - 300)

  const teamUrl = playerRoleQrUrl(model.shareUrl, null, model.isPro)
  let qrSize = 176
  if (teamUrl) {
    drawQrMatrix(ctx, teamUrl, ar ? M : W - M - qrSize, 44, qrSize)
    qrSize = 176
  }
  const cards = model.cards
  const columns = 2
  const rows = Math.max(1, Math.ceil(cards.length / columns))
  const gridTop = 322
  const footerHeight = 70
  const gap = 26
  const cardWidth = (W - M * 2 - gap) / columns
  const cardHeight = Math.min(300, Math.max(188, Math.floor((H - gridTop - footerHeight - gap * (rows - 1)) / rows)))
  if (!cards.length) {
    ctx.fillStyle = '#52675C'
    ctx.font = fontString(600, 42, model.language)
    ctx.fillText(packCopy(model.language).playerRoleCardsEmpty, ar ? W - M : M, gridTop + 120, W - M * 2)
  }
  cards.forEach((card, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    const x = M + column * (cardWidth + gap)
    const y = gridTop + row * (cardHeight + gap)
    fillRoundedRect(ctx, x, y, cardWidth, cardHeight, 18, '#FFFFFF')
    ctx.strokeStyle = '#C8D9CE'
    ctx.lineWidth = 2
    roundedRectPath(ctx, x, y, cardWidth, cardHeight, 18)
    ctx.stroke()
    ctx.fillStyle = model.branding.primaryColor
    ctx.fillRect(ar ? x + cardWidth - 12 : x, y, 12, cardHeight)

    const individual = playerRoleQrUrl(model.shareUrl, card, model.isPro)
    const cardQrSize = Math.min(204, cardHeight - 42)
    const qrX = ar ? x + 22 : x + cardWidth - cardQrSize - 22
    const textX = ar ? x + cardWidth - 34 - (individual ? cardQrSize + 26 : 0) : x + 34 + (individual ? 0 : 0)
    ctx.textAlign = ar ? 'right' : 'left'
    ctx.direction = direction
    ctx.fillStyle = '#102019'
    ctx.font = fontString(800, 38, model.language)
    const nameLines = wrapLines(ctx, `#${card.shirtNumber} ${card.playerName}`, Math.max(280, cardWidth - 100 - (individual ? cardQrSize + 38 : 0)), 2, direction)
    nameLines.forEach((line, lineIndex) => ctx.fillText(line, textX, y + 50 + lineIndex * 43))
    const titleOffset = 50 + Math.max(0, nameLines.length - 1) * 43
    ctx.fillStyle = '#1B6C49'
    ctx.font = fontString(700, 24, model.language)
    ctx.fillText(`${card.positionLabel} · ${card.role}`, textX, y + titleOffset + 34)

    const lineStart = y + titleOffset + 54
    const availableHeight = Math.max(46, y + cardHeight - lineStart - 12)
    const lineGap = availableHeight / 3
    const labelSize = Math.max(15, Math.min(20, Math.round(lineGap * 0.26)))
    const valueSize = Math.max(18, Math.min(23, Math.round(lineGap * 0.3)))
    const labels = [
      [packCopy(model.language).roleAttackLabel, card.attack],
      [packCopy(model.language).roleDefenseLabel, card.defense],
      [packCopy(model.language).roleSetPiecesLabel, card.setPieces],
    ] as const
    labels.forEach(([label, value], lineIndex) => {
      const lineY = lineStart + lineIndex * lineGap
      ctx.fillStyle = '#156341'
      ctx.font = fontString(700, labelSize, model.language, true)
      ctx.fillText(label.toUpperCase(), textX, lineY)
      ctx.fillStyle = '#263C32'
      ctx.font = fontString(500, valueSize, model.language)
      const valueX = textX
      const maxWidth = Math.max(220, cardWidth - 90 - (individual ? cardQrSize + 38 : 0))
      const lines = wrapLines(ctx, value, maxWidth, 1, direction)
      if (lines[0]) ctx.fillText(lines[0], valueX, lineY + valueSize + 3)
    })
    if (individual) {
      drawQrMatrix(ctx, individual, qrX, y + (cardHeight - cardQrSize) / 2, cardQrSize)
    }
  })
  ctx.direction = direction
  ctx.textAlign = ar ? 'right' : 'left'
  ctx.fillStyle = '#52675C'
  ctx.font = fontString(600, 23, model.language)
  ctx.fillText(packCopy(model.language).playerRoleCardsFooter, startX, H - 32, W - M * 2)
  if (model.isPro) {
    ctx.fillStyle = model.branding.primaryColor
    ctx.fillRect(0, H - 8, W, 8)
  }
  return target
}
