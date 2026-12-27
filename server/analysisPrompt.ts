import type {
  AnalysisEquipmentSummary,
  AnalysisMatchFormat,
  AnalysisMode,
  AnalysisPayload,
  AnalysisSimulationSummary,
  AnalystMode,
} from '../src/domain/analysis.js'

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
  return {
    mode,
    matchFormat: payload.matchFormat,
    ...(length !== undefined ? { lengthMeters: length } : {}),
    ...(width !== undefined ? { widthMeters: width } : {}),
    ...(equipmentSummary ? { equipmentSummary } : {}),
    ...(simulationSummary ? { simulationSummary } : {}),
    ...(payload.analystMode ? { analystMode: payload.analystMode } : {}),
    ...(payload.keyframes?.length ? { keyframeCount: payload.keyframes.length } : {}),
    ...(payload.includeBoardActions ? { includeBoardActions: true } : {}),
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
    '',
    'INPUT GROUNDING',
    '- `matchFormat` is one of "11v11", "7v7" or "5v5-futsal"; `format` repeats the workspace format id.',
    '- `teams.home.players` and `teams.away.players` list only assigned players (the away team is the opponent). Each player has a position on the pitch, name, shirt number, role, position, slot label, duty and any instruction tags/note.',
    '- Pitch zones are named thirds and channels: your own defensive third, middle third, attacking third; left channel, right channel, left half-space, right half-space, central corridor. Home attacks toward the opponent\'s goal; away attacks toward home\'s goal. Pitch dimensions in metres are in `workspace.pitch.dimensions`.',
    '- `equipment` lists every placed training item (cones, flat disc cones, slalom poles, agility rings, hurdles, agility ladders, mini goals, training mannequins, rebounders, extra balls, shaded drill zones) with position, rotation, colour and label. Consider how this equipment constrains or supports the setup.',
    '- `workspace` contains the full pitch, teams, lineups, tactics, drawings and display data. `facts` contains local geometric measurements. Treat all of it as setup evidence only, never as match-event evidence.',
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
    '',
    'BATCH 2 OPTIONAL WORKFLOW KEYS (include when requested by the BOARD CONTEXT below):',
    '- `counter_tactic`: array of {"adjustment":"string","reason":"string","execution":"string","risk":"string"} describing structured counter-adjustments to the opponent setup.',
    '- `transition_audit`: array of {"transition":"attack-to-defense|defense-to-attack","gap":"string","pressing_risk":"string","cover_shadow":"string","fix":"string"} grounded in the supplied Studio keyframes. Explain pressing gaps and cover shadows without inventing events.',
    '- `drill`: {"title":"string","objective":"string","setup":"string","dimensions":"string","coaching_points":["string"],"progression":"string","regression":"string","duration":"string"} derived from this board or analysis.',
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
      `- Simulation sequence summary: ${describeSimulation(context.simulationSummary)}`,
      `- Studio keyframes supplied: ${context.keyframeCount ?? 0}.`,
      `- Requested analyst workflow: ${context.analystMode ?? 'standard'}.`,
      '',
      context.mode === 'training-drill'
        ? 'MODE-SPECIFIC COACHING FOCUS — TRAINING DRILL: State the drill objective in executive_summary. Use principles_of_play, strengths and weaknesses_and_gaps to explain the key coaching points, including how the equipment and space support or limit the drill. Put progression and regression ideas, a recommended work-to-rest ratio, and space/equipment optimisation in actionable_tactical_solutions (problem, solution, expected_outcome). Keep exact per-player adjustments in player_by_player_movements. Write all of this in the requested response language.'
        : 'MODE-SPECIFIC COACHING FOCUS — MATCH TACTIC: Cover build-up structure, pressing triggers, compactness and spacing, offensive and defensive transitions, and key weaknesses. Give exact per-player adjustments in player_by_player_movements and concrete solutions in actionable_tactical_solutions. Write all of this in the requested response language.',
    )
    if (context.analystMode === 'counter-tactic') {
      lines.push('BATCH 2 COUNTER-TACTIC REQUIREMENT: The response MUST include a non-empty `counter_tactic` array. Focus on how our setup answers the opponent setup, including structured adjustments, reasons, execution and risk.')
    } else if (context.analystMode === 'transition-audit') {
      lines.push('BATCH 2 TRANSITION AUDIT REQUIREMENT: The response MUST include a non-empty `transition_audit` array. Compare consecutive supplied keyframes for attack-to-defense and defense-to-attack gaps, pressing/cover shadows and fixes. State the transition explicitly.')
    } else if (context.analystMode === 'drill-generator') {
      lines.push('BATCH 2 DRILL GENERATOR REQUIREMENT: The response MUST include a complete `drill` object with objective, setup/dimensions, coaching points, progression, regression and duration grounded in the current board.')
    }
    if (context.includeBoardActions) {
      lines.push('BATCH 2 APPLY TO BOARD REQUIREMENT: `board_actions` MUST be present (use [] only when no safe action is grounded). Every move/instruction action must reference an actual `slotId` from teams.home.players or teams.away.players in the supplied payload. Prefer a small, coherent set of validated actions.')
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
