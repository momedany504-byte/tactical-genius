import { useSyncExternalStore } from 'react'
export type Language = 'en' | 'ar'
const messages: Record<string, string> = {
  'Dashboard': 'لوحة التحكم', 'Tactical Studio': 'الاستوديو التكتيكي', 'Squad Builder': 'إعداد الفريق', 'Sessions': 'الحصص',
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
  'Up to 200 drawings; zones support 64 corners. Export JSON to keep a portable backup.': 'يمكنك إضافة ٢٠٠ رسم، وتدعم المناطق ٦٤ زاوية. صدّر JSON للاحتفاظ بنسخة احتياطية.',
  'Format reference': 'مرجع الصيغ', 'Official dimensions behind every environment': 'الأبعاد الرسمية لكل ملعب',
  'Live data': 'بيانات مباشرة', 'Confirm': 'تأكيد', 'Cancel': 'إلغاء',
}
let language: Language = 'en'
const listeners = new Set<() => void>()
export function translate(text: string, locale = language): string { return locale === 'ar' ? messages[text] ?? text : text }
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
