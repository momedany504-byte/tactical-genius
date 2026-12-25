import { useEffect, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
export type Language = 'en' | 'ar'
const messages: Record<string, string> = {
  'Dashboard': 'لوحة التحكم', 'Tactical Studio': 'الاستوديو التكتيكي', 'Squad Builder': 'إعداد الفريق', 'Sessions': 'الحصص',
  'Live Lecture': 'المحاضرة المباشرة',
  'Match Simulator': 'محاكي المباراة', 'Performance Analysis': 'تحليل الأداء', 'Account and workspace': 'الحساب ومساحة العمل',
  'Account & workspace': 'الحساب ومساحة العمل', 'Create account': 'إنشاء حساب', 'Sign in': 'تسجيل الدخول', 'Sign out': 'تسجيل الخروج',
  'Open navigation': 'فتح قائمة التنقل', 'Close navigation': 'إغلاق قائمة التنقل', 'Collapse sidebar': 'طي القائمة الجانبية', 'Expand sidebar': 'توسيع القائمة الجانبية',
  'Football Intelligence': 'ذكاء كرة القدم', 'Coach workspace': 'مساحة عمل المدرب', 'Your account': 'حسابك', 'Your coaching account': 'حسابك التدريبي',
  'Sign in to sync': 'سجّل الدخول للمزامنة', 'Your shared workspace': 'مساحة العمل المشتركة', 'Select a workspace': 'اختر مساحة عمل',
  'Shared coaching data': 'بيانات التدريب المشتركة', 'Create a workspace': 'إنشاء مساحة عمل', 'Workspace setup': 'إعداد مساحة العمل',
  'Choose a saved copy': 'اختر نسخة محفوظة', 'Review before syncing': 'راجع النسخ قبل المزامنة', 'This device': 'هذا الجهاز',
  'Shared workspace': 'مساحة العمل المشتركة', 'Use this device’s copy': 'استخدم نسخة هذا الجهاز', 'Use shared copy': 'استخدم النسخة المشتركة',
  'Review copies': 'مراجعة النسخ', 'Refresh copy review': 'تحديث مراجعة النسخ', 'Download device copy': 'تنزيل نسخة الجهاز',
  'Download shared copy': 'تنزيل النسخة المشتركة', 'Download project JSON': 'تنزيل بيانات المشروع JSON', 'Import workspace JSON': 'استيراد مساحة العمل JSON',
  'Export coaching report': 'تصدير تقرير التدريب', 'Saved safely': 'حفظ آمن', 'Local changes save on this device first.': 'تُحفظ التغييرات على هذا الجهاز أولاً.',
  'Cloud status changes to Synced only after confirmation.': 'تظهر حالة المزامنة بعد تأكيد الحفظ السحابي.',
  'Offline edits stay local and retry when you reconnect.': 'تبقى التعديلات دون اتصال على الجهاز وتُزامن عند عودة الاتصال.',
  'Create workspace': 'إنشاء مساحة عمل', 'Create a clear match plan': 'أنشئ خطة مباراة واضحة', 'Choose your match format': 'اختر صيغة المباراة',
  'Start with a coaching task': 'ابدأ بمهمة تدريبية', 'Resume a session': 'تابع حصة تدريبية', 'Set up your squad': 'جهّز فريقك',
  'Review a simulation': 'راجع المحاكاة', 'Create a plan': 'أنشئ خطة', 'Create a tactical plan': 'أنشئ خطة تكتيكية',
  'Add a squad': 'أضف فريقاً', 'Open a saved simulation': 'افتح محاكاة محفوظة', 'Pitch reference': 'مرجع الملعب',
  'Planning tools': 'أدوات التخطيط', 'Tactical drawing tools': 'أدوات الرسم التكتيكي',
  'More tools': 'المزيد من الأدوات', 'Select': 'تحديد', 'Pass': 'تمريرة', 'Movement': 'تحرك', 'Run': 'انطلاق',
  'Pressing zone': 'منطقة الضغط', 'Drawing colour': 'لون الرسم', 'Choose drawing colour': 'اختر لون الرسم', 'HEX value (optional)': 'رمز اللون HEX (اختياري)',
  'Reset view': 'إعادة ضبط العرض', 'Live pitch': 'الملعب المباشر', 'Perspective': 'منظور', 'Official spec': 'مواصفات رسمية',
  'Training spec': 'مواصفات تدريبية', 'Camera presets': 'زوايا الكاميرا', 'Build': 'البناء', 'About this build': 'حول هذا الإصدار',
  'Format specifications': 'مواصفات الصيغ', 'Delivery roadmap': 'خارطة التطوير', 'Local mode': 'الوضع المحلي',
  'Your data': 'بياناتك', 'Cloud setup': 'إعداد السحابة', 'Connect your Supabase project': 'اربط مشروع Supabase',
  'Online': 'متصل', 'Offline': 'دون اتصال', 'Syncing': 'جارٍ التزامن', 'Synced': 'تمت المزامنة', 'Conflict to resolve': 'تعارض يحتاج إلى حل',
  'Saved on this device': 'محفوظ على هذا الجهاز', 'Syncing changes…': 'جارٍ مزامنة التغييرات…',
  'Saved scenario review': 'مراجعة السيناريو المحفوظ', 'Review the 3D run': 'راجع المحاكاة ثلاثية الأبعاد',
  'Saved run': 'محاكاة محفوظة', 'Frame': 'إطار', 'Saved run totals': 'إجمالي المحاكاة المحفوظة',
  'Passing, zones and workload': 'التمرير والمناطق والجهد', 'Pass completion': 'دقة التمرير', 'Drawn-zone entries': 'دخول المناطق المرسومة',
  'Player distance': 'مسافة اللاعبين', 'Possession': 'الاستحواذ', 'Event evidence': 'بيانات الأحداث', 'Drawn-zone activity': 'نشاط المناطق المرسومة',
  'Participant totals': 'إجمالي المشاركين', 'Workload by player': 'جهد كل لاعب', 'Saved run comparison': 'مقارنة المحاكاة المحفوظة',
  'Compare equal-duration runs': 'قارن محاكاة متساوية المدة', 'Baseline run': 'المحاكاة الأساسية', 'Alternative run': 'المحاكاة البديلة',
  'Compare runs': 'قارن المحاكاة', 'Coach-entered attributes': 'سمات أدخلها المدرب', 'Data coverage': 'تغطية البيانات',
  'Imported match datasets': 'بيانات المباريات المستوردة', 'Export this report': 'تصدير هذا التقرير', 'Choose run': 'اختر محاكاة',
  'Player': 'اللاعب', 'Side': 'الفريق', 'Runs': 'المحاكاة', 'Distance': 'المسافة', 'Metric': 'المقياس',
  'Completed passes': 'التمريرات المكتملة', 'Attempted passes': 'التمريرات المنفذة', 'Zone entries': 'دخول المناطق',
  'Team distance': 'مسافة الفريق', 'Press engagements': 'مواقف الضغط', 'Alternative − baseline': 'البديلة − الأساسية',
  'From simulation runs': 'من المحاكاة', 'Coach-entered': 'أدخله المدرب', 'Simulation events': 'أحداث المحاكاة',
  'Saved Studio Frames': 'إطارات الاستوديو المحفوظة', 'Auto Match Simulation': 'محاكاة المباراة التلقائية',
  'Saved sessions': 'الحصص المحفوظة', 'Saved squads': 'الفرق المحفوظة', 'Custom formations': 'التشكيلات المخصصة',
  'Email': 'البريد الإلكتروني', 'Password': 'كلمة المرور', 'Already have an account? Sign in': 'لديك حساب؟ سجّل الدخول',
  'Restore copy from before': 'استعادة النسخة السابقة',
  'Finish restoring selected copy': 'إكمال استعادة النسخة المحددة', 'Download JSON backup': 'تنزيل نسخة احتياطية JSON',
  'Planning': 'التخطيط', 'Team management': 'إدارة الفريق', 'Analysis': 'التحليل', 'Workspaces': 'مساحات العمل',
  'Prepare your squad, map the key movements, and rehearse the plan before match day.': 'جهّز فريقك، وحدد التحركات المهمة، وتدرّب على الخطة قبل يوم المباراة.',
  'Build the plan.': 'ضع الخطة.', 'Read the game.': 'اقرأ مجريات اللعب.', 'Open Tactical Studio': 'افتح الاستوديو التكتيكي',
  'Explore format specs': 'استعرض مواصفات صيغ المباريات', 'Your plans and squad stay close at hand': 'خططك وفريقك في متناول يدك',
  'Pick up where your last plan left off': 'تابع من حيث توقفت في خطتك الأخيرة', 'Add players and build a matchday group': 'أضف اللاعبين وجهّز قائمة المباراة',
  'Open a saved rehearsal and its results': 'افتح محاكاة محفوظة وراجع نتائجها', 'Set your shape and map key movements': 'اختر التشكيلة وحدد التحركات المهمة',
  'Keep sessions, squads, formations and simulator work available across your signed-in devices.': 'احفظ الحصص والفرق والتشكيلات والمحاكاة بين أجهزتك بعد تسجيل الدخول.',
  'Sign in, then select a workspace to sync your project and simulator library.': 'سجّل الدخول ثم اختر مساحة عمل لمزامنة مشروعك ومكتبة المحاكاة.',
  'Connect Supabase when your workspace is configured. You can keep working locally and export backups.': 'اربط Supabase بعد إعداد مساحة العمل. يمكنك مواصلة العمل محلياً وتنزيل نسخ احتياطية.',
  'Your work stays on this device until cloud access is configured and a workspace is selected.': 'يبقى عملك على هذا الجهاز حتى إعداد السحابة واختيار مساحة عمل.',
  'Review both copies and choose which to use. Sync starts only after that choice.': 'راجع النسختين واختر النسخة المطلوبة. تبدأ المزامنة بعد اختيارك.',
  'Create a workspace below. Then review the copies before syncing.': 'أنشئ مساحة عمل أدناه، ثم راجع النسخ قبل المزامنة.',
  'Sign in to see your shared workspaces.': 'سجّل الدخول لعرض مساحات العمل المشتركة.',
  'A workspace is the shared home for your team’s coaching plans.': 'مساحة العمل هي المكان المشترك لخطط تدريب فريقك.',
  'For example, First Team': 'مثال: الفريق الأول', 'No shared copy yet': 'لا توجد نسخة مشتركة بعد',
  'Both copies are preserved in recovery storage. Download either complete JSON bundle before choosing.': 'تم حفظ النسختين للاسترداد. نزّل أي حزمة JSON كاملة قبل الاختيار.',
  'sessions': 'حصص', 'simulator records': 'سجلات محاكاة',
  'Choose which saved copy to recover': 'اختر النسخة المحفوظة للاسترداد',
  'A reload interrupted a workspace restore. The before and target copies are still recorded in the sync journal.': 'توقفت استعادة مساحة العمل بعد إعادة التحميل. ما زالت النسخة السابقة والنسخة المستهدفة محفوظتين في سجل المزامنة.',
  'A single revision-checked snapshot per workspace allows all permitted members to read the same project and simulator library across devices.': 'تتيح نسخة محفوظة واحدة لكل مساحة عمل للأعضاء المصرح لهم استخدام المشروع ومكتبة المحاكاة عبر الأجهزة.',
  'Your coaching workspace': 'مساحة عملك التدريبية', 'Plan, rehearse and review your next match.': 'خطط وتدرّب وراجع مباراتك القادمة.',
  'Drawing selected': 'تم تحديد الرسم', 'Player selected': 'تم تحديد اللاعب', 'No selection': 'لا يوجد تحديد',
  'drawings': 'رسومات', 'Clear drawings': 'مسح الرسومات', 'Undo': 'تراجع', 'Redo': 'إعادة',
  'Format reference': 'مرجع الصيغ', 'Official dimensions behind every environment': 'الأبعاد الرسمية لكل ملعب',
  'Live data': 'بيانات مباشرة', 'Confirm': 'تأكيد', 'Cancel': 'إلغاء',
  'Coach Workspace': 'مساحة عمل المدرب', 'Squads': 'الفرق', 'Formations': 'التشكيلات', 'Tactical Library': 'المكتبة التكتيكية', 'AI Tactical Analyst': 'المحلل التكتيكي بالذكاء الاصطناعي',
  'My squads': 'فرقي', 'Create squad': 'إنشاء فريق', 'Add player': 'إضافة لاعب', 'Create formation': 'إنشاء تشكيلة', 'Saved formations': 'التشكيلات المحفوظة',
  'Create session': 'إنشاء حصة', 'No sessions match your search.': 'لا توجد حصص تطابق البحث.', 'Import JSON project': 'استيراد مشروع JSON', 'Open Studio': 'فتح الاستوديو', 'Duplicate': 'إنشاء نسخة', 'Delete': 'حذف', 'Rename': 'إعادة تسمية', 'Rename session': 'إعادة تسمية الحصة', 'Save now': 'حفظ الآن', 'Saved locally': 'محفوظ محلياً', 'Saving…': 'جارٍ الحفظ…', 'Memory only': 'في الذاكرة فقط', 'Save failed': 'تعذّر الحفظ', 'Unsaved changes': 'تغييرات غير محفوظة',
  'No matching library items. Create a squad or custom formation to begin.': 'لا توجد عناصر تطابق البحث. أنشئ فريقاً أو تشكيلة مخصصة للبدء.', 'Create or edit squads': 'إنشاء الفرق أو تعديلها', 'Create or edit formations': 'إنشاء التشكيلات أو تعديلها', 'Edit details': 'تعديل التفاصيل', 'Library item name': 'اسم عنصر المكتبة', 'Protected preset': 'إعداد مسبق محمي',
  'Squad library': 'مكتبة الفرق', 'Kit colours': 'ألوان الزي', 'Move player': 'نقل اللاعب', 'Player profile': 'ملف اللاعب', 'Player name': 'اسم اللاعب', 'Shirt number': 'رقم القميص', 'Positions': 'المراكز', 'Tactical role (optional)': 'الدور التكتيكي (اختياري)', 'Home': 'صاحب الأرض', 'Away': 'الضيف', 'No Studio team is currently linked to this squad.': 'لا يرتبط أي فريق في الاستوديو بهذه التشكيلة حالياً.', 'The player profile is permanently removed from this squad in the current session.': 'سيُحذف ملف اللاعب نهائياً من هذه التشكيلة في الحصة الحالية.', 'They are not currently listed in any Studio lineup or bench.': 'اللاعب غير مدرج حالياً في أي تشكيلة أو دكة بالاستوديو.', 'positions, role, attributes and photo are kept.': 'ستبقى المراكز والدور والسمات والصورة محفوظة.',
  'Format': 'الصيغة', 'Player duty': 'مهمة اللاعب', 'Instruction tags': 'تعليمات اللاعب', 'Player instructions': 'تعليمات اللاعب', 'Team notes': 'ملاحظات الفريق', 'Player note': 'ملاحظة اللاعب', 'Apply player instructions': 'تطبيق تعليمات اللاعب', 'Apply team tactics': 'تطبيق تكتيكات الفريق', 'Home team tactics': 'تكتيكات الفريق المضيف', 'Away team tactics': 'تكتيكات الفريق الضيف', 'Mentality': 'العقلية', 'Build-up': 'بناء اللعب', 'Pressing': 'الضغط', 'Width': 'العرض', 'Defensive line': 'خط الدفاع', 'Transition': 'التحول',
  'Defend': 'دفاع', 'Support': 'مساندة', 'Attack': 'هجوم', 'Very defensive': 'دفاعي جداً', 'Defensive': 'دفاعي', 'Balanced': 'متوازن', 'Attacking': 'هجومي', 'Very attacking': 'هجومي جداً', 'Short build-up': 'بناء قصير', 'Mixed build-up': 'بناء متنوع', 'Direct': 'مباشر', 'Low block': 'كتلة منخفضة', 'Mid block': 'كتلة متوسطة', 'High press': 'ضغط عالٍ', 'Narrow': 'ضيق', 'Normal': 'عادي', 'Wide': 'واسع', 'Low line': 'خط منخفض', 'Mid line': 'خط متوسط', 'High line': 'خط متقدم', 'Counter-attack': 'هجوم مرتد', 'Rest defence': 'تأمين دفاعي',
  'Stay wide': 'ابقَ واسعاً', 'Stay narrow': 'ابقَ في العمق', 'Cut inside': 'تحرك إلى العمق', 'Overlap': 'تجاوز من الخارج', 'Underlap': 'تجاوز من الداخل', 'Hold position': 'حافظ على موقعك', 'Drop deeper': 'تراجع إلى الخلف', 'Push higher': 'تقدم إلى الأمام', 'Run in behind': 'انطلق خلف الدفاع', 'Show for the ball': 'اقترب لاستلام الكرة', 'Press aggressively': 'اضغط بقوة', 'Delay press': 'أخّر الضغط', 'Man-mark': 'راقب لاعباً بعينه', 'Cover space': 'غطِّ المساحة', 'Mark posts': 'راقب القائمين', 'Sweeper-keeper': 'حارس متقدم',
  'Stay wide — Hold close to the touchline to stretch the opposition and create space inside.': 'ابقَ قريباً من خط التماس لتوسيع دفاع الخصم وفتح مساحة في العمق.',
  'Stay narrow — Move closer to the centre to protect central lanes and support combinations.': 'اقترب من وسط الملعب لحماية العمق ومساندة التمريرات القصيرة.',
  'Cut inside — Carry or move from a wide starting lane toward the centre.': 'تحرك من الجهة نحو العمق بالكرة أو من دونها.',
  'Overlap — Make a supporting run outside a teammate who has the ball.': 'انطلق من خارج زميلك حامل الكرة لتوفير خيار هجومي على الطرف.',
  'Underlap — Make a supporting run inside a teammate positioned wide.': 'انطلق من الداخل بجوار زميلك الواسع لتوفير خيار بين الخطوط.',
  'Hold position — Keep the assigned starting area while the team builds its shape.': 'حافظ على منطقتك الأساسية لمساندة توازن الفريق.',
  'Drop deeper — Start or move into a deeper supporting position.': 'اتخذ موقعاً أعمق لمساندة البناء أو حماية المساحة خلفك.',
  'Push higher — Take a more advanced position closer to the opposition goal.': 'تقدم إلى موقع أعلى لزيادة الخيارات قرب مرمى الخصم.',
  'Run in behind — Attack the space behind the opposing defensive line.': 'انطلق نحو المساحة خلف خط دفاع الخصم.',
  'Show for the ball — Move into a visible passing lane to offer a short option.': 'تحرك إلى ممر تمرير واضح لتوفير خيار قريب لحامل الكرة.',
  'Press aggressively — Close down the opponent quickly when the press is triggered.': 'بادر إلى تقليص المسافة على الخصم عند بدء الضغط.',
  'Delay press — Approach under control to slow the opponent and protect space.': 'اقترب بحذر لإبطاء الخصم وحماية المساحة خلفك.',
  'Man-mark — Stay responsible for a specific opposing player.': 'تابع لاعباً محدداً من الخصم وقلّل المساحة المتاحة له.',
  'Cover space — Prioritise protecting a zone or passing lane rather than following a player.': 'أعطِ الأولوية لحماية منطقة أو ممر تمرير بدلاً من متابعة لاعب.',
  'Mark posts — Take responsibility for protecting the goalposts during a set piece.': 'تولَّ حماية القائمين عند الكرات الثابتة.',
  'Stay wide — ابقَ قريباً من خط التماس لتوسيع دفاع الخصم وفتح مساحة في العمق.': 'ابقَ قريباً من خط التماس لتوسيع دفاع الخصم وفتح مساحة في العمق.',
  'Player instructions · ': 'تعليمات اللاعب · ', 'Tactical drawings': 'الرسومات التكتيكية', 'Choose a drawing tool above the pitch to add your first annotation.': 'اختر أداة رسم أعلى الملعب لإضافة أول توضيح تكتيكي.',  'Dashed line': 'خط متقطع', 'Apply style': 'تطبيق النمط', 'Add note': 'إضافة ملاحظة',  'More tactical drawing tools': 'المزيد من أدوات الرسم التكتيكي',
  'Passing line': 'خط تمرير', 'Directed line showing a pass between players.': 'خط يوضح اتجاه التمرير بين اللاعبين.', 'Movement arrow': 'سهم حركة', 'Player movement from one position to another.': 'حركة اللاعب من موقع إلى آخر.', 'Running path': 'مسار انطلاق', 'Multi-point curved run, such as a third-man run or overlap.': 'مسار انطلاق متعدد النقاط، مثل انطلاق اللاعب الثالث أو التجاوز.',  'Straight line marking the back line or a compact unit.': 'خط مستقيم يحدد خط الدفاع أو تماسك المجموعة.',  'Polygon area where the team looks to trap or press.': 'منطقة يحاول الفريق فيها محاصرة الخصم أو الضغط عليه.', 'Tactical area': 'منطقة تكتيكية', 'Polygon area highlighting a space to attack or protect.': 'منطقة تكتيكية يركز فيها الفريق على الهجوم أو الحماية.', 'Freehand': 'رسم حر', 'Text note': 'ملاحظة نصية',
   'Broadcast': 'بث تلفزيوني', 'Tactical': 'تكتيكي', 'Low touchline': 'منخفض على خط التماس', 'End-to-end': 'من طرف إلى طرف',  'Pitch standard': 'معيار الملعب', 'Render quality': 'جودة العرض', 'High': 'عالية', 'Performance': 'الأداء',     '3D viewport unavailable': 'العرض ثلاثي الأبعاد غير متاح', 'Graphics context lost': 'انقطع سياق الرسوميات', 'Reload 3D view': 'إعادة تحميل العرض ثلاثي الأبعاد', 'The 3D scene could not be rendered': 'تعذّر عرض المشهد ثلاثي الأبعاد',  'From simulation run frames': 'من إطارات المحاكاة', 'From simulation run events': 'من أحداث المحاكاة',
  'Your tactical sessions': 'حصصك التكتيكية', 'Manage sessions': 'إدارة الحصص', 'No sessions yet. Create one to save a coaching plan.': 'لا توجد حصص بعد. أنشئ حصة لحفظ خطة تدريبية.',  'No Studio team currently uses this formation, so no lineups change.': 'لا يستخدم أي فريق في الاستوديو هذه التشكيلة حالياً، لذلك لن تتغير التشكيلات.',
   'Rule-based · simulated': 'محاكاة بقواعد محددة', 'Phase 6 · Rule-based simulation': 'المرحلة ٦ · محاكاة بقواعد محددة', 'Scenario name': 'اسم السيناريو', 'Starting possession': 'الاستحواذ عند البداية', 'Duration · seconds': 'المدة · بالثواني', 'Tick · seconds': 'الفاصل · بالثواني', 'Random seed': 'بذرة عشوائية', 'Ball · length': 'موضع الكرة · الطول', 'Ball · width': 'موضع الكرة · العرض', 'Save snapshot': 'حفظ السيناريو', 'Run simulation': 'تشغيل المحاكاة', 'Working…': 'جارٍ التنفيذ…', 'Export scenario JSON': 'تصدير السيناريو JSON', 'Import scenario JSON': 'استيراد السيناريو JSON', 'New snapshot': 'سيناريو جديد', 'No saved scenarios yet. Save a workspace snapshot to start a local library.': 'لا توجد سيناريوهات محفوظة. احفظ نسخة من مساحة العمل لبدء مكتبة محلية.', 'Deterministic playback': 'عرض بإعادة تشغيل ثابتة', 'Restart': 'إعادة البدء', 'Pause': 'إيقاف مؤقت', 'Replay': 'إعادة التشغيل', 'Play': 'تشغيل', 'Simulation timeline': 'الخط الزمني للمحاكاة', 'No rule events occurred in this run.': 'لم تقع أحداث مسجلة بالقواعد في هذه المحاكاة.', 'Ball entered a drawn zone': 'دخلت الكرة منطقة مرسومة', 'Final third entry': 'دخول الثلث الأخير', 'run saved': 'محاكاة محفوظة', 'Setup': 'إعداد', 'Compare': 'مقارنة',
     'Loading saved simulation runs…': 'جارٍ تحميل المحاكاة المحفوظة…', 'No completed simulation runs': 'لا توجد محاكاة مكتملة', 'Performance summaries need saved source data': 'تحتاج ملخصات الأداء إلى بيانات محفوظة', 'Passing, drawn zones and workload': 'التمرير والمناطق المرسومة والجهد', 'These summaries appear after a real workspace is run and saved in Match Simulator.': 'تظهر هذه الملخصات بعد تشغيل مساحة عمل فعلية وحفظها في محاكي المباراة.', 'Open Match Simulator': 'افتح محاكي المباراة',
   'Phase 7 · Grounded analysis': 'المرحلة ٧ · تحليل مستند إلى البيانات', 'Evidence-linked · server required': 'مرتبط بالأدلة · يتطلب خادماً', 'Analysis request': 'طلب التحليل', 'Review actual setup': 'مراجعة الإعداد الفعلي', 'Local history': 'السجل المحلي', 'Validated analyses': 'التحليلات المعتمدة', 'No validated analyses in this browser yet.': 'لا توجد تحليلات معتمدة في هذا المتصفح بعد.', 'Run server analysis': 'تشغيل التحليل عبر الخادم', 'Requesting analysis…': 'جارٍ طلب التحليل…', 'Analysis scope': 'نطاق التحليل', 'Active workspace structure': 'بنية مساحة العمل النشطة', 'Endpoint': 'نقطة الاتصال', 'Severity': 'درجة الخطورة', 'Suggested adjustment:': 'التعديل المقترح:', 'Evidence:': 'الأدلة:', 'Tactical findings': 'النتائج التكتيكية', 'No findings were returned for the supplied evidence.': 'لم تُرجع الأدلة المقدمة أي نتائج.',
  'Sessions on this device': 'الحصص على هذا الجهاز', 'Device storage': 'تخزين الجهاز', 'Your workspaces': 'مساحات عملك', 'Workspace name': 'اسم مساحة العمل',
  'Sign out with device copy only': 'تسجيل الخروج مع الاحتفاظ بنسخة الجهاز فقط',
  'Your device copy could not be confirmed. You are still signed in; export a backup and retry.': 'تعذّر تأكيد حفظ نسخة الجهاز. ما زلت مسجّل الدخول؛ نزّل نسخة احتياطية ثم حاول مجدداً.',
  'Your work is saved on this device, but the shared workspace has not confirmed the latest changes. Retry sync, or choose “Sign out with device copy only”.': 'حُفظ عملك على هذا الجهاز، لكن مساحة العمل المشتركة لم تؤكد آخر التغييرات. أعد المزامنة أو اختر «تسجيل الخروج مع الاحتفاظ بنسخة الجهاز فقط».',
  'Signed out. Your device and shared workspace copies are saved.': 'تم تسجيل الخروج. حُفظت نسخة الجهاز ونسخة مساحة العمل المشتركة.',
  'Signed out. Your work is saved on this device only; it will not appear on another device until you sync a workspace.': 'تم تسجيل الخروج. حُفظ عملك على هذا الجهاز فقط، ولن يظهر على جهاز آخر حتى تزامن مساحة عمل.',
  'Needs attention': 'يتطلب الانتباه', 'Retry sync': 'إعادة محاولة المزامنة',
  'No workspace selected. Work is saved on this browser and device only.': 'لم يتم اختيار مساحة عمل. يُحفظ العمل في هذا المتصفح وعلى هذا الجهاز فقط.',
  'Until you select a workspace, work is saved on this browser and device only.': 'حتى تختار مساحة عمل، يُحفظ العمل في هذا المتصفح وعلى هذا الجهاز فقط.',
  'Unsynced changes may not appear on another device.': 'قد لا تظهر التغييرات غير المتزامنة على جهاز آخر.',
  'Checking workspace copies…': 'جارٍ التحقق من نسخ مساحة العمل…',
  'Workspace backup restored to this device. Review a workspace before syncing.': 'استُعيدت النسخة الاحتياطية إلى هذا الجهاز. راجع مساحة العمل قبل المزامنة.',
                'Switch language to Arabic': 'التبديل إلى العربية', 'Switch language to English': 'التبديل إلى الإنجليزية', 'About': 'حول التطبيق',
}
Object.assign(messages, {
  'Team principles (optional)': 'مبادئ الفريق (اختيارية)', 'Describe the ideas your team wants to follow. These can guide analysis when enabled.': 'اكتب الأفكار التي يريد فريقك الالتزام بها. يمكن استخدامها لتوجيه التحليل عند تفعيلها.', 'Team principles': 'مبادئ الفريق', 'e.g. Protect the centre, press together after a backwards pass…': 'مثال: حماية العمق، والضغط معاً بعد تمريرة إلى الخلف…', 'Use linked squad team principles by default': 'استخدم مبادئ الفرق المرتبطة افتراضياً', 'Edit team principles in squad settings': 'عدّل مبادئ الفريق من إعدادات الفرق', 'Analysis service': 'خدمة التحليل', 'Server analysis validated and saved locally.': 'تم اعتماد تحليل الخادم وحفظه محلياً.', 'Analysis could not be completed.': 'تعذّر إكمال التحليل.', 'The analysis service could not be reached. Configure the server endpoint or try again later.': 'تعذّر الوصول إلى خدمة التحليل. أعد إعداد نقطة اتصال الخادم أو حاول لاحقاً.', 'The server-side analysis function is not configured for this deployment.': 'وظيفة التحليل على الخادم غير معدّة لهذا النشر.', 'The analysis service rate limit was reached. Try again later.': 'تم بلوغ حد طلبات خدمة التحليل. حاول لاحقاً.', 'The analysis service returned HTTP': 'أعادت خدمة التحليل رمز HTTP', 'The analysis response could not be validated.': 'تعذّر اعتماد استجابة التحليل.', 'Analysis is grounded in the submitted workspace structure. Match events and outcomes are not inferred; missing tactical context is identified in each finding.': 'يستند التحليل إلى بنية مساحة العمل المقدمة. لا تُستنتج أحداث المباريات أو نتائجها، ويُذكر نقص السياق التكتيكي في كل نتيجة.',
  'Richer lighting and shadows on capable devices; phones automatically cap detail.': 'إضاءة وظلال أغنى على الأجهزة القادرة؛ وتخفّض الهواتف التفاصيل تلقائياً.',
  'Shadows off and pixel ratio capped at 1× for lower-power GPUs.': 'إيقاف الظلال وحصر كثافة العرض عند ١× لوحدات معالجة الرسوميات الأقل قدرة.',
  'Skip to main content': 'انتقل إلى المحتوى الرئيسي', 'WORKSPACE': 'مساحة العمل', 'INTELLIGENCE': 'التحليل', 'ORGANISATION': 'إدارة الفريق', 'ORGANIZATION': 'إدارة الفريق', 'Workspace': 'مساحة العمل', 'Organisation': 'إدارة الفريق', 'Intelligence': 'التحليل', 'Studio session': 'حصة الاستوديو', 'SAVED': 'محفوظ', 'Saved on this device': 'محفوظ على هذا الجهاز', 'English': 'الإنجليزية', 'Build': 'الإصدار', 'Live · local library': 'مباشر · مكتبة محلية', 'Phase 8 — Professional Workspace & Launch': 'المرحلة ٨ — مساحة عمل احترافية وإطلاق', 'PLANNED MODULES STAY LABELLED UNTIL FUNCTIONAL': 'تبقى الوحدات المخطط لها واضحة حتى اكتمالها',
  'Review pitch dimensions and markings before building your session.': 'راجع أبعاد الملعب وعلاماته قبل إعداد الحصة.', 'OFFICIAL LAYOUT': 'التخطيط الرسمي', 'Official': 'رسمي', 'Length × width': 'الطول × العرض', 'Goal (W × H × D)': 'المرمى (العرض × الارتفاع × العمق)', 'PITCH LENGTH × WIDTH': 'طول الملعب × عرضه', 'TRAINING RANGE': 'نطاق التدريب', 'PLAYERS PER TEAM': 'عدد اللاعبين لكل فريق', 'VENUE · SURFACE': 'الملعب · السطح', 'PENALTY AREA': 'منطقة الجزاء', 'GOAL AREA': 'منطقة المرمى', 'PENALTY MARK': 'علامة الجزاء', 'PENALTY ARC': 'قوس الجزاء', 'GOAL (WIDTH × HEIGHT × DEPTH)': 'المرمى (العرض × الارتفاع × العمق)', 'CENTRE CIRCLE': 'دائرة المنتصف', 'CORNER ARC': 'قوس الركنية', 'LINE WIDTH': 'عرض الخط', 'SECOND PENALTY MARK': 'علامة الجزاء الثانية', 'SUBSTITUTION ZONE': 'منطقة التبديل', 'Not used': 'غير مستخدمة', 'Outdoor · Natural or artificial grass': 'خارجي · عشب طبيعي أو صناعي', 'Box': 'مستطيل', 'Radius': 'نصف القطر', 'Training pitches keep this format’s marking family — boxes stay boxes, futsal arcs stay arcs — while dimensions and marking sizes can be adjusted inside the training range.': 'تحافظ ملاعب التدريب على علامات الصيغة نفسها؛ مع إمكانية تعديل الأبعاد ومقاسات العلامات ضمن نطاق التدريب.', "Training pitches keep this format's marking family — boxes stay boxes, futsal arcs stay arcs — while dimensions and marking sizes can be adjusted inside the training range.": 'تحافظ ملاعب التدريب على علامات الصيغة نفسها؛ مع إمكانية تعديل الأبعاد ومقاسات العلامات ضمن نطاق التدريب.', 'IFAB Laws of the Game, Law 1 — 105 × 68 m reference pitch (Law 1 permits 90–120 m × 45–90 m; international matches 100–110 m × 64–75 m).': 'قوانين IFAB للعبة، القانون ١ — أبعاد الملعب المرجعي ١٠٥ × ٦٨ م (يسمح القانون ١ بطول ٩٠–١٢٠ م وعرض ٤٥–٩٠ م؛ وفي المباريات الدولية ١٠٠–١١٠ م × ٦٤–٧٥ م).',
  'formats': 'صيغ', 'Initial format': 'صيغة البداية', 'Description': 'الوصف', 'Session name': 'اسم الحصة', 'Search sessions': 'البحث في الحصص', 'Sort sessions': 'ترتيب الحصص', 'Recently updated': 'الأحدث تعديلاً', 'Name': 'الاسم', 'Tactical workspace': 'مساحة تكتيكية', 'Updated': 'آخر تحديث', 'Export PNG': 'تصدير PNG', 'Exporting…': 'جارٍ التصدير…', 'Search library': 'البحث في المكتبة', 'Item type': 'نوع العنصر', 'All items': 'كل العناصر', 'Library format': 'صيغة المكتبة', 'All formats': 'كل الصيغ', 'Futsal (5-a-side)': 'كرة قدم الصالات (٥ لاعبين)',
  'WORKSPACE · PHASE 3': 'مساحة العمل · المرحلة ٣', 'Squads & players': 'الفرق واللاعبون', 'Build reusable squad profiles and real player rosters, then link them to teams in Tactical Studio. Enter only what you know — attributes are optional and nothing is generated.': 'أنشئ ملفات فرق وقوائم لاعبين حقيقية قابلة لإعادة الاستخدام، ثم اربطها بالفرق في الاستوديو التكتيكي. أدخل المعلومات المتوفرة لديك فقط؛ السمات اختيارية ولا تُنشأ بيانات تلقائياً.', 'New squad': 'فريق جديد', 'No squads yet': 'لا توجد فرق بعد', 'Create your first squad profile, add players with their shirt numbers and positions, then assign the squad to Home or Away in Tactical Studio. No sample players are preloaded.': 'أنشئ ملف فريقك الأول، وأضف اللاعبين وأرقام قمصانهم ومراكزهم، ثم عيّن الفريق للمضيف أو الضيف في الاستوديو التكتيكي. لا توجد أسماء لاعبين تجريبية.', 'Built-in presets': 'تشكيلات جاهزة', 'Built-in': 'مدمج', 'Read-only — duplicate one to customise every slot.': 'للعرض فقط — أنشئ نسخة لتخصيص كل مركز.', 'Balanced three-man midfield with wide wingers and a lone striker.': 'وسط متوازن من ثلاثة لاعبين مع جناحين ومهاجم صريح.', 'Double pivot shielding the back four with a three-man attacking line.': 'ارتكاز مزدوج أمام رباعي الدفاع وثلاثة لاعبين في الخط الهجومي.', 'Classic two banks of four with a strike partnership up front.': 'خطّان تقليديان من أربعة لاعبين مع ثنائي هجومي.', 'Two compact lines of four with a support striker between midfield and attack.': 'خطّان متقاربان من أربعة لاعبين ومهاجم مساند بين الوسط والهجوم.', 'Single holding midfielder behind a flat four, with a lone centre forward.': 'لاعب ارتكاز خلف خط وسط رباعي ومهاجم صريح.', 'Narrow midfield diamond behind two centre forwards.': 'رباعي وسط على شكل ماسة ضيقة خلف مهاجمين.', 'Christmas-tree shape with three central midfielders, two tens and a striker.': 'تشكيلة شجرة الميلاد بثلاثة لاعبي وسط مركزيين وصانعي لعب ومهاجم.', 'Three centre-backs, wing-backs providing width and two forwards.': 'ثلاثة قلوب دفاع مع ظهيرين جناحين ومهاجمين.', 'Aggressive front three supported by a four-man midfield and back three.': 'ثلاثي هجومي جريء يسانده وسط رباعي وخط دفاع ثلاثي.', 'Back three and two tens supporting a lone striker with wing-back width.': 'ثلاثي دفاع وصانعا لعب خلف مهاجم صريح مع عرض من الظهيرين الجناحين.', 'Midfield four behind a central playmaker and two centre forwards.': 'رباعي وسط خلف صانع لعب مركزي ومهاجمين.', 'Deep back five with a compact midfield three and two strikers.': 'خط دفاع خماسي متأخر يسانده وسط متماسك من ثلاثة ومهاجمان.', 'Low-block shape with five defenders, four midfielders and a lone outlet.': 'كتلة دفاعية منخفضة بخمسة مدافعين وأربعة لاعبي وسط ومهاجم منفرد.', 'Back five protected by a midfield pair with a front three.': 'خط دفاع خماسي يحميه لاعبا وسط مع ثلاثي هجومي.', 'Magic-square midfield with two holding players, two tens and two strikers.': 'وسط مربع بلاعبَي ارتكاز وصانعي لعب ومهاجمين.', 'Midfield diamond: a holding player, two box-to-box mids, a ten and two strikers.': 'وسط ماسي بارتكاز ولاعبين بين المنطقتين وصانع لعب ومهاجمين.', 'COORDINATES · TEAM-RELATIVE 0–1': 'الإحداثيات · نسبةً إلى الفريق من ٠ إلى ١',
  'Link squads, apply formations and move players on three format-accurate pitches. Draw tactical plans, edit player and team instructions, and undo or redo your changes.': 'اربط الفرق وطبّق التشكيلات وحرّك اللاعبين على ملاعب مطابقة للصيغ الثلاث. ارسم الخطط التكتيكية وعدّل تعليمات اللاعبين والفريق، وتراجع عن تغييراتك أو أعدها.', 'WORKSPACE · LIVE 3D': 'مساحة العمل · عرض ثلاثي الأبعاد مباشر', 'Outdoor grass': 'عشب خارجي', 'LIVE PITCH · 11-A-SIDE': 'ملعب مباشر · ١١ لاعباً', 'PERSPECTIVE': 'منظور', 'Drag a player token to move · Drag the pitch to orbit · Scroll or pinch to zoom · Right-drag to pan': 'اسحب اللاعب لتحريكه · اسحب الملعب لتدويره · مرّر أو كبّر بإصبعين للتقريب · اسحب بالزر الأيمن للتحريك', 'No squad': 'لا يوجد فريق', 'EMPTY': 'فارغ', 'Lineup': 'التشكيلة', 'Home squad': 'فريق المضيف', 'Away squad': 'فريق الضيف', 'Home formation': 'تشكيلة المضيف', 'Away formation': 'تشكيلة الضيف', 'No compatible squads yet': 'لا توجد فرق متوافقة بعد', 'Assign a squad first': 'عيّن فريقاً أولاً', 'No squad linked to this side yet.': 'لم يُربط فريق بهذا الجانب بعد.', 'Auto-pick': 'اختيار تلقائي', 'No squad is linked to home. Choose a compatible squad above or create players first in Squads.': 'لم يُربط فريق بالمضيف. اختر فريقاً متوافقاً أعلاه أو أضف اللاعبين أولاً من صفحة الفرق.', 'PLAYER LABELS ON PITCH': 'تسميات اللاعبين على الملعب', 'Number': 'الرقم', 'Name + No.': 'الاسم والرقم', 'Validated': 'معتمد', 'Dimensions and markings are locked to the governing-body specification.': 'الأبعاد والعلامات مطابقة لمواصفات الجهة المنظمة.', 'Shadows, full lighting and device pixel ratio up to 2×.': 'ظلال وإضاءة كاملة وكثافة عرض تصل إلى ضعفي دقة الجهاز.', 'Session': 'الحصة', 'Active format': 'الصيغة النشطة', 'Unassigned': 'غير معيّن', 'Render diagnostics': 'تشخيص العرض', 'DRAW CALLS': 'استدعاءات الرسم', 'TRIANGLES': 'المثلثات', 'FPS': 'إطار/ثانية', 'Measured live from the WebGL renderer and sampled once per second.': 'تُقاس مباشرة من عارض WebGL وتُحدّث مرة كل ثانية.', 'What’s next': 'ما الخطوة التالية؟', "What's next": 'ما الخطوة التالية؟', 'Rule-based simulation': 'محاكاة بقواعد محددة', 'Phase 6': 'المرحلة ٦', 'Planned panels are labelled, not stubbed with fake controls or invented player data.': 'تظهر الوحدات المخطط لها بوضوح دون عناصر تحكم وهمية أو بيانات لاعبين مختلقة.', 'The 3D pitch is generated from this domain data. Compare the official markings, training ranges and goal sizes that drive all three environments.': 'يُنشأ الملعب ثلاثي الأبعاد من بيانات الصيغ. قارن العلامات الرسمية ونطاقات التدريب وأحجام المرمى المستخدمة في الملاعب الثلاثة.',
  'Rehearse the saved lineup and tactical instructions with deterministic movement rules. Every result below comes from simulated frames, not match data or a prediction.': 'تدرّب على التشكيلة المحفوظة والتعليمات التكتيكية باستخدام قواعد حركة ثابتة. كل النتائج أدناه ناتجة عن المحاكاة، وليست بيانات مباراة فعلية أو توقعات.', 'Each participant comes from an assigned player in the current workspace. Scenarios freeze that workspace.': 'يأتي كل مشارك من لاعب معيّن في مساحة العمل الحالية. ويحفظ السيناريو نسخة ثابتة من المساحة.', 'SCENARIO SETUP': 'إعداد السيناريو', 'Freeze the current workspace': 'حفظ نسخة ثابتة من مساحة العمل الحالية', 'Ball position, initial possession, duration and seed are explicit run inputs.': 'موضع الكرة والاستحواذ الأولي والمدة والبذرة هي مدخلات واضحة للمحاكاة.', 'Assigned players: 0 home · 0 away. Both sides need at least one real lineup player.': 'اللاعبون المعيّنون: ٠ للمضيف · ٠ للضيف. يحتاج كل جانب إلى لاعب حقيقي واحد على الأقل.', 'Scenario library': 'مكتبة السيناريوهات', 'Saved rule inputs can be reproduced and compared in this browser.': 'يمكن إعادة تشغيل مدخلات القواعد المحفوظة ومقارنتها في هذا المتصفح.', 'Position at': 'الموقع عند', 'Latest': 'أحدث', 'Actual movement totals are cumulative across all frames.': 'إجمالي الحركة الفعلي تراكمي عبر جميع الإطارات.', 'Source:': 'المصدر:', 'Choose two equal-duration saved runs to view source values and deltas.': 'اختر محاكاتين محفوظتين بالمدة نفسها لعرض القيم والفروق.',
  'Review passing, drawn-zone activity and player workload from completed saved simulation runs. Coach-entered attributes are kept separate and labelled by source.': 'راجع التمريرات والنشاط في المناطق المرسومة وجهد اللاعبين من المحاكاة المكتملة. وتبقى السمات التي أدخلها المدرب منفصلة ومحددة المصدر.', 'Coach-entered workspace': 'مساحة عمل أدخلها المدرب', 'Active session workspace': 'مساحة عمل الحصة النشطة', 'Local project library': 'مكتبة المشاريع المحلية', 'No completed simulation run is available in this browser yet. This page will not substitute sample players or synthetic match statistics.': 'لا توجد محاكاة مكتملة في هذا المتصفح بعد. لن نستبدلها بلاعبين تجريبيين أو إحصاءات مباراة مصطنعة.', 'From simulation run': 'من محاكاة محفوظة', 'These summaries appear after a real workspace is run and saved in Match Simulator.': 'تظهر هذه الملخصات بعد تشغيل مساحة عمل فعلية وحفظها في محاكي المباراة.', 'No external dataset is connected in this build. Add real squad/player details and tactical context in Studio.': 'لا ترتبط بهذا الإصدار مجموعة بيانات خارجية. أضف تفاصيل الفريق واللاعبين والسياق التكتيكي في الاستوديو.', 'Optional player attributes are shown only as entered in the squad profile. They are not inferred from simulation output.': 'تُعرض سمات اللاعبين الاختيارية كما أُدخلت في ملف الفريق فقط، ولا تُستنتج من نتائج المحاكاة.', 'No coach-entered player attributes are available in the saved squads.': 'لا توجد سمات لاعبين أدخلها المدرب ضمن الفرق المحفوظة.', 'This build has no connected external match-data import. Imported tracking or event metrics are not mixed into simulation summaries.': 'لا يتصل هذا الإصدار بمصدر خارجي لبيانات المباريات. ولا تُخلط بيانات التتبع أو الأحداث المستوردة بملخصات المحاكاة.', 'To create performance data now, run and save a simulation from real assigned lineups. Edit formations, player instructions and tactical drawings in Studio.': 'لإنشاء بيانات أداء، شغّل محاكاة واحفظها باستخدام تشكيلات حقيقية. عدّل التشكيلات وتعليمات اللاعبين والرسومات التكتيكية في الاستوديو.', 'Includes the current local project context and the completed runs currently stored in this browser.': 'يتضمن سياق المشروع المحلي الحالي والمحاكاة المكتملة المحفوظة في هذا المتصفح.',
  'Send the active workspace and locally computed spatial facts to a server-side analysis function. Findings must cite supplied entities and are validated before display.': 'أرسل مساحة العمل والقياسات المكانية المحسوبة محلياً إلى وظيفة تحليل على الخادم. يجب أن تستند النتائج إلى عناصر مقدمة وأن تُعتمد قبل عرضها.', 'CURRENT EVIDENCE': 'الأدلة الحالية', 'Workspace facts': 'بيانات مساحة العمل', 'These values are calculated from the active lineup, tactics and drawings.': 'تُحسب هذه القيم من التشكيلة والتكتيكات والرسومات النشطة.', 'Average team centre separation': 'متوسط المسافة بين مركزي الفريقين', 'Tactical and pressing areas': 'المناطق التكتيكية ومناطق الضغط', 'The fact cards above are local measurements. The product does not turn them into AI advice until a configured server function returns a validated, evidence-linked response.': 'بطاقات البيانات أعلاه قياسات محلية. لا تتحول إلى نصائح آلية حتى تعيد وظيفة خادم معدّة استجابة معتمدة ومرتبطة بالأدلة.', 'Provider keys stay on the server. The browser sends the active workspace and locally computed facts only.': 'تبقى مفاتيح مزود الخدمة على الخادم. يرسل المتصفح مساحة العمل والبيانات المحسوبة محلياً فقط.', 'Assign at least one real player to the active workspace before requesting analysis.': 'عيّن لاعباً حقيقياً واحداً على الأقل لمساحة العمل قبل طلب التحليل.', 'Only schema-validated server responses are retained in this browser.': 'تُحفظ في هذا المتصفح استجابات الخادم المطابقة للمخطط فقط.',
  'Add the public project URL and anon key to the deployment environment. Setup steps and the additive database migration are in the deployment guide.': 'أضف رابط المشروع العام ومفتاح anon إلى بيئة النشر. ستجد خطوات الإعداد وترحيل قاعدة البيانات الإضافي في دليل النشر.', 'Local changes save on this device first.': 'تُحفظ التغييرات محلياً على هذا الجهاز أولاً.', 'Cloud status changes to Synced only after confirmation.': 'تتغير حالة السحابة إلى تمت المزامنة بعد التأكيد فقط.', 'Offline edits stay local and retry when you reconnect.': 'تبقى التعديلات دون اتصال محلياً وتُرسل عند عودة الاتصال.', 'Your work stays on this device until cloud access is configured and a workspace is selected.': 'يبقى عملك على هذا الجهاز حتى إعداد الوصول السحابي واختيار مساحة عمل.', 'Local work is ready': 'عملك المحلي جاهز', 'saved': 'محفوظ', 'Shared copy': 'نسخة مشتركة', 'revision': 'مراجعة', 'owner': 'مالك', 'admin': 'مسؤول', 'coach': 'مدرب', 'member': 'عضو', 'reader': 'قارئ',
  'Official layout': 'التخطيط الرسمي', 'Pitch length × width': 'طول الملعب × عرضه', 'Training range': 'نطاق التدريب', 'Players per team': 'عدد اللاعبين لكل فريق', 'Venue · surface': 'الملعب · السطح', 'Penalty area': 'منطقة الجزاء', 'Goal area': 'منطقة المرمى', 'Penalty mark': 'علامة الجزاء', 'Penalty arc': 'قوس الجزاء', 'Goal (width × height × depth)': 'المرمى (العرض × الارتفاع × العمق)', 'Centre circle': 'دائرة المنتصف', 'Corner arc': 'قوس الركنية', 'Line width': 'عرض الخط', 'Second penalty mark': 'علامة الجزاء الثانية', 'Substitution zone': 'منطقة التبديل', 'Box · 16.5 × 40.32 m': 'مستطيل · ١٦٫٥ × ٤٠٫٣٢ م', 'Box · 5.5 × 18.32 m': 'مستطيل · ٥٫٥ × ١٨٫٣٢ م', 'Radius 9.15 m': 'نصف القطر ٩٫١٥ م', 'Radius 1 m': 'نصف القطر ١ م',         'Active': 'نشطة',  'No sessions yet': 'لا توجد حصص بعد', 'New formation': 'تشكيلة جديدة', 'Browse format-specific built-in shapes, duplicate one as a starting template, or design a custom formation slot by slot. Built-in presets stay protected; custom shapes autosave in your local library.': 'استعرض التشكيلات الجاهزة حسب الصيغة، أو أنشئ نسخة منها كنقطة بداية، أو صمّم تشكيلة مخصصة مركزاً بمركز. تبقى التشكيلات الجاهزة محمية، وتُحفظ تشكيلاتك تلقائياً في مكتبتك المحلية.', 'Coordinates · team-relative 0–1': 'الإحداثيات · نسبةً إلى الفريق من ٠ إلى ١', 'built-in presets': 'تشكيلات جاهزة', 'custom': 'مخصصة', 'Reusable squads and custom formations are shared by all your local sessions. Changes to a shared squad update its references in every session.': 'تتشارك حصصك المحلية الفرق والتشكيلات المخصصة. وتنعكس التغييرات على الفريق المشترك في جميع الحصص.', 'Freehand annotation': 'توضيح مرسوم يدوياً', 'Ctrl/Cmd+Z · Shift+Z or Ctrl+Y': 'Ctrl/Cmd+Z · Shift+Z أو Ctrl+Y', 'Select a drawing or player. Drag a player to move; drag empty pitch to orbit.': 'حدّد رسماً أو لاعباً. اسحب اللاعب لتحريكه، أو اسحب مساحة فارغة من الملعب لتدويره.', 'Live pitch ·': 'الملعب المباشر ·', 'No squad is linked to': 'لم يُربط فريق بـ', '. Choose a compatible squad above or create players first in': '. اختر فريقاً متوافقاً أعلاه أو أضف اللاعبين أولاً من صفحة', 'Player labels on pitch': 'تسميات اللاعبين على الملعب', 'Training': 'تدريب', 'm lines': 'م للخطوط', 'IFAB Laws of the Game, Law 1': 'قوانين IFAB للعبة، القانون ١', 'High fidelity': 'دقة عالية', 'squads': 'فرق', '· local library': '· مكتبة محلية', '· new': '· جديد',
  'Current evidence': 'الأدلة الحالية', 'home assigned players': 'اللاعبون المعيّنون للمضيف', 'away assigned players': 'اللاعبون المعيّنون للضيف', 'home starting width': 'عرض تمركز المضيف', 'away starting width': 'عرض تمركز الضيف', 'home starting depth': 'عمق تمركز المضيف', 'away starting depth': 'عمق تمركز الضيف', 'home pressing zones': 'مناطق ضغط المضيف', 'away pressing zones': 'مناطق ضغط الضيف', 'home defensive duties': 'المهام الدفاعية للمضيف', 'away defensive duties': 'المهام الدفاعية للضيف', 'home': 'المضيف', 'away': 'الضيف', 'workspace': 'مساحة العمل', 'evidence link': 'رابط دليل', 'evidence links': 'روابط الأدلة', 'grounded facts': 'حقائق موثقة', 'Assigned inputs:': 'المدخلات المعيّنة:', 'real players ·': 'لاعبون حقيقيون ·', 'drawings ·': 'رسومات ·', 'grounded facts.': 'حقائق موثقة.',  'Workspace · Live 3D': 'مساحة العمل · عرض ثلاثي الأبعاد مباشر', 'Intelligence · real data only': 'التحليل · بيانات فعلية فقط', 'completed run': 'محاكاة مكتملة',  'Separate source': 'مصدر منفصل', 'Scenario setup': 'إعداد السيناريو', 'Assigned players:': 'اللاعبون المعيّنون:', 'home ·': 'للمضيف ·', 'away. Both sides need at least one real lineup player.': 'للضيف. يحتاج كل جانب إلى لاعب حقيقي واحد على الأقل.',  'Phase 8': 'المرحلة ٨', 'Professional Workspace & Launch': 'مساحة عمل احترافية وإطلاق', '· Planned modules stay labelled until functional': '· تبقى الوحدات المخطط لها واضحة حتى اكتمالها',
})

Object.assign(messages, {
  // Analyst page copy
  'Tactical Analyst': 'المحلل التكتيكي',
  'Intelligence · grounded analysis': 'التحليل · تحليل مستند إلى الأدلة',
  'Get practical suggestions for your current setup, based on the players, roles and spaces you have already mapped.': 'احصل على اقتراحات عملية لإعدادك الحالي، بناءً على اللاعبين والأدوار والمساحات التي حددتها.',
  'Based on your setup': 'مستند إلى إعدادك',
  'Review your setup': 'راجع إعدادك',
  'We look at the players, roles, drawings and spacing in your current workspace.': 'نلقي نظرة على اللاعبين والأدوار والرسومات والتباعد في مساحة عملك الحالية.',
  'What we use': 'ما نستخدمه',
  'Drawings:': 'الرسومات:',
  'Measured facts:': 'القياسات:',
  'Analysing your setup…': 'جارٍ تحليل إعدادك…',
  'Analyse my setup': 'حلّل إعدادي',
  'Add at least one player to your lineup before asking for analysis.': 'أضف لاعباً واحداً على الأقل إلى تشكيلتك قبل طلب التحليل.',
  'Your history': 'سجلك',
  'Saved analyses': 'التحليلات المحفوظة',
  'Your analyses are kept in this browser so you can return to them.': 'تُحفظ تحليلاتك في هذا المتصفح لتعود إليها متى شئت.',
  'Saved analysis': 'تحليل محفوظ',
  'No saved analyses yet.': 'لا توجد تحليلات محفوظة بعد.',
  'This review is based on your workspace setup, not on match events or results. Each finding notes what is missing or uncertain.': 'يستند هذا التحليل إلى إعداد مساحة عملك، لا إلى أحداث المباراة أو نتائجها. وتوضح كل نتيجة ما ينقصها وما هو غير مؤكد.',
  'Analysis complete. Saved on this device.': 'اكتمل التحليل. حُفظ على هذا الجهاز.',
  'Analysis is not available yet. Please check back later.': 'التحليل غير متاح بعد. يُرجى العودة لاحقاً.',
  'Analysis is not available right now. Please try again in a moment.': 'التحليل غير متاح الآن. حاول مرة أخرى بعد قليل.',
  'The analysis could not be read. Please try again.': 'تعذّر قراءة التحليل. حاول مرة أخرى.',
  'Too many requests for now. Please wait a moment and try again.': 'طلبات كثيرة جداً حالياً. انتظر قليلاً ثم حاول مرة أخرى.',
  'Analysis could not be completed. Please try again.': 'تعذّر إكمال التحليل. حاول مرة أخرى.',
  'Analysis result': 'نتيجة التحليل',
  'Info': 'معلومة', 'Low': 'منخفضة', 'Medium': 'متوسطة',
  'Spacing': 'التباعد', 'Positioning': 'التمركز', 'Defensive gap': 'فجوة دفاعية', 'Pressing structure': 'بنية الضغط', 'Transitions': 'التحولات', 'Setup suggestion': 'اقتراح للإعداد',
  // Drawing inspector copy
  'Drawings': 'الرسومات', 'Caption': 'التسمية التوضيحية', 'Note text': 'نص الملاحظة',
  'Stroke width': 'سماكة الخط', 'Colour preview': 'معاينة اللون', 'Opacity': 'الشفافية', 'Drawing opacity': 'شفافية الرسم',
  'Use a six-digit hex colour, valid stroke values and a non-empty text note.': 'استخدم رمز لون من ستة أرقام ست عشرية (مثل #3fc884)، وقيم خط صحيحة، وملاحظة نصية غير فارغة.',
  // Page section labels
  'Workspace · Shape and structure': 'مساحة العمل · الشكل والبنية',
  'Workspace · Team setup': 'مساحة العمل · إعداد الفريق',
  'Workspace · Tactical board': 'مساحة العمل · اللوحة التكتيكية',
  'Intelligence · Rule-based simulation': 'التحليل · محاكاة بقواعد محددة',
  'players': 'لاعبين', 'ratio': 'نسبة', 'count': 'عدد',
})

Object.assign(messages, {
  'WORKSPACE · LIVE': 'مساحة العمل · مباشر',
  'Share your tactical board with a live class.': 'شارك لوحتك التكتيكية مباشرةً مع صفك.',
  'Start a live lecture': 'ابدأ محاضرة مباشرة', 'Host access requires a signed-in coach account. The viewer URL never grants host controls.': 'تتطلب الاستضافة حساب مدرب مسجلاً. لا يمنح رابط المشاهد صلاحيات المضيف أبداً.',
  'Create room': 'إنشاء غرفة', 'Join live lecture': 'انضم إلى المحاضرة المباشرة', 'Display name': 'اسم العرض',
  'Your microphone and camera start off. Your name is stored only in this tab.': 'يبدأ الميكروفون والكاميرا متوقفين. يُحفظ اسمك في علامة التبويب هذه فقط.', 'Join room': 'انضم إلى الغرفة',
  'Start Lecture': 'ابدأ المحاضرة', 'Join Lecture': 'انضم إلى المحاضرة', 'Join a live lecture': 'الانضمام إلى محاضرة مباشرة',
  'Room code': 'رمز الغرفة', 'Paste a room code or invite link': 'الصق رمز غرفة أو رابط دعوة',
  'Copy Invite Link': 'نسخ رابط الدعوة', 'Copy Room Code': 'نسخ رمز الغرفة', 'Rejoin': 'أعد الانضمام', 'Open in New Tab': 'فتح في تبويب جديد',
  'Invite link copied.': 'تم نسخ رابط الدعوة.', 'Room code copied.': 'تم نسخ رمز الغرفة.',
  'Could not copy the invite link. Copy it from the address bar.': 'تعذّر نسخ رابط الدعوة. انسخه من شريط العنوان.',
  'Could not copy the room code.': 'تعذّر نسخ رمز الغرفة.',
  'Enter a valid room code or invite link.': 'أدخل رمز غرفة أو رابط دعوة صالحًا.',
  'The meeting was disconnected. Rejoin to continue.': 'انقطع الاتصال بالاجتماع. أعد الانضمام للمتابعة.',
  'Public Jitsi rooms are open to anyone with the invite link.': 'غرف Jitsi العامة مفتوحة لأي شخص يملك رابط الدعوة.',
  'Sign in to host a live lecture.': 'سجّل الدخول لاستضافة محاضرة مباشرة.', 'This browser cannot securely keep the host session.': 'لا يمكن لهذا المتصفح حفظ جلسة المضيف بأمان.',
  'This live lecture link is invalid.': 'رابط المحاضرة المباشرة غير صالح.', 'Enter a display name to join.': 'أدخل اسم العرض للانضمام.',
  'The coach has paused joining. Try again later.': 'أوقف المدرب الانضمام مؤقتاً. حاول لاحقاً.', 'Host authority was not restored. Start a new room instead.': 'لم تُستعد صلاحية المضيف. ابدأ غرفة جديدة.',
  'Live Lecture needs Supabase to be configured.': 'تتطلب المحاضرة المباشرة إعداد Supabase.', 'Live service is not configured for this deployment.': 'خدمة البث المباشر غير معدّة لهذا النشر.',
  'Room access was denied.': 'تم رفض الوصول إلى الغرفة.', 'Room access could not be verified.': 'تعذّر التحقق من صلاحية الوصول إلى الغرفة.',
  'Connected': 'متصل', 'Reconnecting…': 'جارٍ إعادة الاتصال…', 'Lecture ended': 'انتهت المحاضرة', 'Connecting…': 'جارٍ الاتصال…',
  'participants': 'مشاركون', 'Copy viewer link': 'نسخ رابط المشاهد', 'Unlock joining': 'فتح الانضمام', 'Lock joining': 'قفل الانضمام',
  'Mute all': 'كتم الجميع', 'Raise hand': 'رفع اليد', 'End lecture': 'إنهاء المحاضرة', 'Leave lecture': 'مغادرة المحاضرة', 'Remove': 'إزالة',
  'Play': 'تشغيل', 'Pause': 'إيقاف مؤقت', 'Waiting for the coach to connect and send the latest board snapshot…': 'بانتظار اتصال المدرب وإرسال أحدث نسخة من اللوحة…',
  'Waiting for the host board snapshot': 'بانتظار نسخة لوحة المضيف', 'Waiting for the host to connect and send the latest board snapshot': 'بانتظار اتصال المضيف وإرسال أحدث نسخة من اللوحة',
  'Waiting for the latest board snapshot': 'بانتظار أحدث نسخة من اللوحة', 'Waiting for the host board snapshot…': 'بانتظار نسخة لوحة المضيف…',
  'Performance warning: peer-to-peer media can become unreliable as attendance grows. Keep cameras off; consider a managed SFU for larger classes.': 'تحذير أداء: قد يصبح الاتصال المباشر غير مستقر مع زيادة الحضور. أوقفوا الكاميرات وفكّروا بخادم SFU مُدار للفصول الكبيرة.',
  'Cameras off is recommended as attendance grows. Peer-to-peer audio/video may need an authorized TURN service when networks block direct connections.': 'يُنصح بإيقاف الكاميرات عند زيادة الحضور. قد يحتاج الصوت والفيديو المباشران إلى خدمة TURN مصرّح بها عندما تحجب الشبكات الاتصال المباشر.',
  'Turn microphone off': 'إيقاف الميكروفون', 'Turn microphone on': 'تشغيل الميكروفون', 'Turn camera off': 'إيقاف الكاميرا', 'Turn camera on': 'تشغيل الكاميرا',
  'Tap to join audio': 'اضغط للانضمام إلى الصوت', 'Microphone permission was denied or no microphone is available.': 'رُفض إذن الميكروفون أو لا يتوفر ميكروفون.',
  'Camera permission was denied or no camera is available.': 'رُفض إذن الكاميرا أو لا تتوفر كاميرا.', 'Mute controls are application-level requests. A modified client can still change its own device state.': 'أوامر الكتم على مستوى التطبيق فقط؛ يمكن للعميل المعدّل تغيير حالة جهازه.',
  'Viewer link copied.': 'تم نسخ رابط المشاهد.', 'Could not copy the viewer link. Copy it from the address bar.': 'تعذّر نسخ الرابط. انسخه من شريط العنوان.',
  'The viewer link does not grant host authority.': 'لا يمنح رابط المشاهد صلاحية المضيف.', 'LIVE · مباشر': 'مباشر · LIVE', 'Participants': 'المشاركون',
  'Host authority was not restored. Sign back in with the coach account.': 'لم تُستعد صلاحية المضيف. سجّل الدخول مجدداً بحساب المدرب.',
  'Read-only live tactical board': 'لوحة تكتيكية مباشرة للعرض فقط', 'Participant media status': 'حالة صوت وصورة المشارك',
  'Microphone on': 'الميكروفون يعمل', 'Microphone off': 'الميكروفون متوقف', 'Camera on': 'الكاميرا تعمل', 'Camera off': 'الكاميرا متوقفة', 'Hand raised': 'اليد مرفوعة',
  'Mute': 'كتم',
  'Reconnect': 'إعادة الاتصال',
  'End this lecture for everyone?': 'هل تريد إنهاء المحاضرة للجميع؟',
  'Remove this participant? They may rejoin with a new session.': 'هل تريد إزالة هذا المشارك؟ قد ينضم مجدداً بجلسة جديدة.',
  'Removal blocks the current session only. Anyone with the link may rejoin in a new session.': 'تمنع الإزالة الجلسة الحالية فقط. يمكن لأي شخص يملك الرابط الانضمام بجلسة جديدة.',
  'Live edits are temporary. Your saved workspace is restored when you leave.': 'التعديلات المباشرة مؤقتة. تُستعاد مساحة عملك المحفوظة عند المغادرة.',
  'Playback paused': 'العرض متوقف مؤقتاً', 'Playback playing': 'العرض قيد التشغيل',
  'Host disconnected. Waiting for the coach to reconnect…': 'انقطع اتصال المضيف. بانتظار عودة المدرب…',
  'Another coach session took over this room.': 'تولت جلسة أخرى للمدرب إدارة الغرفة.',
  'Private room connection failed. Check Realtime authorization.': 'تعذّر الاتصال بالغرفة الخاصة. تحقّق من صلاحيات Realtime.',
  'The board snapshot exceeds the 16 KB live limit. Reduce drawings or notes.': 'تتجاوز نسخة اللوحة الحد المباشر البالغ ١٦ كيلوبايت. قلّل الرسومات أو الملاحظات.',
  'Live connection is congested. Reconnect to recover.': 'الاتصال المباشر مزدحم. أعد الاتصال للاستعادة.',
  'Snapshot timed out. Request a fresh snapshot.': 'انتهت مهلة نسخة اللوحة. اطلب نسخة جديدة.',
  'Invalid live message was rejected. Request a fresh snapshot.': 'رُفضت رسالة مباشرة غير صالحة. اطلب نسخة لوحة جديدة.',
  'P2P unavailable. Check your network or ask the coach to configure TURN.': 'الاتصال المباشر غير متاح. تحقّق من الشبكة أو اطلب من المدرب إعداد TURN.',
  'Assign valid players to both teams before playing a live simulation.': 'عيّن لاعبين صالحين للفريقين قبل تشغيل المحاكاة المباشرة.',
  'Media device changed. Toggle the device to reconnect.': 'تغيّر جهاز الصوت أو الصورة. أوقفه وشغّله لإعادة الاتصال.',
  'You were removed from this lecture.': 'تمت إزالتك من هذه المحاضرة.',
  'Request fresh snapshot': 'طلب نسخة لوحة جديدة',
  'Remote participant audio': 'صوت المشارك البعيد', 'Participant camera': 'كاميرا المشارك', 'Coach': 'المدرب',
  'Hide Tactical Studio': 'إخفاء الاستوديو التكتيكي', 'Show Tactical Studio': 'إظهار الاستوديو التكتيكي',
  'Connection failed': 'فشل الاتصال', 'Participant': 'مشارك',
  'Sign in with the account that created this room.': 'سجّل الدخول بالحساب الذي أنشأ هذه الغرفة.',
  'Jitsi is not configured for this deployment.': 'لم يتم إعداد Jitsi لهذا النشر.', 'Could not authorize the Jitsi meeting.': 'تعذّر التصريح باجتماع Jitsi.',
  'Jitsi returned invalid meeting configuration.': 'أعاد Jitsi إعداد اجتماع غير صالح.', 'Jitsi API script failed to load. Check the configured provider and content security policy.': 'تعذّر تحميل Jitsi API. تحقّق من مزود الخدمة وسياسة أمان المحتوى.',
  'Public Jitsi is for development only. Do not use it for production or sensitive sessions.': 'Jitsi العام للتطوير فقط. لا تستخدمه للإنتاج أو للجلسات الحساسة.',
  'You': 'أنت',
  'Return to lecture': 'العودة إلى المحاضرة',
  'Jitsi device permission failed.': 'تعذّر منح Jitsi إذن الجهاز.', 'Jitsi meeting could not be started. Check provider configuration and try again.': 'تعذّر بدء اجتماع Jitsi. تحقّق من إعداد المزود وحاول مجدداً.',
})

Object.assign(messages, {
  'Tactical Analyst': 'المحلل التكتيكي',
  'Tactical findings': 'النتائج التكتيكية',
  'Evidence:': 'الدليل:',
  'Suggested adjustment:': 'التعديل المقترح:',
  'No findings were returned for the supplied evidence.': 'لم تُرجع الأدلة المقدمة أي نتائج.',
  'High': 'مرتفعة',
  'What is uncertain': 'ما الذي لا يزال غير مؤكد',
  'Intelligence · grounded analysis': 'التحليل · قراءة مستندة إلى إعدادك',
  'Assigned players:': 'اللاعبون المعيّنون:',
  'Analysis is not available yet. Please check back later.': 'التحليل غير متاح حالياً. حاول مرة أخرى لاحقاً.',
  'Analysis is not available right now. Please try again in a moment.': 'التحليل غير متاح الآن. حاول مرة أخرى بعد قليل.',
  'The analysis could not be read. Please try again.': 'تعذّرت قراءة التحليل. حاول مرة أخرى.',
  'AI analyst': 'محلل بالذكاء الاصطناعي',
  'Analysis mode': 'وضع التحليل',
  'Auto-detect': 'اكتشاف تلقائي',
  'Match Tactic': 'تكتيك المباراة',
  'Training Drill': 'تمرين تدريبي',
  'Detected mode:': 'الوضع المكتشف:',
  'Simulation sequence:': 'تسلسل المحاكاة:',
  'frames': 'إطار',
  'Same setup found — loaded the saved analysis without a new request.': 'وُجد الإعداد نفسه — حُمّل التحليل المحفوظ دون طلب جديد.',
  'Daily limit reached (5 AI analyses per 24 hours). Please try again after 24 hours or review your saved analyses.': 'وصلت للحد اليومي (5 تحليلات بالذكاء الاصطناعي كل 24 ساعة). يمكنك المحاولة بعد 24 ساعة أو مراجعة تحليلاتك المحفوظة.',
  'Simulation Mode': 'وضع المحاكاة',
  'Simulate this tactic with keyframes on the board': 'حاكِ هذا التكتيك بإطارات مفتاحية على اللوحة',
  'Smart Ball Snap': 'تثبيت ذكي للكرة',
  "Snap the ball to a player's feet when dragged close": 'ثبّت الكرة عند قدمي اللاعب عند سحبها قريباً منه',
  'Expand timeline': 'توسيع الخط الزمني',
  'Collapse timeline': 'طي الخط الزمني',
  'Timeline': 'الخط الزمني',
  'Restart': 'إعادة البدء',
  'Previous frame': 'الإطار السابق',
  'Next frame': 'الإطار التالي',
  'Play': 'تشغيل',
  'Pause': 'إيقاف مؤقت',
  'Playback speed': 'سرعة التشغيل',
  'Loop': 'تكرار',
  'Frame': 'الإطار',
  'Keyframes': 'الإطارات المفتاحية',
  'No keyframes yet. Add your first frame.': 'لا توجد إطارات مفتاحية بعد. أضف أول إطار.',
  'Add Frame': 'إضافة إطار',
  'Duplicate Frame': 'تكرار الإطار',
  'Delete Frame': 'حذف الإطار',
  'Per-frame duration': 'مدة الإطار',
  'Show drawings in this frame': 'إظهار الرسومات في هذا الإطار',
  'Hide drawings in this frame': 'إخفاء الرسومات في هذا الإطار',
  'Show drawings': 'إظهار الرسومات',
  'Hide drawings': 'إخفاء الرسومات',
  'Timeline scrub': 'شريط تمرير الخط الزمني',
  'Deterministic playback': 'تشغيل حتمي',
  'Simulation timeline': 'الخط الزمني للمحاكاة',
  'Watch': 'مشاهدة',
  'Download Video (30s)': 'تحميل الفيديو (30 ثانية)',
  'Recording…': 'جارٍ التسجيل…',
  'Recording 30-second video…': 'جارٍ تسجيل فيديو مدته 30 ثانية…',
  'Video downloaded:': 'تم تنزيل الفيديو:',
  'This browser cannot record video. Try Chrome or Edge on desktop.': 'لا يستطيع هذا المتصفح تسجيل الفيديو. جرّب Chrome أو Edge على الحاسوب.',
  'The video could not be recorded. Please try again.': 'تعذّر تسجيل الفيديو. حاول مرة أخرى.',
})

let language: Language = 'en'
const listeners = new Set<() => void>()
export function translate(text: string, locale = language): string {
  if (locale !== 'ar') return text
  const leading = text.match(/^\s*/)?.[0] ?? ''
  const trailing = text.match(/\s*$/)?.[0] ?? ''
  const source = text.trim()
  const exact = messages[source]
  if (exact) return `${leading}${exact}${trailing}`
  const dynamic = source.match(/^(\d+) (sessions|simulator records|drawings)$/)
  if (dynamic) return `${leading}${new Intl.NumberFormat('ar').format(Number(dynamic[1]))} ${dynamic[2] === 'sessions' ? 'حصص' : dynamic[2] === 'drawings' ? 'رسومات' : 'سجلات محاكاة'}${trailing}`
  const count = source.match(/^(\d+) (formats|built-in presets|custom|completed runs?)$/i)
  if (count) { const unit = (count[2] ?? '').toLowerCase(); return `${leading}${new Intl.NumberFormat('ar').format(Number(count[1]))} ${unit.includes('format') ? 'صيغ' : unit.includes('preset') ? 'تشكيلات جاهزة' : unit.includes('custom') ? 'مخصصة' : 'محاكاة مكتملة'}${trailing}` }
  const plural = source.match(/^(\d+) players?$/)
  if (plural) return `${leading}${new Intl.NumberFormat('ar').format(Number(plural[1]))} ${Number(plural[1]) === 1 ? 'لاعب' : 'لاعبين'}${trailing}`
  const studio = source.match(/^(\d+\w?[- ]a-side) · (\d+) drawings · (No selection|Drawing selected|Player selected)$/i)
  if (studio) return `${leading}${studio[1]} · ${new Intl.NumberFormat('ar').format(Number(studio[2]))} رسومات · ${messages[studio[3]!] ?? studio[3]}${trailing}`
  const presetSummary = source.match(/^(\d+[- ]a-side) · (\d+) built-in presets · (\d+) custom$/i)
  if (presetSummary) return `${leading}${presetSummary[1]} · ${new Intl.NumberFormat('ar').format(Number(presetSummary[2]))} تشكيلات جاهزة · ${new Intl.NumberFormat('ar').format(Number(presetSummary[3]))} مخصصة${trailing}`
  const teamSize = source.match(/^GK (\d+) · DEF (\d+) · MID (\d+) · ATT (\d+)$/)
  if (teamSize) return `${leading}حارس ${teamSize[1]} · دفاع ${teamSize[2]} · وسط ${teamSize[3]} · هجوم ${teamSize[4]}${trailing}`
  const remainingToday = source.match(/^(\d+)\/(\d+) remaining today$/)
  if (remainingToday) return `${leading}متبقي ${new Intl.NumberFormat('ar').format(Number(remainingToday[1]))} من ${new Intl.NumberFormat('ar').format(Number(remainingToday[2]))} اليوم${trailing}`
  return text
}
export function useLanguage() {
  const locale = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => language, () => 'en' as Language)
  return { language: locale, t: (text: string) => translate(text, locale), setLanguage }
}
export function setLanguage(next: Language) {
  language = next
  document.documentElement.lang = next
  document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr'
  try { window.localStorage.setItem('tg:ui:language', next) } catch { /* Apply for this page session. */ }
  for (const listener of listeners) listener()
}
export function initializeLocalization() {
  try { language = window.localStorage.getItem('tg:ui:language') === 'ar' ? 'ar' : 'en' } catch { language = 'en' }
  setLanguage(language)
}

const LOCALIZED_PROPS = ['aria-label', 'aria-description', 'placeholder', 'title'] as const
/** Applies the shared catalog to rendered system copy, including dynamically mounted routes and accessible labels. */
export function LocalizedContent({ children }: { children: ReactNode }) {
  const { language } = useLanguage()
  useEffect(() => {
    if (typeof document === 'undefined') return
    const textState = new WeakMap<Text, { source: string; rendered: string }>()
    const attrState = new WeakMap<Element, Map<string, { source: string; rendered: string }>>()
    const apply = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node as Text
        if (text.parentElement?.closest('script,style,textarea,[contenteditable="true"],[data-user-content]')) return
        const current = text.nodeValue ?? ''
        const state = textState.get(text)
        const source = state && state.rendered === current ? state.source : current
        const rendered = translate(source, language)
        textState.set(text, { source, rendered })
        if (current !== rendered) text.nodeValue = rendered
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const element = node as Element
      if (element.matches('input,textarea,[contenteditable="true"],[data-user-content]')) return
      let state = attrState.get(element)
      if (!state) { state = new Map(); attrState.set(element, state) }
      for (const name of LOCALIZED_PROPS) {
        const current = element.getAttribute(name)
        if (current === null) continue
        const previous = state.get(name)
        const source = previous && previous.rendered === current ? previous.source : current
        const rendered = translate(source, language)
        state.set(name, { source, rendered })
        if (current !== rendered) element.setAttribute(name, rendered)
      }
      node.childNodes.forEach(apply)
    }
    const root = document.body
    root.childNodes.forEach(apply)
    const observer = new MutationObserver((records) => records.forEach((record) => {
      record.addedNodes.forEach(apply)
      if (record.type === 'characterData' || record.type === 'attributes') apply(record.target)
    }))
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...LOCALIZED_PROPS] })
    return () => observer.disconnect()
  }, [language])
  return children
}

Object.assign(messages, {
  // Training Equipment palette, inspector and placed-item labels.
  'Training Equipment': 'معدات التدريب',
  'Drag any item onto the pitch, or tap it to place it in the middle.': 'اسحب أي عنصر إلى الملعب، أو انقر عليه لوضعه في المنتصف.',
  'Clear equipment': 'مسح المعدات',
  'Drag onto the pitch': 'اسحب إلى الملعب',
  'Equipment selected': 'تم تحديد معدة',
  'Open Training Equipment above the pitch to drag cones, goals, mannequins and more onto the pitch.': 'افتح معدات التدريب أعلى الملعب لسحب الأقماع والمرمى والدمى وغيرها إلى الملعب.',
  'Placed equipment': 'المعدات الموضوعة',
  'Rotation': 'الدوران',
  'Rotation degrees': 'درجات الدوران',
  'Choose equipment colour': 'اختر لون المعدة',
  'Equipment colour': 'لون المعدة',
  'Colour presets': 'ألوان جاهزة',
  'Set colour': 'تعيين اللون',
  'Apply': 'تطبيق',
  'Use a six-digit hex colour, such as #F59E0B.': 'استخدم لوناً سداسياً بصيغة HEX، مثل #F59E0B.',
  'Delete equipment': 'حذف المعدة',
  'Drag the item on the pitch to reposition it.': 'اسحب العنصر على الملعب لتغيير موضعه.',
  'This workspace has reached the training equipment limit. Delete an item before adding another.': 'وصلت مساحة العمل إلى الحد الأقصى لمعدات التدريب. احذف عنصراً قبل إضافة آخر.',
  'Markings': 'العلامات الأرضية',
  'Agility & Speed': 'الرشاقة والسرعة',
  'Goals & Finishing': 'المرمى والإنهاء',
  'Balls & Zones': 'الكرات والمناطق',
  'Cones': 'الأقماع',
  'Flat Disc Cones': 'الأقماع القرصية المسطحة',
  'Slalom Poles': 'أعمدة التعرج',
  'Agility Rings': 'حلقات الرشاقة',
  'Hurdles': 'الحواجز',
  'Agility Ladder': 'سلم الرشاقة',
  'Mini Goals': 'المرمى الصغيرة',
  'Training Mannequins': 'دمى التدريب',
  'Rebounder': 'حائط الارتداد',
  'Extra Balls': 'كرات إضافية',
  'Shaded Drill Zones': 'مناطق التدريب المظللة',

  // Tactical Operations Room.
  'Tactical Operations Room': 'غرفة العمليات التكتيكية',
  'Instant geometric read from your current setup, then a full Principles of Play breakdown with off-ball movements and exact per-player adjustments.': 'قراءة هندسية فورية لإعدادك الحالي، ثم تحليل كامل لمبادئ اللعب مع تحركات اللاعبين دون الكرة وتعديلات دقيقة لكل لاعب.',
  'Principles of Play': 'مبادئ اللعب',
  'Local geometry': 'الهندسة المحلية',
  'Instant geometric read': 'قراءة هندسية فورية',
  'Computed instantly in your browser from the assigned players, measured in metres with no server round-trip.': 'تُحسب فوراً في متصفحك من اللاعبين المعينين، وتُقاس بالمتر دون أي اتصال بالخادم.',
  'Instant': 'فوري',
  'Assigned': 'المعينون',
  'Team width': 'عرض الفريق',
  'Team depth': 'عمق الفريق',
  'Line spacing': 'التباعد بين الخطوط',
  'Average depth': 'متوسط العمق',
  'Avg depth': 'متوسط العمق',
  'Formation lines': 'خطوط التشكيل',
  'No assigned players yet.': 'لا يوجد لاعبون معينون بعد.',
  'Centroid gap': 'المسافة بين مركزَي الفريقين',
  'Equipment': 'المعدات',
  'Pitch': 'الملعب',
  'Goalkeeper': 'حارس المرمى',
  'Defence': 'الدفاع',
  'Midfield': 'الوسط',
  'Analysis in progress': 'التحليل قيد التنفيذ',
  'Live updates are active; the result opens here as soon as the analyst finishes.': 'التحديثات المباشرة مفعّلة؛ تظهر النتيجة هنا فور انتهاء المحلل.',
  'Reading positioning and spacing between lines': 'قراءة التمركز والتباعد بين الخطوط',
  'Analyzing Principles of Play: in possession, pressing and transitions': 'تحليل مبادئ اللعب: الاستحواذ والضغط والتحولات',
  'Tracking off-ball movements and gaps': 'تتبع تحركات اللاعبين دون الكرة والفراغات',
  'Formulating exact per-player tactical adjustments': 'صياغة تعديلات تكتيكية دقيقة لكل لاعب',
  'Your lineup, roles, opponent setup, placed equipment and geometric facts are sent securely to the analysis queue.': 'يتم إرسال تشكيلتك وأدوار اللاعبين وإعداد الخصم والمعدات الموضوعة والبيانات الهندسية بأمان إلى خدمة التحليل.',
  'Placed equipment:': 'المعدات الموضوعة:',
  'Response language:': 'لغة النتيجة:',
  'Arabic': 'العربية',
  'Sign in to request an analysis.': 'سجّل الدخول لطلب تحليل.',
  'Clear saved analyses': 'مسح التحليلات المحفوظة',
  'Decision support only. Every observation is grounded in the supplied setup, not in match events or outcomes.': 'دعم للقرار فقط. كل ملاحظة مبنية على الإعداد المقدم، وليس على أحداث المباراة أو نتائجها.',
  'Executive Summary': 'الملخص التنفيذي',
  'Game model': 'نموذج اللعب',
  'Setup diagnosis': 'تشخيص الإعداد',
  'Individual instructions': 'تعليمات فردية',
  'Match plan': 'خطة المباراة',
  'In Possession': 'في حالة الاستحواذ',
  'Out of Possession': 'خارج الاستحواذ',
  'Depth': 'العمق',
  'Support and Triangles': 'الدعم والمثلثات',
  'Penetration': 'الاختراق',
  'Goalkeeper Build-up Role': 'دور حارس المرمى في البناء',
  'Compactness': 'التراص',
  'Cover and Balance': 'التغطية والتوازن',
  'Pressing Traps': 'مصائد الضغط',
  'Rest Defense': 'الدفاع الوقائي',
  'Attack to Defense': 'من الهجوم إلى الدفاع',
  'Defense to Attack': 'من الدفاع إلى الهجوم',
  'Strengths and Gaps': 'نقاط القوة والفراغات',
  'Strengths': 'نقاط القوة',
  'Weaknesses and Gaps': 'نقاط الضعف والفراغات',
  'Exploitable zone': 'المنطقة القابلة للاستغلال',
  'Vulnerability zone': 'منطقة الخطر',
  'No entries returned.': 'لم تُرجع أي عناصر.',
  'Player-by-Player Movements': 'تحركات اللاعبين فردياً',
  'Current role': 'الدور الحالي',
  'Off-ball movement': 'التحرك دون الكرة',
  'Trigger': 'المحفز',
  'Exact adjustment': 'التعديل الدقيق',
  'Problem': 'المشكلة',
  'Solution': 'الحل',
  'Expected outcome': 'النتيجة المتوقعة',
  'Actionable Tactical Solutions': 'حلول تكتيكية قابلة للتنفيذ',
  'The analysis request could not be accepted. Please review your setup and try again.': 'تعذّر قبول طلب التحليل. راجع إعدادك ثم حاول مرة أخرى.',
  'Daily analysis limit reached. Your limit resets tomorrow (UTC).': 'تم بلوغ الحد اليومي للتحليل. يُعاد ضبط حدك غداً (بتوقيت UTC).',
  'An analysis is already pending for your account. Please wait for it to finish.': 'يوجد تحليل قيد الانتظار لحسابك. يُرجى الانتظار حتى يكتمل.',
  'Too many requests for now. Please wait a moment and try again.': 'طلبات كثيرة جداً حالياً. يُرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
  'The analysis response could not be read. Please try again.': 'تعذّرت قراءة نتيجة التحليل. يُرجى المحاولة مرة أخرى.',
})

Object.assign(messages, {
  // Live Lecture compact header, docked mini-player and Focus Screen mode.
  'Focus Screen': 'تركيز الشاشة',
  'Fullscreen': 'ملء الشاشة',
  'Exit Fullscreen': 'الخروج من ملء الشاشة',
  'Lecture details': 'تفاصيل المحاضرة',
  'Leave': 'مغادرة',
  'Minimize': 'تصغير',
  'Minimize to pill': 'التصغير إلى شارة عائمة',
  'Expand': 'توسيع',
  'Return': 'عودة',
  'participant': 'مشارك',
  'Live': 'مباشر',
})

Object.assign(messages, {
  // Extended player instructions, conflict handling and format-aware notes.
  'Reset': 'إعادة ضبط',
  'Reset player instructions': 'إعادة ضبط تعليمات اللاعب',
  'Stay central': 'ابقَ في العمق الأوسط',
  'Drift wide': 'انحرف نحو الطرف',
  'Come short': 'اقترب للاستلام القصير',
  'Drop between defenders': 'انزل بين المدافعين',
  'Late arrival in box': 'وصول متأخر لمنطقة الجزاء',
  'Get into box': 'اقتحم منطقة الجزاء',
  'Stay forward': 'ابقَ متقدماً',
  'Cut passing lanes': 'اقطع ممرات التمرير',
  'Tackle harder': 'التحم بقوة أكبر',
  'Stay back while attacking': 'ابقَ خلفياً أثناء الهجوم',
  'Come back on defence': 'ارتد للدفاع',
  'Fly keeper / Join build-up': 'تقدم الحارس / الانضمام للبناء',
  'Shorter passing': 'تمريرات أقصر',
  'Direct passing': 'تمريرات مباشرة',
  'Take risks': 'المجازفة',
  'Hold up ball': 'احتفظ بالكرة',
  'Dribble more': 'مراوغة أكثر',
  'Shoot more often': 'تسديد أكثر',
  'Distribute quickly': 'توزيع سريع',
  'Bilingual, format-aware instructions: 11-a-side, 7-a-side and 5-a-side futsal.': 'تعليمات ثنائية اللغة وتراعي الصيغة: 11 لاعباً، 7 لاعبين، وخماسي الصالات.',
  'Changes apply to Auto Match Simulation runs. Saved Studio keyframes are not overwritten.': 'تُطبَّق التغييرات على جولات محاكاة المباراة التلقائية. لا يتم استبدال إطارات الاستوديو المحفوظة.',
  'Conflicting instructions turn each other off automatically.': 'التعليمات المتعارضة تُلغي بعضها بعضاً تلقائياً.',
  'Player instruction edits affect new Auto Match Simulation runs; saved Studio keyframes are never overwritten.': 'تؤثر تعديلات تعليمات اللاعب على جولات محاكاة المباراة التلقائية الجديدة؛ ولا يتم استبدال إطارات الاستوديو المحفوظة أبداً.',
  'Player instructions updated. Run simulation to preview the new plan.': 'تم تحديث تعليمات اللاعب. شغّل المحاكاة لمعاينة الخطة الجديدة.',
  'Stay central — Keep to a central lane within about a quarter of the pitch width — suited to strikers, central midfielders and centre-backs.': 'ابقَ في ممر مركزي ضمن نحو ربع عرض الملعب — مناسب للمهاجمين ولاعبي الوسط المركزيين وقلوب الدفاع.',
  'Drift wide — Move toward the flank to offer a wide option and stretch the opposition defence.': 'انحرف نحو الطرف لتوفير خيار واسع وتوسيع دفاع الخصم.',
  'Come short — Drop toward the ball carrier to offer a close, accessible passing option.': 'اقترب من حامل الكرة لتوفير خيار تمرير قصير وقريب.',
  'Drop between defenders — When your team builds from its own third, a central midfielder drops between the centre-backs to form a back three.': 'عند بناء اللعب من الثلث الدفاعي، ينزل لاعب الوسط المركزي بين قلبي الدفاع لتشكيل خط خلفي ثلاثي.',
  'Late arrival in box — Time a delayed run to arrive around the penalty area as the attack develops.': 'توقّت انطلاقة متأخرة للوصول إلى محيط منطقة الجزاء مع تطور الهجمة.',
  'Get into box — Attack spaces inside the penalty area when the team reaches the final third.': 'اقتحم المساحات داخل منطقة الجزاء عند وصول الفريق إلى الثلث الأخير.',
  'Stay forward — Stay high and do not track back past halfway while the opponent has possession.': 'ابقَ متقدماً ولا ترتد إلى ما خلف منتصف الملعب أثناء استحواذ الخصم.',
  'Cut passing lanes — Occupy the passing vector between the ball carrier and the most dangerous forward option.': 'اغلق ممر التمرير بين حامل الكرة وأخطر خيار هجومي للخصم.',
  'Tackle harder — Engage tighter and step into challenges with a wider tackle radius.': 'اقترب أكثر واندفع في الالتحامات بنطاق تدخل أوسع.',
  'Stay back while attacking — Hold position no further forward than halfway while your team is in possession.': 'ابقَ خلف منتصف الملعب قدر الإمكان أثناء استحواذ فريقك على الكرة.',
  'Come back on defence — Recover deeper and narrower toward your own goal when possession is lost.': 'ارتد أعمق وأقرب إلى العمق نحو مرماك عند فقدان الاستحواذ.',
  'Fly keeper / Join build-up — Goalkeeper advances to become an extra build-up player. The advance scales with pitch length: strongest in 5-a-side futsal, moderate in 7-a-side and bounded in 11-a-side.': 'يتقدم حارس المرمى ليصبح لاعب بناء إضافياً. يتناسب التقدم مع طول الملعب: الأقوى في خماسي الصالات، ومتوسط في سباعي الجانب، ومحدود في الحادي عشر.',
  'Shorter passing — Prefer close, shorter passing options when on the ball.': 'فضّل خيارات التمرير القصيرة والقريبة عند حيازة الكرة.',
  'Direct passing — Look for longer forward passes and quicker progression up the pitch.': 'ابحث عن تمريرات أمامية أطول وتقدم أسرع نحو مرمى الخصم.',
  'Take risks — Attempt more ambitious, penetrating passes even at the cost of turnovers.': 'جرّب تمريرات أكثر جرأة واختراقاً حتى لو زاد خطر فقدان الكرة.',
  'Hold up ball — Shield and pause on the ball to let runners join the attack.': 'احمِ الكرة وتمهّل عليها لإتاحة الوقت للاعبين للانضمام إلى الهجمة.',
  'Dribble more — Carry the ball forward more often and at higher speed.': 'واصل التقدم بالكرة مرات أكثر وبسرعة أعلى.',
  'Shoot more often — Take on shooting positions and shots earlier in the final third.': 'ابحث عن مواقع التصويب وسدد مبكراً في الثلث الأخير.',
  'Distribute quickly — Goalkeepers and defenders release the ball sooner after winning it — thresholds tighten in smaller formats.': 'يمرر الحراس والمدافعون الكرة أسرع بعد استخلاصها — وتصبح العتبات أقصر في الصيغ الأصغر.',
  'Sweeper-keeper — Position to support the defence behind the back line and sweep through balls when possession is in your own half; scaled to every pitch format.': 'تمركز خلف خط الدفاع لمساندة الدفاع وتغطية الكرات المتجاوزة عند وجود الكرة في نصف ملعبك؛ يتناسب مع كل صيغة ملعب.',
})

Object.assign(messages, {
  // Live Lecture host quota, active room and error states.
  'Unlimited': 'غير محدود',
  'Live Lecture daily limit reached (2 new lectures per 24 hours). You can still rejoin an existing room, or start a new lecture after 24 hours.': 'وصلت إلى الحد اليومي للمحاضرات المباشرة (محاضرتان جديدتان كل 24 ساعة). يمكنك إعادة الانضمام إلى غرفة موجودة، أو بدء محاضرة جديدة بعد 24 ساعة.',
  'You already have an active live lecture. Rejoin your existing room instead.': 'لديك محاضرة مباشرة نشطة بالفعل. أعد الانضمام إلى غرفتك الحالية بدلاً من ذلك.',
  'You already have an active live lecture. Reopened your existing room.': 'لديك محاضرة مباشرة نشطة بالفعل. أُعيد فتح غرفتك الحالية.',
  'Live Lecture is temporarily unavailable. Please try again.': 'المحاضرة المباشرة غير متاحة مؤقتاً. يُرجى المحاولة مرة أخرى.',
  'Live Lecture sign-in could not be verified. Please try again.': 'تعذّر التحقق من تسجيل الدخول للمحاضرة المباشرة. يُرجى المحاولة مرة أخرى.',
})

Object.assign(messages, {
  // Player instruction tag categories (the 'Goalkeeper' label already exists above).
  'Movement & Positioning': 'الحركة والتمركز',
  'Attacking Runs': 'التحركات الهجومية',
  'On the Ball & Passing': 'اللعب بالكرة والتمرير',
  'Pressing & Defending': 'الضغط والدفاع',
})

Object.assign(messages, {
  // Simplified Account & workspace page.
  'Your account, workspaces and team access.': 'حسابك ومساحات عملك وصلاحيات فريقك.',
  'Account': 'الحساب',
  'Team Members': 'أعضاء الفريق',
  'More': 'المزيد',
  'Personal': 'شخصية',
  'Team': 'فريق',
  'Open': 'فتح',
  'New Team Workspace': 'مساحة عمل فريق جديدة',
  'Preparing your workspace…': 'جارٍ تجهيز مساحة عملك…',
  'Sign in to sync across your devices.': 'سجّل الدخول للمزامنة بين أجهزتك.',
  'Cloud sync is not configured. Work stays on this device.': 'المزامنة السحابية غير معدّة. يبقى عملك على هذا الجهاز.',
  'Connect Supabase to sync workspaces across your devices.': 'اربط Supabase لمزامنة مساحات العمل بين أجهزتك.',
  'Team workspace created.': 'تم إنشاء مساحة عمل الفريق.',
  'Invitation role': 'دور المدعو',
  'Invite email': 'بريد الدعوة',
  'Analyst (read-only)': 'محلل (قراءة فقط)',
  'Coach (editor)': 'مدرب (محرر)',
  'Create invite link': 'إنشاء رابط دعوة',
  'Invite link': 'رابط الدعوة',
  'Created invite link': 'رابط الدعوة المنشأ',
  'Copy link': 'نسخ الرابط',
  'The link works once for the invited email and expires in 7 days.': 'يعمل الرابط مرة واحدة لبريد الدعوة وينتهي بعد 7 أيام.',
  'Members': 'الأعضاء',
  'Pending invitations': 'الدعوات المعلقة',
  'Cancel invitation': 'إلغاء الدعوة',
  'Invite link created. It can be used once by the invited email.': 'تم إنشاء رابط الدعوة. يمكن استخدامه مرة واحدة من البريد المدعو.',
  'Invite link copied.': 'تم نسخ رابط الدعوة.',
  'Select and copy the invite link above.': 'حدّد رابط الدعوة أعلاه وانسخه.',
  'Invitation cancelled.': 'تم إلغاء الدعوة.',
  'Resolve sync conflict': 'حل تعارض المزامنة',
  'Both copies changed since the last sync. Choose which one to keep.': 'تغيّرت النسختان منذ آخر مزامنة. اختر النسخة التي تريد الاحتفاظ بها.',
  'Recover interrupted sync': 'استعادة مزامنة متوقفة',
  'A save was interrupted. Restore the copy from before, or finish the interrupted restore.': 'توقفت عملية حفظ. استعد النسخة السابقة أو أكمل الاستعادة المتوقفة.',
  'Older local data': 'بيانات محلية أقدم',
  'This browser has older coaching data saved before accounts.': 'يحتوي هذا المتصفح على بيانات تدريب أقدم محفوظة قبل الحسابات.',
  'Some older local project data could not be read. Download the backup before importing.': 'تعذّرت قراءة بعض بيانات المشروع المحلية الأقدم. نزّل النسخة الاحتياطية قبل الاستيراد.',
  'Import into this account': 'استيراد إلى هذا الحساب',
  'Download backup': 'تنزيل النسخة الاحتياطية',
  'Keep hidden': 'إبقاؤها مخفية',
  'Older local data imported into this account. A backup was kept.': 'تم استيراد البيانات المحلية الأقدم إلى هذا الحساب. تم الاحتفاظ بنسخة احتياطية.',
  'Older local data stays hidden and untouched on this device.': 'تبقى البيانات المحلية الأقدم مخفية دون تغيير على هذا الجهاز.',
  'Older local data could not be hidden.': 'تعذّر إخفاء البيانات المحلية الأقدم.',
  'Workspaces could not be loaded.': 'تعذّر تحميل مساحات العمل.',
  'Workspace members could not be loaded.': 'تعذّر تحميل أعضاء مساحة العمل.',
  'The invitation could not be accepted.': 'تعذّر قبول الدعوة.',
  'Invitation accepted. The team workspace is now in your workspace list.': 'تم قبول الدعوة. أصبحت مساحة عمل الفريق في قائمة مساحات عملك.',
  'Sign in with the email address that received the invitation to accept workspace access.': 'سجّل الدخول بالبريد الإلكتروني الذي تلقّى الدعوة لقبول الوصول إلى مساحة العمل.',
  'Signed in. Loading your private workspace and local data…': 'تم تسجيل الدخول. يجري تحميل مساحة عملك الخاصة وبياناتك المحلية…',
  'Account created and signed in. Loading your private workspace…': 'تم إنشاء الحساب وتسجيل الدخول. يجري تحميل مساحة عملك الخاصة…',
  'Account created. Check your email to confirm it, then sign in.': 'تم إنشاء الحساب. تحقق من بريدك الإلكتروني ثم سجّل الدخول.',
  'The action could not be completed.': 'تعذّر إكمال الإجراء.',
  'Your latest changes are still syncing. Stay online and try again before opening another workspace.': 'لا تزال أحدث تغييراتك قيد المزامنة. ابقَ متصلاً وحاول مرة أخرى قبل فتح مساحة عمل أخرى.',
  // Short status badges requested for the Account card.
  'Synced': 'متزامن',
  'Saving…': 'جاري الحفظ…',
  'Offline': 'بدون إنترنت',
  'Conflict': 'تعارض',
  'Sync issue': 'مشكلة في المزامنة',
  'Sync details': 'تفاصيل المزامنة',
  'The workspace could not be opened yet.': 'تعذّر فتح مساحة العمل بعد.',
  'Retry sync first. Continuing discards the unsynced changes on this device; a recovery copy is kept.': 'أعد محاولة المزامنة أولاً. المتابعة ستتجاهل التغييرات غير المتزامنة على هذا الجهاز؛ وستبقى نسخة للاستعادة.',
  'Discard local changes and switch': 'تجاهل التغييرات المحلية والتبديل',
})

Object.assign(messages, {
  // Performance Analysis saved-run review, deletion and export.
  'Watch, review and export completed saved simulation runs from this browser.': 'شاهد المحاكاة المحفوظة المكتملة وراجعها وصدّرها من هذا المتصفح.',
  'Watch, download or delete a saved run': 'شاهد المحاكاة المحفوظة أو نزّلها أو احذفها',
  'Play a saved run here, export a zero-server-cost 30-second video of the simulation canvas, or delete a run you no longer need. Short runs loop; longer runs are smoothly compressed to fit.': 'شغّل المحاكاة المحفوظة هنا، أو صدّر فيديو مدته 30 ثانية من لوحة المحاكاة دون خادم، أو احذف المحاكاة التي لم تعد تحتاجها. المحاكاة القصيرة تُكرر، والطويلة تُضغط بسلاسة لتناسب المدة.',
  'Delete run': 'حذف المحاكاة',
  'Deleting…': 'جارٍ الحذف…',
  'Delete saved run?': 'حذف المحاكاة المحفوظة؟',
  'This permanently removes the saved simulation and its playback from this browser. It cannot be undone.': 'سيؤدي هذا إلى حذف المحاكاة المحفوظة وتشغيلها من هذا المتصفح نهائياً. لا يمكن التراجع عن ذلك.',
  'The saved run could not be deleted. Please try again.': 'تعذّر حذف المحاكاة المحفوظة. حاول مرة أخرى.',
  'Saved runs to watch, review and export': 'محاكاة محفوظة للمشاهدة والمراجعة والتصدير',
  'Run and save a simulation in Match Simulator to review its 3D playback here and export its coaching report.': 'شغّل محاكاة واحفظها في محاكي المباراة لمراجعة تشغيلها ثلاثي الأبعاد هنا وتصدير تقرير التدريب الخاص بها.',
  'Coach-entered workspace context': 'سياق مساحة العمل الذي أدخله المدرب',
  'Add real squads, formations and tactical drawings in Studio before rehearsing them in the simulator.': 'أضف الفرق والتشكيلات والرسومات التكتيكية الحقيقية في الاستوديو قبل التدرب عليها في المحاكي.',

  // Match Simulator single-team setup and ball size control.
  'Ball position, size, initial possession, duration and seed are explicit run inputs.': 'موضع الكرة وحجمها والاستحواذ الأولي والمدة والبذرة مدخلات واضحة للمحاكاة.',
  'Ball size': 'حجم الكرة',
  'Ball size scale': 'مقياس حجم الكرة',
  'Assign at least one real lineup player to either side; one side is enough.': 'عيّن لاعباً حقيقياً واحداً على الأقل من التشكيلة في أي جانب؛ يكفي جانب واحد.',
  'away. Assign at least one real lineup player to either side; one side is enough.': 'للضيف. عيّن لاعباً حقيقياً واحداً على الأقل من التشكيلة في أي جانب؛ يكفي جانب واحد.',
  'Assign real players to at least one side before simulating (up to 5 per side).': 'عيّن لاعبين حقيقيين في جانب واحد على الأقل قبل تشغيل المحاكاة (حتى 5 لكل جانب).',
  'Assign real players to at least one side before simulating (up to 7 per side).': 'عيّن لاعبين حقيقيين في جانب واحد على الأقل قبل تشغيل المحاكاة (حتى 7 لكل جانب).',
  'Assign real players to at least one side before simulating (up to 11 per side).': 'عيّن لاعبين حقيقيين في جانب واحد على الأقل قبل تشغيل المحاكاة (حتى 11 لكل جانب).',
  'Assign at least one real player to the side that starts with possession.': 'عيّن لاعباً حقيقياً واحداً على الأقل في الجانب الذي يبدأ بالاستحواذ.',
  'Ball size scale must be between 0.5 and 2.': 'يجب أن يكون مقياس حجم الكرة بين 0.5 و2.',
  'Every assigned slot needs exactly one simulation participant.': 'يحتاج كل مركز معيّن إلى مشارك واحد بالضبط في المحاكاة.',

  // Match Simulator controls and Performance Analysis review accessibility copy.
  'Saved simulations': 'المحاكاة المحفوظة',
  'Active workspace context': 'سياق مساحة العمل النشطة',
  'Active session': 'الحصة النشطة',
  'Saved simulation for 3D review': 'المحاكاة المحفوظة للمراجعة ثلاثية الأبعاد',
  'Replay the saved simulation frame by frame using the original lineup and tactical drawing snapshot.': 'أعد تشغيل المحاكاة المحفوظة إطاراً بإطار باستخدام التشكيلة الأصلية ولقطة الرسومات التكتيكية.',
  'This saved run has no reviewable frames.': 'لا تحتوي هذه المحاكاة المحفوظة على إطارات قابلة للمراجعة.',
  'Saved simulation runs could not be loaded.': 'تعذّر تحميل المحاكاة المحفوظة.',
  'Delete scenario': 'حذف السيناريو',
  'Download raw scenario backup': 'تنزيل النسخة الاحتياطية الخام للسيناريو',
  'Simulation workspace format': 'صيغة مساحة عمل المحاكاة',
  'Simulation duration seconds': 'مدة المحاكاة بالثواني',
  'Simulation tick seconds': 'فاصل المحاكاة بالثواني',
  'Simulation seed': 'البذرة العشوائية للمحاكاة',
  'Ball horizontal position percent': 'النسبة المئوية لموضع الكرة أفقياً',
  'Ball vertical position percent': 'النسبة المئوية لموضع الكرة عمودياً',
  'Derived run output': 'ناتج التشغيل المشتق',
  'Simulated results': 'النتائج المحاكاة',
  "Totals below are calculated from this run's frames and rule events. They are not observed match statistics.": 'تُحسب الإجماليات أدناه من إطارات هذا التشغيل وأحداث القواعد، وليست إحصاءات مباراة مرصودة.',
  'Equal-duration runs': 'محاكاة متساوية المدة',
  'Scenario comparison': 'مقارنة السيناريوهات',
})
