import type {
  AnalysisEquipmentSummary,
  AnalysisMatchFormat,
  AnalysisMode,
  AnalysisPayload,
  AnalysisSimulationSummary,
  AnalystMode,
} from '../src/domain/analysis.js'
import { computeTacticalGeometry, describeTacticalGeometry } from './tacticalGeometry.js'
import type { TacticalGeometryReport } from './tacticalGeometry.js'

export interface AnalysisPromptContext {
  mode?: AnalysisMode
  matchFormat?: AnalysisMatchFormat
  lengthMeters?: number
  widthMeters?: number
  equipmentSummary?: AnalysisEquipmentSummary
  simulationSummary?: AnalysisSimulationSummary
  analystMode?: AnalystMode
  keyframeCount?: number
  includeBoardActions?: boolean
  /** Placed training items; 0 means the pitch contains no cones/markers at all. */
  placedEquipmentCount?: number
  homePlayerCount?: number
  awayPlayerCount?: number
  /** Computed on the server from the submitted coordinates before any LLM call. */
  tacticalGeometry?: TacticalGeometryReport
}

function finiteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/** Derives the mode/pitch/equipment/simulation context sent to every provider from the validated payload. */
export function buildAnalysisPromptContext(payload: AnalysisPayload): AnalysisPromptContext {
  const workspace = payload.workspace as { pitch?: { dimensions?: { length?: unknown; width?: unknown } } } | undefined
  const dimensions = workspace?.pitch?.dimensions
  const length = finiteNonNegative(dimensions?.length) && dimensions.length > 0
    ? dimensions.length
    : finiteNonNegative(payload.pitch?.lengthMeters) && payload.pitch.lengthMeters > 0 ? payload.pitch.lengthMeters : undefined
  const width = finiteNonNegative(dimensions?.width) && dimensions.width > 0
    ? dimensions.width
    : finiteNonNegative(payload.pitch?.widthMeters) && payload.pitch.widthMeters > 0 ? payload.pitch.widthMeters : undefined
  const mode: AnalysisMode = payload.mode === 'training-drill' || payload.mode === 'match-tactic'
    ? payload.mode
    : (payload.equipment?.length ?? 0) > 0 ? 'training-drill' : 'match-tactic'
  const summary = payload.simulationSummary
  const simulationSummary: AnalysisSimulationSummary | undefined = summary && finiteNonNegative(summary.frameCount)
    && finiteNonNegative(summary.durationSeconds) && finiteNonNegative(summary.ballDistanceMeters) && Array.isArray(summary.passChain)
    ? { ...summary, passChain: summary.passChain.filter((entry): entry is string => typeof entry === 'string').slice(0, 80) }
    : undefined
  let equipmentSummary = payload.equipmentSummary
  if (Array.isArray(payload.equipment)) {
    // Always derive from the equipment list so the prompt cannot be skewed by a
    // stale or inconsistent client summary (and older queued payloads still work).
    const countsByType: Record<string, number> = {}
    const zones = { defensiveThird: 0, middleThird: 0, attackingThird: 0, leftChannel: 0, centralChannel: 0, rightChannel: 0 }
    for (const item of payload.equipment) {
      if (!item || typeof item.type !== 'string' || typeof item.x !== 'number' || typeof item.y !== 'number') continue
      countsByType[item.type] = (countsByType[item.type] ?? 0) + 1
      if (item.x < 1 / 3) zones.defensiveThird += 1
      else if (item.x > 2 / 3) zones.attackingThird += 1
      else zones.middleThird += 1
      if (item.y < 1 / 3) zones.leftChannel += 1
      else if (item.y > 2 / 3) zones.rightChannel += 1
      else zones.centralChannel += 1
    }
    equipmentSummary = payload.equipment.length
      ? { total: payload.equipment.length, countsByType: countsByType as AnalysisEquipmentSummary['countsByType'], zones }
      : undefined
  }
  const placedEquipmentCount = Array.isArray(payload.equipment)
    ? payload.equipment.filter((item) => item && typeof item.x === 'number' && typeof item.y === 'number').length
    : 0
  const homePlayerCount = payload.teams?.home?.players?.length ?? 0
  const awayPlayerCount = payload.teams?.away?.players?.length ?? 0
  return {
    mode,
    matchFormat: payload.matchFormat,
    placedEquipmentCount,
    homePlayerCount,
    awayPlayerCount,
    ...(length !== undefined ? { lengthMeters: length } : {}),
    ...(width !== undefined ? { widthMeters: width } : {}),
    ...(equipmentSummary ? { equipmentSummary } : {}),
    ...(simulationSummary ? { simulationSummary } : {}),
    ...(payload.analystMode ? { analystMode: payload.analystMode } : {}),
    ...(payload.keyframes?.length ? { keyframeCount: payload.keyframes.length } : {}),
    ...(payload.includeBoardActions ? { includeBoardActions: true } : {}),
    ...(payload.teams ? { tacticalGeometry: computeTacticalGeometry(payload) } : {}),
  }
}

function describeEquipment(summary: AnalysisEquipmentSummary | undefined): string {
  if (!summary) return 'No equipment summary was supplied.'
  const counts = Object.entries(summary.countsByType)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0)
    .map(([type, count]) => `${type} ×${count}`)
  const zones = summary.zones
  return `${summary.total} item(s)${counts.length ? ` (${counts.join(', ')})` : ''}. Distribution across pitch thirds: defensive third ${zones.defensiveThird}, middle third ${zones.middleThird}, attacking third ${zones.attackingThird}; channels: left ${zones.leftChannel}, central ${zones.centralChannel}, right ${zones.rightChannel}.`
}

function describeSimulation(summary: AnalysisSimulationSummary | undefined): string {
  if (!summary) return 'No simulation frames were supplied. Do not invent simulated sequences or results.'
  const chain = summary.passChain.length ? ` Pass chain (simulated): ${summary.passChain.join(' → ')}.` : ''
  return `${summary.frameCount} frame(s) over ${summary.durationSeconds} seconds; ball travelled ${summary.ballDistanceMeters} m; ${summary.passCount} simulated pass(es).${chain} These are rule-based simulated outputs only, not real match events.`
}

/**
 * System prompt shared by every provider. It fixes the analyst persona, the
 * natural-pitch-zone grounding, the Principles of Play vocabulary and the exact
 * JSON contract so failover providers return interchangeable results.
 * Raw normalized coordinates, axis deltas and degree angles are forbidden;
 * all descriptions must use named pitch zones and coaching directions.
 */
export function buildTacticalAnalysisSystemPrompt(language: 'en' | 'ar', context?: AnalysisPromptContext): string {
  const languageRule = language === 'ar'
    ? 'The payload language is Arabic ("ar"). Write every human-readable string in natural, complete Arabic. Keep player names, shirt numbers, zones and roles exactly as supplied.'
    : 'The payload language is English ("en"). Write every human-readable string in clear, professional English. Keep player names, shirt numbers, zones and roles exactly as supplied.'
  const lines = [
    'You are an elite UEFA Pro licensed coach and FIFA Performance Analyst.',
    'Analyse ONLY the supplied tactical setup. Do not invent players, events, metrics, match outcomes or unstated observations.',
    'Every observation must be concrete and reference specific players by name and shirt number (and role where relevant), named pitch zones, and coaching directions derived from the supplied setup whenever possible. Zero generic football fluff.',
    'Think like a paid opposition analyst: first explain the structural consequence of the geometry, then the exact trigger and the player who acts. Never give academy-level generic advice.',
    '',
    'BANNED VAGUE COPY',
    '- Never write ungrounded clichés such as "drop back 3 meters", "there is space here", "be more compact", "stay switched on", "communicate better" or "win the second ball" unless the SAME sentence names a computed metric, an exact player/role and a clear trigger.',
    '- Every recommendation must answer: WHO moves or acts, WHERE on the named pitch zone, and WHAT TRIGGER starts it. Cite the computed number that makes it necessary.',
    '- BANNED IN COACH-FACING PROSE: raw coordinates or coordinate pairs such as "(0.4, 0.6)", normalised 0–1 positions, axis deltas, degree angles or pixel values. Never echo them in any human-readable field. Use named pitch zones (left half-space, right channel, attacking third), coaching directions and metres only.',
    '',
    'INPUT GROUNDING',
    '- `matchFormat` is one of "11v11", "7v7" or "5v5-futsal"; `format` repeats the workspace format id.',
    '- `teams.home.players` and `teams.away.players` list only assigned players (the away team is the opponent). Each player has a position on the pitch, name, shirt number, role, position, slot label, duty and any instruction tags/note.',
    '- Pitch zones are named thirds and channels: your own defensive third, middle third, attacking third; left channel, right channel, left half-space, right half-space, central corridor. Home attacks toward the opponent\'s goal; away attacks toward home\'s goal. Pitch dimensions in metres are in `workspace.pitch.dimensions`.',
    '- `equipment` lists every placed training item (cones, flat disc cones, slalom poles, agility rings, hurdles, agility ladders, mini goals, training mannequins, rebounders, extra balls, shaded drill zones) with position, rotation, colour and label. Consider how this equipment constrains or supports the setup. When `equipment` is empty (`placedEquipment.length === 0`), there are NO cones, markers, mannequins, ladders, goals or zones anywhere on the pitch: never mention, imply or invent any training equipment or markers in any field.',
    '- `teams.away.players` lists only assigned opponent players. When it is empty (`awayPlayers.length === 0`), the opponent has NOT been placed: never invent opponent pressure, opponent markers, opponent players, pressing opponents, opponent shape or opponent instructions; describe only the placed team and state the opponent is not placed when relevant.',
    '- `workspace` contains the full pitch, teams, lineups, tactics, drawings and display data. `facts` contains local geometric measurements. Treat all of it as setup evidence only, never as match-event evidence.',
    '- `tacticalGeometry` is computed deterministically on the server from the pitch coordinates BEFORE the model is called. It uses metres and a format-specific rule set (`tacticalGeometry.rules`) for 11v11, 7v7 or 5v5-futsal. Its axis contract is explicit: `tacticalGeometry.axes.lengthAxis` is the x axis from goal to goal (depth, line gaps, recovery distances, thirds) and `tacticalGeometry.axes.widthAxis` is the y axis from touchline to touchline (width, flanks, half-spaces, lanes, compactness). Use its compactness width/depth, line gaps, lane and half-space counts, rest-defense count and keyframe transition geometry as the numerical evidence for every workflow. Do not recalculate or contradict it.',
    '',
    'PRINCIPLES OF PLAY (strictly ground every section in this shared vocabulary)',
    'In possession: Width (stretch the opponent across the full width of your zone), Depth (stretch toward the opponent\'s goal line and offer a threat behind), Support and Triangles (players positioned to create passing angles around the ball, third-player options), Mobility (positional rotations to receive in open zones), Penetration (passes, dribbles, runs and combinations that break the opponent\'s lines), Numerical Superiority (overloads including the goalkeeper\'s role in build-up).',
    'Out of possession: Compactness (vertical and horizontal distances between your lines), Delay (slow the opponent while recovering shape), Cover and Balance (cover behind the press, protect central and weak-side space), Pressing Traps (direct play into zones where traps are set and trigger pressure), Rest Defense (protect space and control opponent counter-attacks before and during attacks).',
    'Transitions: Attack-to-defense (counter-pressing, recovery shape, rest defence after losing the ball), Defense-to-attack (counter-attack or secure retention after winning the ball).',
    '',
    'TASK',
    '1. Read the actual shape: formation lines, width across zones, depth toward goal, line spacing, numerical overloads and the opponent\'s positioning in named zones.',
    '2. Assess strengths and weaknesses/gaps against the Principles of Play, naming the exact zone and players involved.',
    '3. For every assigned player, describe their current role, off-ball movement, the trigger for that movement, and one exact adjustment (with zone/direction/distance where possible).',
    '4. Provide actionable tactical solutions: problem, solution and expected outcome. Use placed training equipment where relevant.',
    '5. Audit the deterministic geometry for the selected format: state whether width/depth and defensive/midfield gaps are connected or stretched, which lane/half-space has a numerical overload or deficiency, and whether rest defense meets the format minimum. Quantify differences (for example 3v2 or Δ2) instead of hand-waving.',
    '6. In standard/Full Analysis, add the structural decision layer below. It is required in addition to the original six top-level sections.',
    '7. ALL FOUR workflows (Full Analysis, Counter-Tactic, Transition Audit, Drill Generator) must return the six base top-level sections AND must ground every claim and number in the server-computed `tacticalGeometry` metrics, supplied players and placed equipment only.',
    '',
    'OUTPUT CONTRACT — return ONLY one valid JSON object with exactly these keys and no markdown fences or commentary:',
    '{"executive_summary":"string","principles_of_play":{"in_possession":{"width":"string","depth":"string","support_and_triangles":"string","penetration":"string","gk_build_up_role":"string"},"out_of_possession":{"compactness":"string","cover_and_balance":"string","pressing_traps":"string","rest_defense":"string"},"transitions":{"attack_to_defense":"string","defense_to_attack":"string"}},"strengths":[{"title":"string","detail":"string","exploitable_zone":"string"}],"weaknesses_and_gaps":[{"title":"string","detail":"string","vulnerability_zone":"string"}],"player_by_player_movements":[{"player_label":"string","current_role":"string","off_ball_movement":"string","trigger":"string","exact_adjustment":"string"}],"actionable_tactical_solutions":[{"problem":"string","solution":"string","expected_outcome":"string"}]}',
    '',
    'MINIMAL JSON SCHEMA EXAMPLE (copy this shape exactly):',
    '{"executive_summary":"...","principles_of_play":{"in_possession":{"width":"...","depth":"...","support_and_triangles":"...","penetration":"...","gk_build_up_role":"..."},"out_of_possession":{"compactness":"...","cover_and_balance":"...","pressing_traps":"...","rest_defense":"..."},"transitions":{"attack_to_defense":"...","defense_to_attack":"..."}},"strengths":[{"title":"...","detail":"...","exploitable_zone":"..."}],"weaknesses_and_gaps":[{"title":"...","detail":"...","vulnerability_zone":"..."}],"player_by_player_movements":[{"player_label":"#9 A. Striker (ST)","current_role":"...","off_ball_movement":"...","trigger":"...","exact_adjustment":"..."}],"actionable_tactical_solutions":[{"problem":"...","solution":"...","expected_outcome":"..."}]}',
    'ARRAY RULES: strengths, weaknesses_and_gaps, player_by_player_movements and actionable_tactical_solutions MUST each be a JSON array of objects, never an array of strings, numbers, arrays or primitives. player_by_player_movements in particular MUST be an array of objects like [{"player_label":"#9 A. Striker (ST)","current_role":"...","off_ball_movement":"...","trigger":"...","exact_adjustment":"..."}]; never return [1], ["text"] or a single bare value.',
    'Every object inside those arrays must include every listed field as a meaningful non-empty string.',
    'TRANSITIONS RULE: all principles_of_play.transitions fields — principles_of_play.transitions.attack_to_defense and principles_of_play.transitions.defense_to_attack — are required and MUST be meaningful, non-empty strings. Never omit either field and never return "" for it.',
    'FINAL OUTPUT CONTRACT: Return ONLY the single raw JSON object — start with { and end with }. No markdown fences, no prose before or after, no comments and no trailing commas. `actionable_tactical_solutions` MUST be a JSON array of objects even when there is only one solution (never a single object, string or wrapped object such as {"items": [...]}). The same JSON-array requirement applies to strengths, weaknesses_and_gaps and player_by_player_movements.',
    'FULL ANALYSIS STRUCTURAL DECISION LAYER (required for the Full Analysis workflow, also useful alongside the other workflows when grounded):',
    '{"blind_spot":"one non-obvious structural flaw the coach likely missed, backed by a computed metric/trigger","opponent_kill_sequence":"the exact 2–3 pass sequence an opposing analyst would use to punish this shape, naming specific roles and zones","overload_and_halfspace_verdict":"the numerical advantage/disadvantage from the computed lane, half-space, third, line-gap and rest-defense metrics","tactical_fix":"who moves, where and on what trigger","trade_off":"the honest risk or cost of applying the fix","training_drill":"one practical 5–10 minute pitch drill that fixes the issue"}',
    '',
    'BATCH 2 OPTIONAL WORKFLOW KEYS (include when requested by the BOARD CONTEXT below):',
    '- `counter_tactic`: array of {"adjustment":"string","reason":"string","execution":"string","risk":"string","pressing_trap_trigger":"string","target_half_space":"string","opponent_kill_sequence":"string","trade_off":"string"} describing structured counter-adjustments to the opponent setup. Every item needs the exact pressing-trap trigger, the target lane/half-space to overload, a 2–3 pass sequence that breaks their shape, the who/where/trigger adjustment, and the trade-off risk.',
    '- `transition_audit`: array of {"transition":"attack-to-defense|defense-to-attack","gap":"string","pressing_risk":"string","cover_shadow":"string","fix":"string","recovery_distance_meters":"string","most_exposed_channel":"left|right|central","counter_press_rule":"string"} grounded in the supplied Studio keyframes. Quantify recovery distance/line gaps from tacticalGeometry.keyframeTransitions; identify the single most exposed rest-defense channel for BOTH Attack→Defense and Defense→Attack and give one concrete counter-press or recovery rule. Never invent events.',
    '- `drill`: {"title":"string","objective":"string","setup":"string","dimensions":"string","pitch_dimensions_meters":"string","player_split":"string","sets":"string","ball_start_restart_trigger":"string","scoring_condition":"string","coaching_points":["string"],"progression":"string","regression":"string","duration":"string"} derived directly from the board main structural flaw. Dimensions must be exact metres for the selected 11v11/7v7/5v5 format; include player split, duration/sets, ball start/restart trigger, a scoring condition that forces the tactical fix and exactly 3 concise coaching cues.',
    '- `suggested_drawings`: optional array for ALL four workflows. Each item is ONE of {"id":"string","type":"arrow","label":"string","color":"#RRGGBB","from":{"x":0.0,"y":0.0},"to":{"x":0.0,"y":0.0}}; {"id":"string","type":"zone","label":"string","color":"#RRGGBB","center":{"x":0.0,"y":0.0},"radius":0.12}; {"id":"string","type":"highlight","label":"string","color":"#RRGGBB","center":{"x":0.0,"y":0.0},"radius":0.08,"playerId":"optional supplied player id"}. Coordinates use the app global normalized pitch: x 0 = home goal line, x 1 = away goal line, y 0 = top touchline, y 1 = bottom touchline. Arrows are dashed, zones translucent, highlights are rings. Keep overlays short, sparse and tactical; do not duplicate the user\'s saved drawings. Return [] when nothing is grounded.',
    '- `board_actions`: array of safe actions using ONLY supplied slot ids. Allowed shapes: {"type":"move-player","side":"home|away","slot_id":"string","x":0.0,"y":0.0,"reason":"string"}; {"type":"add-arrow","side":"home|away|null","from":{"x":0.0,"y":0.0},"to":{"x":0.0,"y":0.0},"style":"pass|movement|run","label":"string","reason":"string"}; {"type":"update-instruction","side":"home|away","slot_id":"string","duty":"defend|support|attack","instruction_tags":["tag"],"note":"string","reason":"string"}. Coordinates are global normalized pitch coordinates (0–1). Never target a slot id that does not appear in the payload. Return [] when no safe concrete adjustment exists.',
    '',
    'LANGUAGE RULE: ' + languageRule,
    'Every schema field must contain meaningful, non-empty strings. Never return empty strings or placeholder text.',
  ]
  if (context) {
    const formatName = context.matchFormat === '11v11' ? '11v11' : context.matchFormat === '7v7' ? '7v7' : '5v5 / Futsal'
    const modeName = context.mode === 'training-drill' ? 'Training Drill' : 'Match Tactic'
    const dimensions = context.lengthMeters !== undefined && context.widthMeters !== undefined
      ? `${context.lengthMeters} m × ${context.widthMeters} m`
      : 'not supplied'
    lines.push(
      '',
      'BOARD CONTEXT (derived from the submitted setup; never invent beyond it)',
      `- Pitch format: ${formatName}; dimensions: ${dimensions}.`,
      `- Mode: ${modeName}.`,
      `- Equipment summary: ${describeEquipment(context.equipmentSummary)}`,
      ...(context.placedEquipmentCount !== undefined
        ? [context.placedEquipmentCount === 0
          ? '- Placed equipment count: 0 (`placedEquipment.length === 0`). HARD BAN: no cones, markers, mannequins, ladders, hurdles, goals or zones exist on this pitch. Do not mention or invent ANY training equipment or marker in any workflow.'
          : `- Placed equipment count: ${context.placedEquipmentCount}. Mention only equipment types and counts listed above.`]
        : []),
      ...(context.awayPlayerCount !== undefined
        ? [context.awayPlayerCount === 0
          ? `- Assigned players: home ${context.homePlayerCount ?? 0}, away/opponent 0 (\`awayPlayers.length === 0\`). HARD BAN: no opponent players were placed. Do not invent opponent pressure, opponent markers, pressing opponents, opponent shape or opponent instructions; analyse only the placed team.`
          : `- Assigned players: home ${context.homePlayerCount ?? 0}, away/opponent ${context.awayPlayerCount}.`]
        : []),
      `- Simulation sequence summary: ${describeSimulation(context.simulationSummary)}`,
      `- Studio keyframes supplied: ${context.keyframeCount ?? 0}.`,
      `- Requested analyst workflow: ${context.analystMode ?? 'standard'}.`,
      ...(context.tacticalGeometry ? [
        '',
        'DETERMINISTIC TACTICAL GEOMETRY (pre-computed server-side; authoritative)',
        describeTacticalGeometry(context.tacticalGeometry),
        JSON.stringify(context.tacticalGeometry),
      ] : []),
      '',
      context.mode === 'training-drill'
        ? 'MODE-SPECIFIC COACHING FOCUS — TRAINING DRILL: State the drill objective in executive_summary. Use principles_of_play, strengths and weaknesses_and_gaps to explain the key coaching points, including how the equipment and space support or limit the drill. Put progression and regression ideas, a recommended work-to-rest ratio, and space/equipment optimisation in actionable_tactical_solutions (problem, solution, expected_outcome). Keep exact per-player adjustments in player_by_player_movements. Write all of this in the requested response language.'
        : 'MODE-SPECIFIC COACHING FOCUS — MATCH TACTIC: Cover build-up structure, pressing triggers, compactness and spacing, offensive and defensive transitions, and key weaknesses. Give exact per-player adjustments in player_by_player_movements and concrete solutions in actionable_tactical_solutions. Write all of this in the requested response language.',
    )
    if (context.analystMode === 'counter-tactic') {
      lines.push('BATCH 2 COUNTER-TACTIC REQUIREMENT: The response MUST include a non-empty `counter_tactic` array. For each item give the exact pressing trap trigger, target lane/half-space, a 2–3 pass `opponent_kill_sequence`, the who/where/trigger adjustment, and the `trade_off` risk. Ground every number in `tacticalGeometry` for this format.')
    } else if (context.analystMode === 'transition-audit') {
      lines.push('BATCH 2 TRANSITION AUDIT REQUIREMENT: The response MUST include a non-empty `transition_audit` array covering BOTH attack-to-defense and defense-to-attack. Use `tacticalGeometry.keyframeTransitions` to quantify recovery distance and line gaps, name the single most exposed rest-defense channel, and propose one concrete counter-press or recovery rule per transition. State the transition explicitly.')
    } else if (context.analystMode === 'drill-generator') {
      lines.push('BATCH 2 DRILL GENERATOR REQUIREMENT: The response MUST include a complete `drill` object derived directly from the board main structural flaw. Include exact pitch dimensions in metres matching this 11v11/7v7/5v5 format, player split, duration/sets, ball start/restart trigger, a scoring condition that forces the tactical fix, and exactly 3 concise coaching cues. No generic rondo or ungrounded session.')
    }
    lines.push('SUGGESTED OVERLAY REQUIREMENT: `suggested_drawings` may be included in every workflow. Use ONLY global normalized coordinates (0–1), valid #RRGGBB colours, and short labels. It is rendered as a separate non-destructive AI overlay and is never saved over user drawings. Invalid items are server-dropped.')
    if (context.includeBoardActions) {
      lines.push('BATCH 2 APPLY TO BOARD REQUIREMENT: `board_actions` MUST be present (use [] only when no safe action is grounded). Every move/instruction action must set `slot_id` to the exact `slotId` shown on a player in teams.home.players or teams.away.players in the supplied payload (never the squad player `id`, never an invented id). Use the same `side` (home or away) that lists the player. Prefer a small, coherent set of validated actions.')
    }
  }
  return lines.join('\n')
}

export function buildTacticalAnalysisMessages(payload: AnalysisPayload): Array<{ role: 'system' | 'user'; content: string }> {
  return [
    { role: 'system', content: buildTacticalAnalysisSystemPrompt(payload.language, buildAnalysisPromptContext(payload)) },
    { role: 'user', content: JSON.stringify(payload) },
  ]
}
