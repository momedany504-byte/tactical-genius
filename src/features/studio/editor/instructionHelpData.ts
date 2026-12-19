import type { PlayerDuty, PlayerInstructionTag } from '@/domain'

export interface InstructionExplanation {
  label: string
  en: string
  ar: string
}

/** Coach-facing explanations describe intent without claiming simulator enforcement. */
export const PLAYER_INSTRUCTION_HELP: Record<PlayerDuty | PlayerInstructionTag, InstructionExplanation> = {
  defend: { label: 'Defend', en: 'Prioritise protecting your team’s shape and goal when possession is lost.', ar: 'أعطِ الأولوية لحماية شكل الفريق والمرمى عند فقدان الكرة.' },
  support: { label: 'Support', en: 'Offer a balanced option that connects nearby teammates in possession.', ar: 'وفّر خياراً متوازناً لربط زملائك القريبين عند الاستحواذ.' },
  attack: { label: 'Attack', en: 'Look for advanced positions that support progression and goal threat.', ar: 'ابحث عن مواقع متقدمة تساعد على التقدم وتهديد المرمى.' },
  'stay-wide': { label: 'Stay wide', en: 'Hold close to the touchline to stretch the opposition and create space inside.', ar: 'ابقَ قريباً من خط التماس لتوسيع دفاع الخصم وفتح مساحة في العمق.' },
  'stay-narrow': { label: 'Stay narrow', en: 'Move closer to the centre to protect central lanes and support combinations.', ar: 'اقترب من وسط الملعب لحماية العمق ومساندة التمريرات القصيرة.' },
  'cut-inside': { label: 'Cut inside', en: 'Carry or move from a wide starting lane toward the centre.', ar: 'تحرك من الجهة نحو العمق بالكرة أو من دونها.' },
  overlap: { label: 'Overlap', en: 'Make a supporting run outside a teammate who has the ball.', ar: 'انطلق من خارج زميلك حامل الكرة لتوفير خيار هجومي على الطرف.' },
  underlap: { label: 'Underlap', en: 'Make a supporting run inside a teammate positioned wide.', ar: 'انطلق من الداخل بجوار زميلك الواسع لتوفير خيار بين الخطوط.' },
  'hold-position': { label: 'Hold position', en: 'Keep the assigned starting area while the team builds its shape.', ar: 'حافظ على منطقتك الأساسية لمساندة توازن الفريق.' },
  'drop-deeper': { label: 'Drop deeper', en: 'Start or move into a deeper supporting position.', ar: 'اتخذ موقعاً أعمق لمساندة البناء أو حماية المساحة خلفك.' },
  'push-higher': { label: 'Push higher', en: 'Take a more advanced position closer to the opposition goal.', ar: 'تقدم إلى موقع أعلى لزيادة الخيارات قرب مرمى الخصم.' },
  'run-in-behind': { label: 'Run in behind', en: 'Attack the space behind the opposing defensive line.', ar: 'انطلق نحو المساحة خلف خط دفاع الخصم.' },
  'show-for-ball': { label: 'Show for the ball', en: 'Move into a visible passing lane to offer a short option.', ar: 'تحرك إلى ممر تمرير واضح لتوفير خيار قريب لحامل الكرة.' },
  'press-aggressively': { label: 'Press aggressively', en: 'Close down the opponent quickly when the press is triggered.', ar: 'بادر إلى تقليص المسافة على الخصم عند بدء الضغط.' },
  'delay-press': { label: 'Delay press', en: 'Approach under control to slow the opponent and protect space.', ar: 'اقترب بحذر لإبطاء الخصم وحماية المساحة خلفك.' },
  'man-mark': { label: 'Man-mark', en: 'Stay responsible for a specific opposing player.', ar: 'تابع لاعباً محدداً من الخصم وقلّل المساحة المتاحة له.' },
  'cover-space': { label: 'Cover space', en: 'Prioritise protecting a zone or passing lane rather than following a player.', ar: 'أعطِ الأولوية لحماية منطقة أو ممر تمرير بدلاً من متابعة لاعب.' },
  'mark-posts': { label: 'Mark posts', en: 'Take responsibility for protecting the goalposts during a set piece.', ar: 'تولَّ حماية القائمين عند الكرات الثابتة.' },
  'sweeper-keeper': { label: 'Sweeper-keeper', en: 'Position to support the defence behind the back line.', ar: 'تمركز خلف خط الدفاع للاستعداد لتغطية الكرات المتجاوزة.' },
}
