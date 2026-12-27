import { describe, expect, it } from 'vitest'
import { EQUIPMENT_CATEGORIES, EQUIPMENT_ITEM_INFO, EQUIPMENT_TYPES } from '@/domain/equipment'
import { CAMERA_PRESETS } from '@/config/studio'
import { translate } from '../localization'

const ARABIC = /[\u0600-\u06FF]/

function expectArabic(key: string): void {
  const value = translate(key, 'ar')
  expect(value, `missing Arabic for "${key}"`).not.toBe(key)
  expect(value, `"${key}" has no Arabic script`).toMatch(ARABIC)
  expect(translate(key, 'en'), `English must stay unchanged for "${key}"`).toBe(key)
}

describe('localization for Training Equipment and the Tactical Operations Room', () => {
  it('localizes every camera preset label and tooltip, including the half-pitch views', () => {
    for (const preset of CAMERA_PRESETS) {
      expectArabic(preset.label)
      expectArabic(preset.description)
    }
    expect(translate('Attacking half', 'ar')).toBe('نصف الملعب الهجومي')
    expect(translate('Defending half', 'ar')).toBe('نصف الملعب الدفاعي')
  })

  it('localizes every equipment category, item, inspector and error string', () => {
    const keys = [
      'Training Equipment', 'Drag any item onto the pitch, or tap it to place it in the middle.',
      'Clear equipment', 'Drag onto the pitch', 'Equipment selected',
      'Open Training Equipment above the pitch to drag cones, goals, mannequins and more onto the pitch.',
      'Placed equipment', 'Rotation', 'Rotation degrees', 'Choose equipment colour', 'Equipment colour',
      'Colour presets', 'Set colour', 'Apply', 'Use a six-digit hex colour, such as #F59E0B.',
      'Delete equipment', 'Drag the item on the pitch to reposition it.',
      'This workspace has reached the training equipment limit. Delete an item before adding another.',
      ...EQUIPMENT_CATEGORIES.map((category) => category.label),
      ...EQUIPMENT_TYPES.map((type) => EQUIPMENT_ITEM_INFO[type].label),
    ]
    for (const key of new Set(keys)) expectArabic(key)
    expect(translate('Markings', 'ar')).toBe('العلامات الأرضية')
    expect(translate('Cones', 'ar')).toBe('الأقماع')
    expect(translate('Shaded Drill Zones', 'ar')).toBe('مناطق التدريب المظللة')
    expect(translate('Rebounder', 'ar')).toBe('حائط الارتداد')
  })

  it('localizes the Operations Room, stages, result sections and errors in Arabic', () => {
    const keys = [
      'Tactical Operations Room', 'Principles of Play', 'Local geometry', 'Instant geometric read',
      'Instant', 'Assigned', 'Team width', 'Team depth', 'Line spacing', 'Average depth', 'Avg depth',
      'Formation lines', 'No assigned players yet.', 'Centroid gap', 'Equipment', 'Pitch',
      'Goalkeeper', 'Defence', 'Midfield', 'Attack', 'Analysis in progress',
      'Reading positioning and spacing between lines',
      'Analyzing Principles of Play: in possession, pressing and transitions',
      'Tracking off-ball movements and gaps',
      'Formulating exact per-player tactical adjustments',
      'Clear saved analyses', 'Sign in to request an analysis.', 'Placed equipment:', 'Response language:', 'Arabic',
      'Executive Summary', 'In Possession', 'Out of Possession', 'Width', 'Depth', 'Support and Triangles',
      'Penetration', 'Goalkeeper Build-up Role', 'Compactness', 'Cover and Balance', 'Pressing Traps',
      'Rest Defense', 'Attack to Defense', 'Defense to Attack', 'Strengths and Gaps', 'Strengths',
      'Weaknesses and Gaps', 'Exploitable zone', 'Vulnerability zone', 'Player-by-Player Movements',
      'Current role', 'Off-ball movement', 'Trigger', 'Exact adjustment', 'Problem', 'Solution',
      'Expected outcome', 'Actionable Tactical Solutions', 'No entries returned.',
      'The analysis request could not be accepted. Please review your setup and try again.',
      'Daily analysis limit reached. Your limit resets tomorrow (UTC).',
      'An analysis is already pending for your account. Please wait for it to finish.',
      'Too many requests for now. Please wait a moment and try again.',
      'The analysis response could not be read. Please try again.',
      'Analysis is not available right now. Please try again in a moment.',
      'Analysis is not available yet. Please check back later.',
    ]
    for (const key of new Set(keys)) expectArabic(key)
    const stageKeys = [
      'Reading positioning and spacing between lines',
      'Analyzing Principles of Play: in possession, pressing and transitions',
      'Tracking off-ball movements and gaps',
      'Formulating exact per-player tactical adjustments',
    ]
    for (const stage of stageKeys) expect(translate(stage, 'ar')).not.toContain('playing')
    expect(translate('Tactical Operations Room', 'ar')).toBe('غرفة العمليات التكتيكية')
    expect(translate('Executive Summary', 'ar')).toBe('الملخص التنفيذي')
  })

  it('preserves surrounding whitespace, leaves English untouched and returns unknown text unchanged', () => {
    expect(translate('  Cones  ', 'ar')).toBe('  الأقماع  ')
    expect(translate('Executive Summary', 'en')).toBe('Executive Summary')
    expect(translate('unmapped analyst phrase', 'ar')).toBe('unmapped analyst phrase')
    expect(translate('  unmapped  ', 'ar')).toBe('  unmapped  ')
    expect(translate('4 players', 'ar')).toContain('لاعبين')
    expect(translate('1 player', 'ar')).toContain('لاعب')
  })

  it('localizes the saved-keyframe and automatic-simulation source badges', () => {
    for (const key of ['Saved Studio Frames', 'Auto Match Simulation']) expectArabic(key)
  })

  it('localizes the Live Lecture room, invite and fallback controls', () => {
    for (const key of [
      'Start Lecture', 'Join Lecture', 'Join a live lecture', 'Room code', 'Paste a room code or invite link',
      'Copy Invite Link', 'Copy Room Code', 'Rejoin', 'Open in New Tab',
      'Invite link copied.', 'Room code copied.', 'Could not copy the room code.',
      'Could not copy the invite link. Copy it from the address bar.',
      'Enter a valid room code or invite link.',
      'The meeting was disconnected. Rejoin to continue.',
      'Public video rooms are open to anyone with the invite link.',
    ]) expectArabic(key)
  })

  it('localizes the compact Live Lecture header, mini-player and Focus Screen controls', () => {
    for (const key of [
      'Focus Screen', 'Fullscreen', 'Exit Fullscreen', 'Lecture details', 'Leave',
      'Minimize', 'Minimize to pill', 'Expand', 'Return', 'participant', 'Live',
    ]) expectArabic(key)
  })

  it('localizes the Live Lecture host quota and active-room states', () => {
    for (const key of [
      'Unlimited',
      'Live Lecture daily limit reached (2 new lectures per 24 hours). You can still rejoin an existing room, or start a new lecture after 24 hours.',
      'You already have an active live lecture. Rejoin your existing room instead.',
      'You already have an active live lecture. Reopened your existing room.',
      'Live Lecture is temporarily unavailable. Please try again.',
      'Live Lecture sign-in could not be verified. Please try again.',
    ]) expectArabic(key)
    const remaining = translate('1/2 remaining today', 'ar')
    expect(remaining).not.toBe('1/2 remaining today')
    expect(remaining).toMatch(ARABIC)
  })

  it('localizes the tablet canvas broadcast controls and the new three-analysis quota', () => {
    for (const key of [
      'Broadcast board', 'Stop broadcast', 'Broadcast preview', 'Live board broadcast',
      'Broadcast is reconnecting…', 'Mute microphone', 'Unmute microphone',
      'Tablet broadcast is unavailable until Live Lecture connects.',
      'The 3D pitch is still loading. Wait a moment and try again.',
      'Broadcasting without microphone: permission was denied or no microphone is available.',
      'Could not start the board broadcast. Check microphone permission and try again.',
      'Daily limit reached (3 AI analyses per 24 hours). Please try again after 24 hours or review your saved analyses.',
    ]) expectArabic(key)
    expect(translate('Daily limit reached (3 AI analyses per 24 hours). Please try again after 24 hours or review your saved analyses.', 'ar')).toContain('3')
    expect(translate('Live Lecture daily limit reached (2 new lectures per 24 hours). You can still rejoin an existing room, or start a new lecture after 24 hours.', 'ar')).toContain('24')
  })

  it('localizes the simplified Account & workspace page and its short status badges', () => {
    for (const key of [
      'Your account, workspaces and team access.', 'Account', 'Team Members', 'More', 'Personal', 'Team', 'Open',
      'New Team Workspace', 'Preparing your workspace…', 'Sign in to sync across your devices.',
      'Cloud sync is not configured. Work stays on this device.',
      'Connect Cloud Sync to sync workspaces across your devices.', 'Team workspace created.',
      'Invitation role', 'Invite email', 'Analyst (read-only)', 'Coach (editor)', 'Create invite link',
      'Invite link', 'Created invite link', 'Copy link', 'The link works once for the invited email and expires in 7 days.',
      'Invite link copied.', 'Select and copy the invite link above.', 'Invite link created. It can be used once by the invited email.',
      'Members', 'Pending invitations', 'Cancel invitation', 'Invitation cancelled.',
      'Resolve sync conflict', 'Both copies changed since the last sync. Choose which one to keep.',
      'Recover interrupted sync', 'A save was interrupted. Restore the copy from before, or finish the interrupted restore.',
      'Older local data', 'This browser has older coaching data saved before accounts.',
      'Some older local project data could not be read. Download the backup before importing.',
      'Import into this account', 'Download backup', 'Keep hidden',
      'Older local data imported into this account. A backup was kept.',
      'Older local data stays hidden and untouched on this device.',
      'Your latest changes are still syncing. Stay online and try again before opening another workspace.',
    ]) expectArabic(key)
    expect(translate('Synced', 'ar')).toBe('متزامن')
    expect(translate('Saving…', 'ar')).toBe('جاري الحفظ…')
    expect(translate('Offline', 'ar')).toBe('بدون إنترنت')
  })

  it('localizes player representation, kit patterns, Drill Card and video export controls', () => {
    for (const key of [
      'Player representation', '3D Players', 'Discs', 'Show full 3D player models',
      'Show flat numbered tactical discs', 'Kit pattern', 'Pattern accent', 'Vertical stripes',
      'Horizontal hoops', 'Diagonal sash', 'Contrast sleeves', 'Chevron / V-band', 'Checkered',
      'Export Image (PNG)', 'Export Drill Card (PDF / PNG)', 'Export Drill Card', 'Drill Card',
      'Drill title', 'Tactical / technical objective', 'Coaching points', 'Download PNG', 'Download PDF',
      'Video export', 'Aspect ratio', '16:9 Landscape', '9:16 Reel', 'Video quality',
      '1080p Full HD', '720p Lite', 'Slow motion around key moment', 'Top title bar',
      'Mannequins in wall', 'Connect wall figures', 'Ladder rungs', 'Hurdle height (cm)',
      'Pair poles as a passing gate', 'Standard mini goal', 'Target goal', 'Zone shape',
    ]) expectArabic(key)
  })
})
