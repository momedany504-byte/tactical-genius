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
  'mark-posts': { label: 'Mark posts', en: 'Take responsibility for protecting the goalposts on dead-ball deliveries.', ar: 'تولَّ حماية القائمين عند الكرات الساكنة.' },
  'sweeper-keeper': { label: 'Sweeper-keeper', en: 'Position to support the defence behind the back line and sweep through balls when possession is in your own half; scaled to every pitch format.', ar: 'تمركز خلف خط الدفاع لمساندة الدفاع وتغطية الكرات المتجاوزة عند وجود الكرة في نصف ملعبك؛ يتناسب مع كل صيغة ملعب.' },
  'stay-central': { label: 'Stay central', en: 'Keep to a central lane within about a quarter of the pitch width — suited to strikers, central midfielders and centre-backs.', ar: 'ابقَ في ممر مركزي ضمن نحو ربع عرض الملعب — مناسب للمهاجمين ولاعبي الوسط المركزيين وقلوب الدفاع.' },
  'drift-wide': { label: 'Drift wide', en: 'Move toward the flank to offer a wide option and stretch the opposition defence.', ar: 'انحرف نحو الطرف لتوفير خيار واسع وتوسيع دفاع الخصم.' },
  'come-short': { label: 'Come short', en: 'Drop toward the ball carrier to offer a close, accessible passing option.', ar: 'اقترب من حامل الكرة لتوفير خيار تمرير قصير وقريب.' },
  'drop-between-defenders': { label: 'Drop between defenders', en: 'When your team builds from its own third, a central midfielder drops between the centre-backs to form a back three.', ar: 'عند بناء اللعب من الثلث الدفاعي، ينزل لاعب الوسط المركزي بين قلبي الدفاع لتشكيل خط خلفي ثلاثي.' },
  'late-arrival-in-box': { label: 'Late arrival in box', en: 'Time a delayed run to arrive around the penalty area as the attack develops.', ar: 'توقّت انطلاقة متأخرة للوصول إلى محيط منطقة الجزاء مع تطور الهجمة.' },
  'get-into-box': { label: 'Get into box', en: 'Attack spaces inside the penalty area when the team reaches the final third.', ar: 'اقتحم المساحات داخل منطقة الجزاء عند وصول الفريق إلى الثلث الأخير.' },
  'stay-forward': { label: 'Stay forward', en: 'Stay high and do not track back past halfway while the opponent has possession.', ar: 'ابقَ متقدماً ولا ترتد إلى ما خلف منتصف الملعب أثناء استحواذ الخصم.' },
  'cut-passing-lanes': { label: 'Cut passing lanes', en: 'Occupy the passing vector between the ball carrier and the most dangerous forward option.', ar: 'اغلق ممر التمرير بين حامل الكرة وأخطر خيار هجومي للخصم.' },
  'tackle-harder': { label: 'Tackle harder', en: 'Engage tighter and step into challenges with a wider tackle radius.', ar: 'اقترب أكثر واندفع في الالتحامات بنطاق تدخل أوسع.' },
  'stay-back-while-attacking': { label: 'Stay back while attacking', en: 'Hold position no further forward than halfway while your team is in possession.', ar: 'ابقَ خلف منتصف الملعب قدر الإمكان أثناء استحواذ فريقك على الكرة.' },
  'come-back-on-defence': { label: 'Come back on defence', en: 'Recover deeper and narrower toward your own goal when possession is lost.', ar: 'ارتد أعمق وأقرب إلى العمق نحو مرماك عند فقدان الاستحواذ.' },
  'fly-keeper-join-build-up': { label: 'Fly keeper / Join build-up', en: 'Goalkeeper advances to become an extra build-up player. The advance scales with pitch length: strongest in 5-a-side futsal, moderate in 7-a-side and bounded in 11-a-side.', ar: 'يتقدم حارس المرمى ليصبح لاعب بناء إضافياً. يتناسب التقدم مع طول الملعب: الأقوى في خماسي الصالات، ومتوسط في سباعي الجانب، ومحدود في الحادي عشر.' },
  'shorter-passing': { label: 'Shorter passing', en: 'Prefer close, shorter passing options when on the ball.', ar: 'فضّل خيارات التمرير القصيرة والقريبة عند حيازة الكرة.' },
  'direct-passing': { label: 'Direct passing', en: 'Look for longer forward passes and quicker progression up the pitch.', ar: 'ابحث عن تمريرات أمامية أطول وتقدم أسرع نحو مرمى الخصم.' },
  'take-risks': { label: 'Take risks', en: 'Attempt more ambitious, penetrating passes even at the cost of turnovers.', ar: 'جرّب تمريرات أكثر جرأة واختراقاً حتى لو زاد خطر فقدان الكرة.' },
  'hold-up-ball': { label: 'Hold up ball', en: 'Shield and pause on the ball to let runners join the attack.', ar: 'احمِ الكرة وتمهّل عليها لإتاحة الوقت للاعبين للانضمام إلى الهجمة.' },
  'dribble-more': { label: 'Dribble more', en: 'Carry the ball forward more often and at higher speed.', ar: 'واصل التقدم بالكرة مرات أكثر وبسرعة أعلى.' },
  'shoot-more-often': { label: 'Shoot more often', en: 'Take on shooting positions and shots earlier in the final third.', ar: 'ابحث عن مواقع التصويب وسدد مبكراً في الثلث الأخير.' },
  'distribute-quickly': { label: 'Distribute quickly', en: 'Goalkeepers and defenders release the ball sooner after winning it — thresholds tighten in smaller formats.', ar: 'يمرر الحراس والمدافعون الكرة أسرع بعد استخلاصها — وتصبح العتبات أقصر في الصيغ الأصغر.' },
}
