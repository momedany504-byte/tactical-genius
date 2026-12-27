/**
 * Tactical Genius legal copy, kept as structured bilingual data so the Privacy
 * Policy and Terms of Service share one layout, one Last Updated date and one
 * set of section anchors in English and Arabic.
 *
 * The copy is written at product level and deliberately names no vendors,
 * infrastructure, automation services or deployment settings. The contact section
 * intentionally stays free of hard-coded addresses: its live links come from
 * `src/config/socialLinks.ts` (see ContactChannels in LegalPage). Section ids
 * are stable URL fragments and never translated.
 */

import { PRICING } from '@/config/pricing'

export type LegalDocumentId = 'privacy' | 'terms' | 'refund'
export type LegalLanguage = 'en' | 'ar'

export interface LegalSection {
  /** Stable URL fragment (same in both languages). */
  id: string
  title: string
  paragraphs: readonly string[]
  bullets?: readonly string[]
  /** Paragraphs shown after the bullets. */
  closing?: readonly string[]
  /** Render the current contact channels from the central config below the copy. */
  contact?: boolean
  /** Render the standalone Refund Policy cross-link. */
  refundLink?: boolean
  /** Render the official support email, or a visible pre-launch placeholder when it is not configured. */
  refundContact?: boolean
}

export interface LegalDocument {
  id: LegalDocumentId
  title: string
  summary: string
  /** ISO date shown in the "Last Updated" badge and the schema.org timestamp. */
  lastUpdated: string
  /** Optional month/year display for policies that intentionally omit the day. */
  lastUpdatedLabel?: string
  sections: readonly LegalSection[]
}

export const LEGAL_LAST_UPDATED = '2026-12-27'

const privacyEnglish: LegalDocument = {
  id: 'privacy',
  title: 'Privacy Policy',
  summary: 'What Tactical Genius collects, how we use it and what stays on your own device.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'introduction',
      title: 'Introduction',
      paragraphs: [
        'Tactical Genius is a browser-based football coaching workspace with a 3D tactical studio, simulation, exports, Live Lectures and an AI Tactical Analyst (the "Service").',
        'This Policy explains what we collect, how we use it and your choices. It does not cover third-party services we do not control.',
      ],
    },
    {
      id: 'information-we-collect',
      title: 'Information We Collect',
      paragraphs: ['We collect only what the coaching workspace needs:'],
      bullets: [
        'Account details — email, display name and workspace membership.',
        'Tactical content — sessions, squads, player profiles, formations, tactics, drawings, simulations and analyses, with player details and photos.',
        'Live Lecture data — host, room identifier and usage counters. Audio, video and screen sharing run through a third-party service and are not recorded.',
        'Usage counters — the AI analysis limit (3 per 24 hours), Live Lecture host limit (2 per 24 hours) and one active room.',
        'Optional analytics — aggregated events such as page views, clicks and exports. Emails, passwords, tactics and room links are never sent.',
      ],
      closing: [
        'We do not request precise location, card details, government identifiers or sensitive data.',
      ],
    },
    {
      id: 'local-storage-and-caching',
      title: 'Data on Your Device',
      paragraphs: [
        'Tactical Genius is local-first. Sessions, squads, formations, simulations, analyses and preferences stay in your browser on this device; without an account, that is your only copy.',
        'With cloud sync, workspace data is stored in your account to restore it across devices and share it with your team. Offline edits sync when you reconnect.',
        'Optional app installation keeps only the app shell and static files for faster loading, never workspace data. Clear local data any time in your browser settings.',
      ],
    },
    {
      id: 'how-we-use-information',
      title: 'How We Use Information',
      paragraphs: [
        'We use information to run and sync workspaces, deliver requested AI analyses and Live Lectures, enforce limits, prevent abuse and improve the Service.',
        'We never sell personal information, use tactical content for advertising or train third-party AI models. Data reaches an AI provider only when you request an analysis.',
        'You can object to optional analytics through browser controls or by contacting us.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'Third-Party Service Providers',
      paragraphs: ['We use trusted providers that process data on our behalf:'],
      bullets: [
        'Cloud infrastructure — authentication, storage, sync and online functions for workspaces, lectures and analysis.',
        'AI providers — relevant workspace data and match facts, sent only when you request an analysis.',
        'Video providers — audio, video and screen sharing for Live Lectures.',
        'Analytics providers — aggregated usage events, only when analytics is enabled.',
      ],
    },
    {
      id: 'live-lectures-and-media',
      title: 'Live Lectures and Media',
      paragraphs: [
        'Live Lectures run on a third-party video service. We do not record audio, video, screen sharing or chat on our servers.',
        'Room links carry access identifiers, so anyone with a link may join a public or unauthenticated room. Share links only with intended participants.',
        "Participants are responsible for their conduct and local recordings. Never record or share another person's image, voice or data without lawful consent.",
      ],
    },
    {
      id: 'data-retention-and-security',
      title: 'Data Retention and Security',
      paragraphs: [
        'Local data stays until you clear it. Cloud workspaces are deleted or anonymised after a valid deletion request (see "Your Rights").',
        'Cloud data is protected by workspace access controls, permission checks, enforced limits and short-lived room links. Traffic is encrypted in transit.',
        'No method of transmission or storage is fully secure. Use a strong, unique password and sign out on shared devices.',
      ],
    },
    {
      id: 'your-rights',
      title: 'Your Rights',
      paragraphs: [
        'Subject to applicable law, you may request access to, correction or deletion of your data, export a copy, object to processing or withdraw analytics consent.',
        'To request account or data deletion, contact us through the Contact section. We may verify your identity and will respond within the timeframe required by law. Deletion does not erase copies others already saved.',
      ],
    },
    {
      id: 'children-and-policy-updates',
      title: "Children's Privacy and Policy Updates",
      paragraphs: [
        "Tactical Genius is for adult and professional users, not children under 16 (or the minimum age where you live). We do not knowingly collect children's data; contact us if a child has provided any.",
        'We may update this Policy as the Service or law changes. Revised versions will be posted here with a new "Last updated" date, and material changes notified through the Service. Continued use means you accept them.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact Information',
      contact: true,
      paragraphs: [
        'For questions, requests or complaints about this Policy or your data, contact Tactical Genius through the channels below. We aim to respond promptly and in good faith.',
      ],
    },
  ],
}

const privacyArabic: LegalDocument = {
  id: 'privacy',
  title: 'سياسة الخصوصية',
  summary: 'ما يجمعه Tactical Genius وكيف يستخدمه وما يبقى على جهازك.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'introduction',
      title: 'المقدمة',
      paragraphs: [
        'Tactical Genius مساحة عمل تدريبية لكرة القدم عبر المتصفح، تضم استوديو تكتيكياً ثلاثي الأبعاد ومحاكاة وتصدير فيديو ومحاضرات مباشرة ومحللاً تكتيكياً بالذكاء الاصطناعي ("الخدمة").',
        'توضح هذه السياسة ما نجمعه وكيف نستخدمه وخياراتك، ولا تشمل خدمات الأطراف الثالثة التي لا نتحكم فيها.',
      ],
    },
    {
      id: 'information-we-collect',
      title: 'البيانات التي نجمعها',
      paragraphs: ['لا نجمع إلا ما تحتاجه مساحة العمل التدريبية:'],
      bullets: [
        'بيانات الحساب — البريد الإلكتروني واسم العرض والفريق.',
        'المحتوى التكتيكي — الحصص والفرق وملفات اللاعبين والتشكيلات والخطط والرسومات والمحاكاة والتحليلات، مع تفاصيل اللاعبين وصورهم.',
        'بيانات المحاضرات المباشرة — المضيف ومعرّف الغرفة والعدّادات. أما الصوت والفيديو ومشاركة الشاشة فتعمل عبر خدمة طرف ثالث ولا نسجّلها.',
        'عدّادات الاستخدام — حدّ التحليلات (3 كل 24 ساعة) وحدّ استضافة المحاضرات (محاضرتان كل 24 ساعة) وقاعدة الغرفة النشطة الواحدة.',
        'تحليلات اختيارية — أحداث مجمّعة مثل مشاهدات الصفحات والنقرات والتصدير. لا تُرسل عناوين البريد أو كلمات المرور أو الخطط أو روابط الغرف.',
      ],
      closing: ['لا نطلب الموقع الدقيق أو بيانات البطاقات أو معرّفات الهوية الحكومية أو البيانات الحساسة.'],
    },
    {
      id: 'local-storage-and-caching',
      title: 'البيانات على جهازك',
      paragraphs: [
        'Tactical Genius محلي أولاً. تبقى الحصص والفرق والتشكيلات والمحاكاة والتحليلات والتفضيلات في متصفحك على هذا الجهاز؛ ودون حساب، فهي النسخة الوحيدة.',
        'مع المزامنة السحابية، تُحفظ بيانات مساحة العمل في حسابك لاستعادتها على أجهزتك ومشاركتها مع فريقك. وتُزامَن تعديلاتك دون اتصال عند عودة الاتصال.',
        'تثبيت التطبيق اختيارياً يبقي هيكل التطبيق والملفات الثابتة فقط لتسريع التحميل، ولا يحتفظ ببيانات مساحة العمل. ويمكنك مسح البيانات المحلية في أي وقت من إعدادات المتصفح.',
      ],
    },
    {
      id: 'how-we-use-information',
      title: 'كيف نستخدم البيانات',
      paragraphs: [
        'نستخدم البيانات لتشغيل مساحات العمل ومزامنتها، وتقديم التحليلات والمحاضرات المطلوبة، وتطبيق الحدود ومنع إساءة الاستخدام وتحسين الخدمة.',
        'لا نبيع البيانات الشخصية ولا نستخدم المحتوى التكتيكي للإعلانات أو لتدريب نماذج ذكاء اصطناعي لطرف ثالث. ولا تصل البيانات إلى المزوّد إلا عندما تطلب التحليل.',
        'يمكنك الاعتراض على التحليلات الاختيارية عبر إعدادات المتصفح أو بالتواصل معنا.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'مزوّدو الخدمات من الأطراف الثالثة',
      paragraphs: ['نستعين بمزوّدين موثوقين يعالجون البيانات نيابةً عنا:'],
      bullets: [
        'البنية السحابية — المصادقة والتخزين والمزامنة والخدمات عبر الإنترنت لمساحات العمل والمحاضرات والتحليل.',
        'مزوّدو الذكاء الاصطناعي — بيانات مساحة العمل والوقائع المحسوبة، وتُرسل فقط عند طلبك التحليل.',
        'مزوّدو الفيديو — الصوت والفيديو ومشاركة الشاشة للمحاضرات المباشرة.',
        'مزوّدو التحليلات — أحداث استخدام مجمّعة، فقط عند تفعيل التحليلات الاختيارية.',
      ],
    },
    {
      id: 'live-lectures-and-media',
      title: 'المحاضرات المباشرة والوسائط',
      paragraphs: [
        'تعمل المحاضرات المباشرة عبر خدمة فيديو تابعة لطرف ثالث. ولا نسجّل الصوت أو الفيديو أو مشاركة الشاشة أو الدردشة على خوادمنا.',
        'تحتوي روابط الغرف على معرّفات وصول، لذا قد ينضم أي حامل للرابط إلى غرفة عامة أو غير مصادَق عليها. شاركها مع المشاركين المستهدفين فقط.',
        'يتحمّل المشاركون مسؤولية سلوكهم وتسجيلاتهم المحلية. لا تسجّل صورة الغير أو صوته أو بياناته أو تشاركها دون موافقة قانونية.',
      ],
    },
    {
      id: 'data-retention-and-security',
      title: 'الاحتفاظ بالبيانات وأمنها',
      paragraphs: [
        'تبقى البيانات المحلية حتى تمسحها. وتُحذف مساحات العمل السحابية أو تُجهَّل بعد طلب حذف صالح (انظر "حقوقك").',
        'نحمي البيانات السحابية بضوابط وصول، وفحوص صلاحيات، وحدود مفروضة، وروابط غرف قصيرة الأجل. ويُشفَّر الاتصال أثناء النقل.',
        'لا توجد وسيلة نقل أو تخزين آمنة تماماً. استخدم كلمة مرور قوية وفريدة وسجّل الخروج على الأجهزة المشتركة.',
      ],
    },
    {
      id: 'your-rights',
      title: 'حقوقك',
      paragraphs: [
        'وفقاً للقانون المعمول به، يحق لك طلب الوصول إلى بياناتك أو تصحيحها أو حذفها، وتصدير نسخة منها، والاعتراض على معالجتها أو سحب الموافقة على التحليلات الاختيارية.',
        'لطلب حذف الحساب أو البيانات، تواصل معنا عبر قسم التواصل. وقد نتحقق من هويتك وسنرد خلال المدة التي يفرضها القانون. ولا يمحي الحذف النسخ التي حفظها الآخرون.',
      ],
    },
    {
      id: 'children-and-policy-updates',
      title: 'خصوصية الأطفال وتحديثات السياسة',
      paragraphs: [
        'Tactical Genius موجّه إلى البالغين والمهنيين، لا إلى الأطفال دون السادسة عشرة (أو السن الأدنى في نطاقك القضائي). لا نجمع بيانات الأطفال عن علم؛ تواصل معنا إذا قدّم طفل أي بيانات.',
        'قد نحدّث هذه السياسة بتغيّر الخدمة أو القانون. سننشر النسخة المعدّلة هنا بتاريخ "آخر تحديث" جديد ونبلّغ بالتغييرات الجوهرية عبر الخدمة. ويُعدّ استمرار الاستخدام موافقةً عليها.',
      ],
    },
    {
      id: 'contact',
      title: 'بيانات التواصل',
      contact: true,
      paragraphs: [
        'لأي سؤال أو طلب أو شكوى بشأن هذه السياسة أو بياناتك، تواصل مع Tactical Genius عبر القنوات أدناه. نهدف إلى الرد سريعاً وبحسن نية.',
      ],
    },
  ],
}

const termsEnglish: LegalDocument = {
  id: 'terms',
  title: 'Terms of Service',
  summary: 'The rules for using the Tactical Genius coaching workspace and its features.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'acceptance',
      title: 'Acceptance and Eligibility',
      paragraphs: [
        'By using the Tactical Genius website, app or services (the "Service") or creating an account, you accept these Terms and the Privacy Policy.',
        'You must be at least 16 (or the digital age of consent where you live) and able to enter a binding agreement. Using the Service for an organisation confirms you are authorised.',
      ],
    },
    {
      id: 'service-description',
      title: 'Service Description',
      paragraphs: [
        'Tactical Genius is a browser-based football coaching workspace with a 3D tactical studio for 11v11, 7v7 and 5v5 futsal, simulation, export, Live Lectures and an AI Tactical Analyst.',
        'It is a coaching aid: it does not officiate matches, replace professional judgement or give medical, legal or financial advice. Features may change.',
      ],
    },
    {
      id: 'accounts-and-security',
      title: 'Accounts and Security',
      paragraphs: [
        'You are responsible for your account information, credentials and all activity under it. Use a strong password and report suspected unauthorised access.',
        'If you invite team members, you choose their roles and remove access when it ends. Do not share private Live Lecture links with third parties. We may suspend accounts that breach these Terms or pose a security risk.',
      ],
    },
    {
      id: 'fair-use-and-limits',
      title: 'Fair Use and Usage Limits',
      paragraphs: [
        'To keep the Service fair, rolling limits apply: 3 AI analyses per account and 2 new Live Lectures per host per 24 hours, with one active room at a time. Current limits are shown in the product.',
        'Limits may change for capacity, security or provider constraints. Evading limits, such as by creating multiple accounts or automating requests, breaches these Terms.',
      ],
    },
    {
      id: 'live-lecture-conduct',
      title: 'Live Lecture Conduct',
      paragraphs: ['Do not use Live Lectures or the Service to:'],
      bullets: [
        'send spam or bulk unsolicited messages;',
        'harass, threaten or discriminate;',
        'share unlawful, defamatory or harmful content;',
        'impersonate anyone or misstate your affiliation;',
        'upload malware or disrupt the Service;',
        'infringe intellectual-property or privacy rights; or',
        "record or share another's image, voice or data without consent.",
      ],
      closing: [
        "Hosts are responsible for their sessions and attendees, who must follow the host's instructions and rules.",
        'We may remove content, end a lecture or suspend accounts for serious breaches.',
      ],
    },
    {
      id: 'ai-disclaimer',
      title: 'AI Tactical Analyst Disclaimer',
      paragraphs: [
        'The AI Tactical Analyst generates coaching ideas from the tactical inputs you provide. Outputs are probabilistic aids and may be incomplete or wrong.',
        "AI outputs are not professional, medical, legal or financial advice and do not replace a coach's judgement. Verify them against your knowledge and player welfare.",
        'Do not submit personal or sensitive data about others without a lawful basis. You can clear saved analyses at any time.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'Third-Party Services',
      paragraphs: [
        'The Service relies on independent third-party providers for hosting, video and AI analysis. Their terms, availability and data locations may change.',
        'Live Lectures need a working video service and connection; public rooms are open to anyone with the link. AI analyses may be delayed when providers are busy.',
        'Links to third-party sites do not imply endorsement; their services are governed by their own terms.',
      ],
    },
    {
      id: 'intellectual-property',
      title: 'Intellectual Property',
      paragraphs: [
        'Tactical Genius, its name, logo, interface, source code, design and trademarks belong to us or our licensors. You may not copy, resell or reverse engineer the Service except as allowed by law.',
        'You keep ownership of the tactics, formations, squad data, drawings, reports and videos you create ("User Content") and grant us a licence to host, process and display it.',
        'You need the rights and consents to submit User Content, including player data and photos.',
      ],
    },
    {
      id: 'availability-and-warranty',
      title: 'Availability and Warranty',
      paragraphs: [
        'The Service is provided "as is" and "as available", without warranties of any kind, including merchantability, fitness for a particular purpose or uninterrupted availability.',
        'We may change, suspend or discontinue features, formats, limits or providers at any time. Keep your own backups; no feature or export format is guaranteed to stay compatible.',
        'Some jurisdictions do not allow certain exclusions, so parts of this section may not apply to you.',
      ],
    },
    {
      id: 'liability-and-indemnification',
      title: 'Liability and Indemnification',
      paragraphs: [
        'To the fullest extent permitted by law, Tactical Genius and its operators are not liable for indirect, incidental or consequential damages, or lost profits, data or opportunities.',
        'Our total liability for any claim is limited to the greater of what you paid us in the preceding twelve months or one hundred United States dollars.',
        'You agree to indemnify Tactical Genius and its operators against claims, damages and legal costs arising from your misuse of the Service or breach of these Terms.',
      ],
    },
    {
      id: 'changes-and-contact',
      title: 'Changes and Contact',
      contact: true,
      paragraphs: [
        'We may update these Terms as the Service, law or risk practices change. Revised Terms will be posted here with a new "Last updated" date and material changes notified through the Service. Continued use means you accept them.',
        'If any provision is invalid or unenforceable, the rest remain in full force. Questions about these Terms can go through the channels below.',
      ],
    },
    {
      id: 'refund-policy',
      title: 'Refund & Cancellation Policy',
      refundLink: true,
      paragraphs: ['Paid plans and cancellations are covered by our standalone Refund & Cancellation Policy.'],
    },
  ],
}

const termsArabic: LegalDocument = {
  id: 'terms',
  title: 'الشروط والأحكام',
  summary: 'القواعد المنظّمة لاستخدام مساحة عمل Tactical Genius ومزاياها.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'acceptance',
      title: 'قبول الشروط والأهلية',
      paragraphs: [
        'باستخدامك موقع Tactical Genius أو تطبيقه ("الخدمة") أو إنشائك حساباً، توافق على هذه الشروط وسياسة الخصوصية.',
        'يجب أن يكون عمرك 16 عاماً على الأقل (أو السن الرقمي في بلدك) وأن تمتلك الأهلية القانونية. واستخدامك الخدمة لمؤسسة يعني أنك مفوّض بذلك.',
      ],
    },
    {
      id: 'service-description',
      title: 'وصف الخدمة',
      paragraphs: [
        'Tactical Genius مساحة عمل تدريبية لكرة القدم عبر المتصفح، تضم استوديو تكتيكياً ثلاثي الأبعاد لملاعب 11 ضد 11 و7 ضد 7 وخماسي الصالات، ومحاكاة وتصدير فيديو ومحاضرات مباشرة ومحللاً تكتيكياً بالذكاء الاصطناعي.',
        'الخدمة أداة مساعدة للتدريب، لا تدير المباريات ولا تغني عن الحكم المهني أو المشورة الطبية أو القانونية أو المالية.',
      ],
    },
    {
      id: 'accounts-and-security',
      title: 'الحسابات والأمن',
      paragraphs: [
        'أنت مسؤول عن بيانات حسابك وبيانات الدخول وكل نشاط يجري عبره. استخدم كلمة مرور قوية وفريدة وأبلغنا عن أي وصول غير مصرّح به.',
        'إذا دعوت أعضاء فريق، فأنت تختار أدوارهم وتزيل صلاحياتهم عند انتهاء الحاجة. لا تشارك روابط المحاضرات الخاصة مع جهات غير موثوقة. وقد نعلّق الحسابات المخالفة لهذه الشروط أو المهددة للأمن.',
      ],
    },
    {
      id: 'fair-use-and-limits',
      title: 'الاستخدام العادل وحدود الاستخدام',
      paragraphs: [
        'حدود الاستخدام: 3 تحليلات بالذكاء الاصطناعي لكل حساب، ومحاضران مباشران جديدان لكل مضيف كل 24 ساعة، مع غرفة نشطة واحدة فقط. وتُعرض الحدود الحالية في المنتج.',
        'قد تتغير الحدود حسب السعة أو الأمن أو قيود المزوّدين. ويُعدّ التحايل عليها، كإنشاء حسابات متعددة أو أتمتة الطلبات، مخالفةً لهذه الشروط.',
      ],
    },
    {
      id: 'live-lecture-conduct',
      title: 'سلوك المحاضرات المباشرة',
      paragraphs: ['يُحظر استخدام المحاضرات المباشرة أو الخدمة في:'],
      bullets: [
        'إرسال رسائل مزعجة أو جماعية؛',
        'مضايقة الآخرين أو تهديدهم أو التمييز ضدهم؛',
        'نشر محتوى غير قانوني أو تشهيري أو ضار؛',
        'انتحال شخصية أحد أو تضليل الارتباط بمؤسسة؛',
        'رفع برمجيات خبيثة أو تعطيل الخدمة؛',
        'انتهاك حقوق الملكية الفكرية أو الخصوصية؛ أو',
        'تسجيل صورة الغير أو صوته أو بياناته دون موافقة؛',
      ],
      closing: [
        'المضيف مسؤول عن جلسته ومن يقبلهم، وعلى المشاركين اتباع تعليماته والقواعد.',
        'ولنا إزالة المحتوى أو إنهاء محاضرة أو تعليق الحسابات عند المخالفات الجسيمة.',
      ],
    },
    {
      id: 'ai-disclaimer',
      title: 'إخلاء مسؤولية المحلل التكتيكي بالذكاء الاصطناعي',
      paragraphs: [
        'يولّد المحلل التكتيكي بالذكاء الاصطناعي أفكاراً تدريبية من المدخلات التي تقدّمها. مخرجاته أدوات مساعدة احتمالية قد تكون ناقصة أو خاطئة.',
        'وليست مشورة مهنية أو طبية أو قانونية أو مالية ولا تغني عن حكم المدرب المؤهل. تحقّق من كل توصية في ضوء معرفتك ورفاهية اللاعبين.',
        'لا ترسل بيانات شخصية أو حساسة عن الآخرين دون أساس قانوني، ويمكنك مسح التحليلات المحفوظة متى شئت.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'خدمات الأطراف الثالثة',
      paragraphs: [
        'تعتمد الخدمة على مزوّدين مستقلين للاستضافة والفيديو والتحليل بالذكاء الاصطناعي. وقد تتغير شروطهم وتوافرهم ومواقع بياناتهم.',
        'تحتاج المحاضرات المباشرة إلى خدمة فيديو واتصال؛ والغرف العامة متاحة لحامل الرابط. وقد يتأخر التحليل عند انشغال المزوّدين.',
        'روابط مواقع الأطراف الثالثة لا تعني التأييد، ويخضع استخدامك لتلك الخدمة لشروطها.',
      ],
    },
    {
      id: 'intellectual-property',
      title: 'الملكية الفكرية',
      paragraphs: [
        'Tactical Genius واسمه وشعاره وواجهته وتصميمه وعلاماته التجارية مملوكة لنا أو لمرخّصينا. ولا يجوز نسخ الخدمة أو إعادة بيعها أو هندستها عكسياً إلا وفق ما يسمح به القانون.',
        'تحتفظ بملكية الخطط والتشكيلات وبيانات الفرق والرسومات والتقارير والفيديوهات التي تنشئها ("محتوى المستخدم")، وتمنحنا ترخيصاً لاستضافته ومعالجته وعرضه.',
        'وأنت مسؤول عن الحقوق والموافقات اللازمة لإرسال محتوى المستخدم، بما في ذلك بيانات اللاعبين وصورهم.',
      ],
    },
    {
      id: 'availability-and-warranty',
      title: 'توافر الخدمة والضمان',
      paragraphs: [
        'تُقدَّم الخدمة "كما هي" و"حسب التوافر"، دون ضمانات صريحة أو ضمنية، بما في ذلك القابلية للتسويق أو الملاءمة لغرض معين أو التوافر دون انقطاع.',
        'يجوز لنا تغيير المزايا أو الصيغ أو الحدود أو المزوّدين أو إيقافها في أي وقت. احتفظ بنسخ احتياطية من عملك؛ ولا نضمن استمرار توافق أي ميزة أو صيغة تصدير.',
        'بعض النطاقات القضائية لا تسمح باستثناءات معينة، لذا قد لا تنطبق بعض أجزاء هذا القسم عليك.',
      ],
    },
    {
      id: 'liability-and-indemnification',
      title: 'المسؤولية والتعويض',
      paragraphs: [
        'إلى أقصى حد يسمح به القانون، لا يتحمل Tactical Genius ولا القائمون عليه المسؤولية عن الأضرار غير المباشرة أو العرضية أو التبعية، أو خسارة الأرباح أو البيانات.',
        'ولا تتجاوز مسؤوليتنا الإجمالية عن أي مطالبة أكبر المبلغين: ما دفعته لنا خلال الاثني عشر شهراً السابقة، أو مائة دولار أمريكي.',
        'وتوافق على تعويض Tactical Genius والقائمين عليه وإبراء ذمّتهم من المطالبات والأضرار والتكاليف القانونية المعقولة الناشئة عن إساءتك استخدام الخدمة أو مخالفتك الشروط.',
      ],
    },
    {
      id: 'changes-and-contact',
      title: 'التغييرات والتواصل',
      contact: true,
      paragraphs: [
        'قد نحدّث هذه الشروط لتعكس تغييرات الخدمة أو القانون. وستُنشر النسخة المعدّلة هنا بتاريخ "آخر تحديث" جديد، وسنبلّغ بالتغييرات الجوهرية عبر الخدمة، ويُعدّ استمرار استخدامك موافقةً عليها.',
        'إذا كان أي حكم باطلاً أو غير قابل للتنفيذ، ظلت الأحكام المتبقية سارية. ويمكن إرسال الأسئلة عن هذه الشروط عبر قنوات التواصل أدناه.',
      ],
    },
    {
      id: 'refund-policy',
      title: 'سياسة الاسترجاع والإلغاء',
      refundLink: true,
      paragraphs: ['تخضع الباقات المدفوعة والإلغاء لسياسة الاسترجاع والإلغاء المستقلة، ويمكنك قراءة تفاصيل الاسترداد عبر الرابط أدناه.'],
    },
  ],
}

const refundEnglish: LegalDocument = {
  id: 'refund',
  title: 'Refund & Cancellation Policy',
  summary: 'How paid plans, cancellations and refunds will work when paid checkout opens.',
  lastUpdated: LEGAL_LAST_UPDATED,
  lastUpdatedLabel: 'December 2026',
  sections: [
    {
      id: 'current-status',
      title: 'Current Status (Early Access)',
      paragraphs: [
        'No payments are currently collected on the platform. Joining Early Access is free and creates no billing obligation.',
      ],
    },
    {
      id: 'upcoming-paid-digital-plans',
      title: 'Upcoming Paid Digital Plans',
      paragraphs: [
        `Once paid checkout opens, the available plans will be the one-time Pay-As-You-Go Pack (${PRICING.pack.priceLabel} — ${PRICING.pack.analyses} deep analyses) and the monthly Pro subscription (${PRICING.pro.priceLabel}/month — ${PRICING.pro.analyses} deep analyses per month). The prices and limits shown on the pricing screen at checkout will apply.`,
      ],
    },
    {
      id: 'failed-analyses-protection',
      title: 'Failed Analyses Protection',
      paragraphs: [
        'Failed, timed-out or interrupted deep analyses never deduct from your allowance or reduce the deep analyses available to you.',
      ],
    },
    {
      id: 'cancellation',
      title: 'Cancellation (Pro Monthly)',
      paragraphs: [
        'You may cancel Pro at any time before renewal. Cancellation stops future renewals immediately and keeps your access active until the end of the current paid period.',
      ],
    },
    {
      id: 'refund-eligibility',
      title: 'Refund Eligibility',
      paragraphs: [
        'You may request a full refund within 14 days of purchase if the plan or pack has not been meaningfully used (no or minimal deep analyses consumed), or for duplicate charges or unresolved technical faults that prevent access.',
        'Once digital analysis credits have been substantially consumed, purchases are generally non-refundable. This does not limit any mandatory consumer rights under applicable law.',
      ],
    },
    {
      id: 'request-a-refund',
      title: 'How to Request a Refund & Timing',
      refundContact: true,
      paragraphs: [
        'To request a refund, contact support with your account email and purchase details. Approved refunds are returned to the original payment method, typically within 5–10 business days depending on your card issuer or bank.',
      ],
    },
  ],
}

const refundArabic: LegalDocument = {
  id: 'refund',
  title: 'سياسة الاسترجاع والإلغاء',
  summary: 'كيف ستعمل الباقات المدفوعة والإلغاء والاسترداد عند فتح الدفع.',
  lastUpdated: LEGAL_LAST_UPDATED,
  lastUpdatedLabel: 'ديسمبر 2026',
  sections: [
    {
      id: 'current-status',
      title: 'الوضع الحالي (الدخول المبكر)',
      paragraphs: [
        'لا يتم تحصيل أي مدفوعات على المنصة حالياً. الانضمام إلى الدخول المبكر مجاني ولا يترتب عليه أي التزام بالدفع.',
      ],
    },
    {
      id: 'upcoming-paid-digital-plans',
      title: 'الباقات الرقمية المدفوعة القادمة',
      paragraphs: [
        `عند فتح الدفع، ستكون الباقات المتاحة هي باقة الرصيد لمرة واحدة (${PRICING.pack.priceLabel} — ${PRICING.pack.analyses} تحليل عميق) واشتراك Pro الشهري (${PRICING.pro.priceLabel}/شهر — ${PRICING.pro.analyses} تحليل عميق شهرياً). تسري الأسعار والحدود المعروضة على شاشة الأسعار عند الدفع.`,
      ],
    },
    {
      id: 'failed-analyses-protection',
      title: 'حماية التحليلات الفاشلة',
      paragraphs: [
        'التحليلات العميقة التي تفشل أو تنتهي مهلتها أو تُقاطع لا تُخصم أبداً من رصيدك أو تقلل التحليلات المتاحة لك.',
      ],
    },
    {
      id: 'cancellation',
      title: 'الإلغاء (اشتراك Pro الشهري)',
      paragraphs: [
        'يمكنك إلغاء Pro في أي وقت قبل التجديد. يوقف الإلغاء التجديدات المستقبلية فوراً ويُبقي وصولك نشطاً حتى نهاية الفترة المدفوعة الحالية.',
      ],
    },
    {
      id: 'refund-eligibility',
      title: 'أهلية الاسترداد',
      paragraphs: [
        'يمكنك طلب استرداد كامل خلال 14 يوماً من الشراء إذا لم تُستخدم الباقة أو الرصيد استخداماً جوهرياً (لم يُستهلك أي تحليل أو استُهلك الحد الأدنى)، أو في حال الخصم المكرر أو الأعطال التقنية غير المحلولة التي تمنع الوصول.',
        'بعد استهلاك أرصدة التحليلات الرقمية بشكل جوهري، تصبح المشتريات غير قابلة للاسترداد عموماً. لا يحد ذلك من أي حقوق استهلاكية إلزامية بموجب القانون المعمول به.',
      ],
    },
    {
      id: 'request-a-refund',
      title: 'كيفية طلب الاسترداد والتوقيت',
      refundContact: true,
      paragraphs: [
        'لمعرفة كيفية طلب الاسترداد: تواصل مع الدعم مع بريد حسابك وتفاصيل الشراء. تُعاد المبالغ المستردة المعتمدة إلى وسيلة الدفع الأصلية، عادةً خلال 5–10 أيام عمل حسب جهة إصدار البطاقة أو البنك.',
      ],
    },
  ],
}

export const LEGAL_DOCUMENTS: Record<LegalLanguage, Record<LegalDocumentId, LegalDocument>> = {
  en: { privacy: privacyEnglish, terms: termsEnglish, refund: refundEnglish },
  ar: { privacy: privacyArabic, terms: termsArabic, refund: refundArabic },
}
