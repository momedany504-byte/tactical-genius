import {
  KIT_PATTERNS,
  PLAYER_DUTY_OPTIONS,
  PLAYER_INSTRUCTION_TAG_LABELS,
  PLAYER_POSITION_LABELS,
} from '@/domain'
import type {
  KitPatternId,
  MatchFormatId,
  PlayerDuty,
  PlayerInstructionTag,
  PlayerPosition,
} from '@/domain'

/**
 * The Match Day Pack is intentionally self-contained: every string it renders
 * (dialog, canvas and WhatsApp text) lives here instead of the global message
 * catalogue, so the pack can be translated and tested as one unit.
 */
export type PackLanguage = 'en' | 'ar'

const EN = {
  packTitle: 'Unified Match Day Pack',
  packDescription: 'Build a report, a tactical comparison, a player card and a WhatsApp brief from the current setup.',
  packLocalNote: 'Everything is generated locally in this browser. No upload is needed.',
  close: 'Close',
  tabListLabel: 'Match Day Pack sections',
  tabReport: 'Match Day Report',
  tabComparison: 'Before & After',
  tabPlayerCard: 'Player Card',
  tabBrief: 'WhatsApp Brief',
  reportIntro: 'A print-ready A4 PDF with the captured 3D board, your key notes and every player instruction.',
  comparisonIntro: 'A top-down before-and-after view exported as PNG. The source is chosen automatically from real workspace data.',
  playerCardIntro: 'A 1080 × 1920 vertical card ready for Reels, Shorts and Stories. Choose a player who is assigned to a lineup slot.',
  briefIntro: 'A ready-to-share tactical summary for WhatsApp. Edit the preview before copying or sending it.',
  reportTitleLabel: 'Report title',
  keyNotesLabel: 'Key notes',
  keyNotesHint: 'Shown under the tactical board. You can edit this before exporting.',
  reportAutoInstructionsNote: 'Player instructions are added automatically and grouped by team.',
  brandingLabel: 'Club Brand Kit',
  brandingApplied: 'Club Brand Kit styles only the PDF header, accents and footer. Player shirt colours in the captured board stay untouched.',
  brandingFallback: 'No saved Club Brand Kit. The PDF uses default Tactical Genius chrome.',
  brandingColorsLabel: 'Club Brand Kit colours',
  badgeA4Pdf: 'A4 PDF',
  badgePrintReady: 'Print-ready · 300 dpi',
  exportReport: 'Download Report PDF',
  preparingReport: 'Preparing PDF…',
  reportDownloaded: 'Report downloaded:',
  reportError: 'The report could not be exported. Check the 3D view and try again.',
  snapshotError: 'The 3D board could not be captured. Open the 3D view and try again; the other exports are still available.',
  matchDayReport: 'Match Day Report',
  reportKicker: 'Match Day Report',
  boardSectionTitle: 'Tactical board',
  keyNotesTitle: 'Key notes',
  playerInstructionsTitle: 'Player instructions',
  notesPlaceholder: 'Add the key match-day notes here before exporting.',
  instructionsEmpty: 'No assigned players or player instructions yet.',
  footerGeneratedBy: 'Generated in Tactical Genius',
  reportFooterLabel: 'Match Day Report',
  home: 'Home',
  away: 'Away',
  versus: 'vs',
  coachLabel: 'Coach',
  noFormation: 'No formation',
  comparisonTitle: 'Tactical comparison',
  comparisonUnavailableTitle: 'No comparison yet',
  comparisonUnavailable: 'A comparison needs at least two Studio keyframes with player positions, or a linked formation to use as the baseline.',
  comparisonKeyframesSource: 'Studio keyframes',
  comparisonFormationSource: 'Formation vs lineup',
  comparisonKeyframesDescription: 'First keyframe vs last keyframe of the current simulation timeline.',
  comparisonFormationDescription: "Each team's original formation slots vs the adjusted lineup.",
  comparisonBaselineLabel: 'Before',
  comparisonAdjustedLabel: 'After',
  comparisonFirstKeyframe: 'First keyframe',
  comparisonLastKeyframe: 'Last keyframe',
  comparisonOriginalSlots: 'Original formation slots',
  comparisonAdjustedLineup: 'Adjusted lineup',
  comparisonMovedSummary: '{moved} of {total} players moved',
  comparisonNoMovement: 'No player positions changed between the snapshots.',
  comparisonLegendMovement: 'Movement',
  comparisonFooter: 'Tactical comparison',
  comparisonPreviewAria: 'Before-and-after tactical comparison',
  comparisonExport: 'Download Comparison PNG',
  comparisonExporting: 'Exporting PNG…',
  comparisonDownloaded: 'Comparison downloaded:',
  comparisonError: 'The comparison could not be exported. Please try again.',
  comparisonRendering: 'Rendering comparison…',
  comparisonDescribeMethod: 'Built from live workspace data; no 3D capture is needed.',
  comparisonFramesSummary: 'Keyframes: {count} · first to last',
  playerCardSelectLabel: 'Assigned player',
  playerCardNoPlayerTitle: 'No assigned player yet',
  playerCardNoPlayer: 'Assign a player to a lineup slot in Studio to create a Player Card.',
  playerCardNoteLabel: 'Coaching note (optional)',
  playerCardNoteHint: 'Appears on the card. Clear it to leave the card without a note.',
  playerCardResetNote: "Use player's instruction",
  playerCardFormatHint: '1080 × 1920 · 9:16 for Reels, Shorts and Stories.',
  playerCardPreviewAria: 'Player card preview',
  playerCardRendering: 'Preparing card…',
  playerCardPreviewError: 'The player card preview could not be rendered.',
  exportPlayerCard: 'Download Player Card PNG',
  playerCardExporting: 'Exporting card…',
  playerCardDownloaded: 'Player card downloaded:',
  playerCardError: 'The player card could not be exported. Please try again.',
  playerCardCaptain: 'CAPTAIN',
  playerCardKicker: 'PLAYER CARD',
  playerCardNoteHeading: 'COACHING NOTE',
  playerCardFooter: 'Player Card',
  briefPreviewLabel: 'Editable brief preview',
  briefHint: 'Built from the current setup and key notes. Edit the text freely before copying or sharing.',
  briefPlaceholder: 'Write a brief here, or add players or notes in Studio and rebuild it.',
  copyBrief: 'Copy brief',
  copiedBrief: 'Brief copied.',
  copyFailed: 'Copy failed. Select the text and copy it manually.',
  openWhatsApp: 'Share on WhatsApp',
  regenerateBrief: 'Rebuild from current setup',
  briefEmpty: 'There is not enough for a brief yet. Add players or notes in Studio, or write in the preview.',
  briefCharacters: '{count} characters',
  briefLinkHint: 'WhatsApp opens in a new tab with the text pre-filled. You choose the recipient there.',
  briefIncludesAnalysis: 'Analysis summary included',
  briefFooter: 'Match Day Brief',
  analysisSummaryLabel: 'Analysis summary',
  noAssignedPlayersShort: 'No assigned players',
  tabPlayerRoles: 'Player Role Cards',
  playerRoleCardsTitle: 'Player Role Cards',
  playerRoleCardsEmpty: 'No assigned starting players yet. Add players to the lineup in Tactical Studio.',
  playerRoleCardsFooter: 'Read-only player roles · Scan a QR to open the mobile Match Day Brief',
  roleAttackLabel: 'Attack',
  roleDefenseLabel: 'Defense',
  roleSetPiecesLabel: 'Set Pieces',
  playerRolesIntro: 'One compact role card per starting player, with Attack, Defense and Set Pieces tasks. Individual QR codes are a Pro feature; Free cards use one team QR.',
  playerRolesQrHint: 'Create a share link to add scannable QR codes. Nothing is uploaded until you choose to create the link.',
  playerRolesCreateLink: 'Create QR links',
  playerRolesCreatingLink: 'Creating QR links…',
  playerRolesLinkReady: 'QR links are ready for the current brief.',
  playerRolesLinkError: 'The share link could not be created. Add the roles to the pack without QR codes or try again.',
  playerRolesPrint: 'Download Role Cards PDF',
  playerRolesPrinting: 'Preparing role cards…',
  playerRolesDownloaded: 'Role Cards downloaded:',
  playerRolesError: 'The role cards could not be exported. Please try again.',
  playerRolesTeamQr: 'Team brief QR',
  playerRolesPlayerQr: 'Player brief QR',
  playerRolesNoLink: 'No share link yet · QR codes appear after a link is created.',
} as const

export type PackCopyKey = keyof typeof EN

const AR: Record<PackCopyKey, string> = {
  packTitle: 'حزمة يوم المباراة الموحّدة',
  packDescription: 'أنشئ تقريراً ومقارنة تكتيكية وبطاقة لاعب وملخص واتساب من إعدادك الحالي.',
  packLocalNote: 'يُولَّد كل شيء محلياً في هذا المتصفح، دون رفع أي بيانات.',
  close: 'إغلاق',
  tabListLabel: 'أقسام حزمة يوم المباراة',
  tabReport: 'تقرير يوم المباراة',
  tabComparison: 'قبل وبعد',
  tabPlayerCard: 'بطاقة لاعب',
  tabBrief: 'ملخص واتساب',
  reportIntro: 'ملف PDF جاهز للطباعة بحجم A4 يضم اللقطة ثلاثية الأبعاد للوحة، وملاحظاتك الرئيسية، وتعليمات جميع اللاعبين.',
  comparisonIntro: 'مقارنة من الأعلى بين الإعداد الأساسي والإعداد المعدّل مع تصدير PNG. يُحدَّد المصدر تلقائياً من بيانات مساحة العمل الفعلية.',
  playerCardIntro: 'بطاقة رأسية بحجم 1080×1920 جاهزة للريلز والقصص. اختر لاعباً معيّناً في أحد مراكز التشكيلة.',
  briefIntro: 'ملخص تكتيكي جاهز للمشاركة عبر واتساب. عدّل المعاينة قبل النسخ أو الإرسال.',
  reportTitleLabel: 'عنوان التقرير',
  keyNotesLabel: 'الملاحظات الرئيسية',
  keyNotesHint: 'تظهر تحت اللوحة التكتيكية. يمكنك تعديلها قبل التصدير.',
  reportAutoInstructionsNote: 'تُضاف تعليمات اللاعبين تلقائياً ومجمّعة حسب الفريق.',
  brandingLabel: 'هوية النادي',
  brandingApplied: 'تُطبَّق هوية النادي على رأس ملف PDF ومحاذيره وتذييله فقط. ألوان قمصان اللاعبين في اللوحة الملتقطة تبقى كما هي.',
  brandingFallback: 'لا توجد هوية ناد محفوظة. يستخدم ملف PDF هوية Tactical Genius الافتراضية.',
  brandingColorsLabel: 'ألوان هوية النادي',
  badgeA4Pdf: 'A4 PDF',
  badgePrintReady: 'جاهز للطباعة · 300 dpi',
  exportReport: 'تنزيل تقرير PDF',
  preparingReport: 'جارٍ تجهيز PDF…',
  reportDownloaded: 'تم تنزيل التقرير:',
  reportError: 'تعذّر تصدير التقرير. تحقق من العرض ثلاثي الأبعاد وحاول مرة أخرى.',
  snapshotError: 'تعذّر التقاط اللوحة ثلاثية الأبعاد. افتح العرض ثلاثي الأبعاد وحاول مرة أخرى؛ وبقية الصادرات متاحة.',
  matchDayReport: 'تقرير يوم المباراة',
  reportKicker: 'تقرير يوم المباراة',
  boardSectionTitle: 'اللوحة التكتيكية',
  keyNotesTitle: 'الملاحظات الرئيسية',
  playerInstructionsTitle: 'تعليمات اللاعبين',
  notesPlaceholder: 'أضف ملاحظات يوم المباراة الرئيسية هنا قبل التصدير.',
  instructionsEmpty: 'لا يوجد لاعبون معيّنون أو تعليمات لاعبين بعد.',
  footerGeneratedBy: 'أُنشئ عبر Tactical Genius',
  reportFooterLabel: 'تقرير يوم المباراة',
  home: 'صاحب الأرض',
  away: 'الضيف',
  versus: 'ضد',
  coachLabel: 'المدرب',
  noFormation: 'بدون تشكيل',
  comparisonTitle: 'مقارنة تكتيكية',
  comparisonUnavailableTitle: 'لا تتوفر مقارنة بعد',
  comparisonUnavailable: 'تحتاج المقارنة إلى لقطتين مفتاحيتين على الأقل بمواقع لاعبين في الاستوديو، أو تشكيل مرتبط لاستخدامه كخط أساس.',
  comparisonKeyframesSource: 'من الإطارات المفتاحية للاستوديو',
  comparisonFormationSource: 'من التشكيل الأصلي إلى التشكيلة',
  comparisonKeyframesDescription: 'أول إطار مفتاحي مقابل آخر إطار في الخط الزمني الحالي للمحاكاة.',
  comparisonFormationDescription: 'المواقع الأصلية من التشكيل المرتبط بكل فريق مقابل التشكيلة المعدّلة الحالية.',
  comparisonBaselineLabel: 'قبل',
  comparisonAdjustedLabel: 'بعد',
  comparisonFirstKeyframe: 'أول إطار مفتاحي',
  comparisonLastKeyframe: 'آخر إطار مفتاحي',
  comparisonOriginalSlots: 'مراكز التشكيل الأصلية',
  comparisonAdjustedLineup: 'التشكيلة المعدّلة',
  comparisonMovedSummary: 'تحرّك {moved} من أصل {total} لاعباً',
  comparisonNoMovement: 'لم تتغيّر مواقع أي لاعب بين اللقطتين.',
  comparisonLegendMovement: 'اتجاه الحركة',
  comparisonFooter: 'مقارنة تكتيكية',
  comparisonPreviewAria: 'مقارنة تكتيكية قبل وبعد',
  comparisonExport: 'تنزيل صورة المقارنة PNG',
  comparisonExporting: 'جارٍ تصدير PNG…',
  comparisonDownloaded: 'تم تنزيل المقارنة:',
  comparisonError: 'تعذّر تصدير المقارنة. حاول مرة أخرى.',
  comparisonRendering: 'جارٍ رسم المقارنة…',
  comparisonDescribeMethod: 'مبنية من بيانات مساحة العمل الحية؛ ولا تحتاج إلى التقاط ثلاثي الأبعاد.',
  comparisonFramesSummary: 'عدد الإطارات المفتاحية: {count} · من الأول إلى الأخير',
  playerCardSelectLabel: 'اللاعب المعيّن',
  playerCardNoPlayerTitle: 'لا يوجد لاعب معيّن',
  playerCardNoPlayer: 'عيّن لاعباً في أحد مراكز التشكيلة داخل الاستوديو لإنشاء بطاقة لاعب.',
  playerCardNoteLabel: 'ملاحظة تدريبية (اختيارية)',
  playerCardNoteHint: 'تظهر على البطاقة. امسحها إن أردت بطاقة بلا ملاحظة.',
  playerCardResetNote: 'استخدام تعليمات اللاعب',
  playerCardFormatHint: '1080 × 1920 · 9:16 للريلز والقصص والفيديو القصير.',
  playerCardPreviewAria: 'معاينة بطاقة اللاعب',
  playerCardRendering: 'جارٍ تجهيز البطاقة…',
  playerCardPreviewError: 'تعذّر عرض معاينة البطاقة.',
  exportPlayerCard: 'تنزيل بطاقة اللاعب PNG',
  playerCardExporting: 'جارٍ تصدير البطاقة…',
  playerCardDownloaded: 'تم تنزيل البطاقة:',
  playerCardError: 'تعذّر تصدير بطاقة اللاعب. حاول مرة أخرى.',
  playerCardCaptain: 'قائد الفريق',
  playerCardKicker: 'بطاقة لاعب',
  playerCardNoteHeading: 'ملاحظة تدريبية',
  playerCardFooter: 'بطاقة لاعب',
  briefPreviewLabel: 'معاينة الملخص القابلة للتعديل',
  briefHint: 'يُلخّص الإعداد الحالي والملاحظات الرئيسية. عدّل النص كما تشاء قبل النسخ أو المشاركة.',
  briefPlaceholder: 'اكتب ملخصاً يدوياً، أو أضف لاعبين أو ملاحظات في الاستوديو ثم أعد البناء.',
  copyBrief: 'نسخ الملخص',
  copiedBrief: 'تم نسخ الملخص.',
  copyFailed: 'تعذّر النسخ. حدّد النص وانسخه يدوياً.',
  openWhatsApp: 'المشاركة عبر واتساب',
  regenerateBrief: 'إعادة البناء من الإعداد الحالي',
  briefEmpty: 'لا يوجد ما يكفي لإنشاء ملخص بعد. أضف لاعبين أو ملاحظات في الاستوديو، أو اكتب في المعاينة.',
  briefCharacters: '{count} حرفاً',
  briefLinkHint: 'يفتح واتساب في تبويب جديد والنص جاهز؛ وتختار المستلم هناك.',
  briefIncludesAnalysis: 'يتضمّن ملخص التحليل',
  briefFooter: 'ملخص يوم المباراة',
  analysisSummaryLabel: 'ملخص التحليل',
  noAssignedPlayersShort: 'لا يوجد لاعبون معيّنون',
  tabPlayerRoles: 'بطاقات أدوار اللاعبين',
  playerRoleCardsTitle: 'بطاقات أدوار اللاعبين',
  playerRoleCardsEmpty: 'لا يوجد لاعبون أساسيون معيّنون بعد. أضف اللاعبين إلى التشكيلة في الاستوديو التكتيكي.',
  playerRoleCardsFooter: 'أدوار اللاعبين للقراءة فقط · امسح رمز QR لفتح موجز يوم المباراة على الهاتف',
  roleAttackLabel: 'الهجوم',
  roleDefenseLabel: 'الدفاع',
  roleSetPiecesLabel: 'الكرات الثابتة',
  playerRolesIntro: 'بطاقة دور مدمجة لكل لاعب أساسي، تتضمن مهام الهجوم والدفاع والكرات الثابتة. رموز QR الفردية ميزة Pro، أما البطاقات المجانية فتستخدم رمز QR واحداً للفريق.',
  playerRolesQrHint: 'أنشئ رابط مشاركة لإضافة رموز QR قابلة للمسح. لا يُرفع أي شيء قبل اختيارك إنشاء الرابط.',
  playerRolesCreateLink: 'إنشاء روابط QR',
  playerRolesCreatingLink: 'جارٍ إنشاء روابط QR…',
  playerRolesLinkReady: 'روابط QR جاهزة للموجز الحالي.',
  playerRolesLinkError: 'تعذّر إنشاء رابط المشاركة. أضف الأدوار إلى الحزمة من دون رموز QR أو حاول مرة أخرى.',
  playerRolesPrint: 'تنزيل بطاقات الأدوار PDF',
  playerRolesPrinting: 'جارٍ تجهيز بطاقات الأدوار…',
  playerRolesDownloaded: 'تم تنزيل بطاقات الأدوار:',
  playerRolesError: 'تعذّر تصدير بطاقات الأدوار. حاول مرة أخرى.',
  playerRolesTeamQr: 'رمز QR لموجز الفريق',
  playerRolesPlayerQr: 'رمز QR لموجز اللاعب',
  playerRolesNoLink: 'لا يوجد رابط مشاركة بعد · تظهر رموز QR بعد إنشاء الرابط.',
}

export type PackCopy = Readonly<Record<PackCopyKey, string>>

export function packCopy(language: PackLanguage): PackCopy {
  return language === 'ar' ? AR : EN
}

export function packText(language: PackLanguage, key: PackCopyKey): string {
  return packCopy(language)[key]
}

/** Replaces `{name}` placeholders with values (missing values stay visible). */
export function packFormat(
  language: PackLanguage,
  key: PackCopyKey,
  values: Readonly<Record<string, string | number>>,
): string {
  return packText(language, key).replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = values[name]
    return value === undefined ? match : String(value)
  })
}

const POSITION_AR: Record<PlayerPosition, string> = {
  GK: 'حارس مرمى',
  LB: 'ظهير أيسر',
  LCB: 'قلب دفاع أيسر',
  CB: 'قلب دفاع',
  RCB: 'قلب دفاع أيمن',
  RB: 'ظهير أيمن',
  LWB: 'ظهير جناح أيسر',
  RWB: 'ظهير جناح أيمن',
  CDM: 'لاعب ارتكاز',
  CM: 'لاعب وسط',
  CAM: 'صانع ألعاب',
  LM: 'جناح أيسر',
  RM: 'جناح أيمن',
  LW: 'جناح مهاجم أيسر',
  RW: 'جناح مهاجم أيمن',
  CF: 'مهاجم مركزي',
  ST: 'مهاجم صريح',
}

const DUTY_AR: Record<PlayerDuty, string> = {
  defend: 'دفاع',
  support: 'مساندة',
  attack: 'هجوم',
}

const TAG_AR: Record<PlayerInstructionTag, string> = {
  'stay-wide': 'ابقَ واسعاً',
  'stay-narrow': 'ابقَ في العمق',
  'cut-inside': 'تحرك إلى العمق',
  overlap: 'تجاوز من الخارج',
  underlap: 'تجاوز من الداخل',
  'hold-position': 'حافظ على موقعك',
  'drop-deeper': 'تراجع إلى الخلف',
  'push-higher': 'تقدم إلى الأمام',
  'run-in-behind': 'انطلق خلف الدفاع',
  'show-for-ball': 'اقترب لاستلام الكرة',
  'press-aggressively': 'اضغط بقوة',
  'delay-press': 'أخّر الضغط',
  'man-mark': 'راقب لاعباً بعينه',
  'cover-space': 'غطِّ المساحة',
  'mark-posts': 'راقب القائمين',
  'sweeper-keeper': 'حارس متقدم',
  'stay-central': 'ابقَ في العمق الأوسط',
  'drift-wide': 'انحرف نحو الطرف',
  'come-short': 'اقترب للاستلام القصير',
  'drop-between-defenders': 'انزل بين المدافعين',
  'late-arrival-in-box': 'وصول متأخر لمنطقة الجزاء',
  'get-into-box': 'اقتحم منطقة الجزاء',
  'stay-forward': 'ابقَ متقدماً',
  'cut-passing-lanes': 'اقطع ممرات التمرير',
  'tackle-harder': 'التحم بقوة أكبر',
  'stay-back-while-attacking': 'ابقَ خلفياً أثناء الهجوم',
  'come-back-on-defence': 'ارتد للدفاع',
  'fly-keeper-join-build-up': 'تقدم الحارس / الانضمام للبناء',
  'shorter-passing': 'تمريرات أقصر',
  'direct-passing': 'تمريرات مباشرة',
  'take-risks': 'المجازفة',
  'hold-up-ball': 'احتفظ بالكرة',
  'dribble-more': 'مراوغة أكثر',
  'shoot-more-often': 'تسديد أكثر',
  'distribute-quickly': 'توزيع سريع',
}

const PATTERN_AR: Record<KitPatternId, string> = {
  solid: 'سادة',
  'vertical-stripes': 'خطوط رأسية',
  'horizontal-hoops': 'خطوط أفقية',
  halves: 'نصفان',
  'diagonal-sash': 'وشاح قطري',
  'contrast-sleeves': 'أكمام متباينة',
  chevron: 'شريط على شكل V',
  checkered: 'مربعات',
}

export function positionLabel(position: PlayerPosition, language: PackLanguage): string {
  return language === 'ar' ? POSITION_AR[position] : PLAYER_POSITION_LABELS[position]
}

export function dutyLabel(duty: PlayerDuty, language: PackLanguage): string {
  if (language === 'ar') return DUTY_AR[duty]
  return PLAYER_DUTY_OPTIONS.find((option) => option.value === duty)?.label ?? duty
}

export function instructionTagLabel(tag: PlayerInstructionTag, language: PackLanguage): string {
  return language === 'ar' ? TAG_AR[tag] : PLAYER_INSTRUCTION_TAG_LABELS[tag]
}

export function kitPatternLabel(pattern: KitPatternId, language: PackLanguage): string {
  if (language === 'ar') return PATTERN_AR[pattern]
  return KIT_PATTERNS.find((entry) => entry.id === pattern)?.label ?? pattern
}

export function formatLabel(format: MatchFormatId, language: PackLanguage): string {
  if (format === '5-a-side') return language === 'ar' ? 'خماسي الصالات' : 'Futsal'
  if (format === '7-a-side') return language === 'ar' ? 'سباعي الجانب' : '7-a-side'
  return language === 'ar' ? 'أحد عشر لاعباً' : '11-a-side'
}

export function dateLabel(date: Date, language: PackLanguage): string {
  const valid = Number.isFinite(date.getTime()) ? date : new Date()
  return valid.toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function teamHeading(teamName: string, side: 'home' | 'away', language: PackLanguage): string {
  const copy = packCopy(language)
  const sideLabel = copy[side]
  const name = teamName.trim() || sideLabel
  return name.toLocaleLowerCase() === sideLabel.toLocaleLowerCase() ? name : `${sideLabel} · ${name}`
}

export function teamDisplayName(teamName: string, side: 'home' | 'away', language: PackLanguage): string {
  return teamName.trim() || packCopy(language)[side]
}
