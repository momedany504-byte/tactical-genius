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

import { FREE_PLAN, PRICING } from '@/config/pricing'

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
        'Tactical Genius is a browser-based football coaching workspace with a 3D tactical studio, simulation, local-first JSON export/import, optional Cloud Sync, read-only Share Links and an AI Tactical Analyst (the "Service").',
        'This Policy explains what we collect, how we use it and your choices. It does not cover third-party services we do not control.',
      ],
    },
    {
      id: 'information-we-collect',
      title: 'Information We Collect',
      paragraphs: ['We collect only what the coaching workspace and paid plans need:'],
      bullets: [
        'Account details — email, display name and workspace membership.',
        'Tactical content — sessions, squads, player profiles, formations, tactics, drawings, simulations and analyses, with player details and photos.',
        `Purchase and billing data — the plan you choose (the one-time ${PRICING.pack.name} Pack or the monthly Pro subscription), purchase history, entitlement status, billing period and receipt or tax details.`,
        'Share data — the tactic snapshot you choose to share, a read-only link and basic link status. Anyone with the link can view the snapshot.',
        `Usage counters — the deep AI analysis allowance (${FREE_PLAN.lifetimeAnalyses} lifetime analyses on Free/Guest, ${PRICING.pack.analyses} one-time credits on the Pack and ${PRICING.pro.analyses} per month on Pro) and feature usage needed to enforce plan limits.`,
        'Optional analytics — aggregated events such as page views, clicks and exports. Emails, passwords, tactics and Share Link identifiers are never sent.',
      ],
      closing: [
        'We do not request precise location, government identifiers or sensitive data. Payment card details are entered with our payment processor and are not stored by us.',
      ],
    },
    {
      id: 'local-storage-and-caching',
      title: 'Data on Your Device',
      paragraphs: [
        'Tactical Genius is local-first. Sessions, squads, formations, simulations, analyses and preferences stay in your browser on this device; without Cloud Sync, that is your only copy. JSON export/import lets you keep a backup or move your work.',
        `Cloud Sync is available only on the Pro subscription (and owner/admin access), so Free, Guest and ${PRICING.pack.name} users stay local-first. With Cloud Sync, workspace data is stored in your account to restore it across devices. Cloud Sync also supports read-only Share Links: a link opens a shared snapshot and contains an access identifier, so anyone with the link can view it. Share only with intended recipients. Offline edits sync when you reconnect.`,
        'Optional app installation keeps only the app shell and static files for faster loading, never workspace data. Clear local data any time in your browser settings.',
      ],
    },
    {
      id: 'how-we-use-information',
      title: 'How We Use Information',
      paragraphs: [
        'We use information to run and sync workspaces where Cloud Sync is enabled, deliver requested AI analyses, process purchases and manage entitlements, enforce plan limits, prevent abuse and improve the Service.',
        'We never sell personal information, use tactical content for advertising or train third-party AI models. Data reaches an AI provider only when you request an analysis.',
        'You can object to optional analytics through browser controls or by contacting us.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'Third-Party Service Providers',
      paragraphs: ['We use trusted providers that process data on our behalf:'],
      bullets: [
        'Cloud infrastructure — authentication, storage, Cloud Sync for Pro workspaces and read-only Share Links.',
        'Payment and billing providers — process purchases, subscriptions, invoices and refunds. We receive purchase and entitlement data, not full payment card details.',
        'AI providers — relevant workspace data and match facts, sent only when you request an analysis.',
        'Analytics providers — aggregated usage events, only when analytics is enabled.',
      ],
    },
    {
      id: 'data-retention-and-security',
      title: 'Data Retention and Security',
      paragraphs: [
        'Local data stays until you clear it. With Cloud Sync (Pro), cloud workspaces are deleted or anonymised after a valid deletion request (see "Your Rights").',
        'Purchase and entitlement details are kept as long as needed for billing, tax, refunds and accounting duties.',
        'Cloud data is protected by workspace access controls, permission checks, enforced plan limits and read-only Share Links. Traffic is encrypted in transit.',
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
        'Tactical Genius مساحة عمل تدريبية لكرة القدم عبر المتصفح، تضم استوديو تكتيكياً ثلاثي الأبعاد ومحاكاة وتصديراً واستيراداً محلياً بصيغة JSON ومزامنة سحابية اختيارية وروابط مشاركة للقراءة فقط ومحللاً تكتيكياً بالذكاء الاصطناعي ("الخدمة").',
        'توضح هذه السياسة ما نجمعه وكيف نستخدمه وخياراتك، ولا تشمل خدمات الأطراف الثالثة التي لا نتحكم فيها.',
      ],
    },
    {
      id: 'information-we-collect',
      title: 'البيانات التي نجمعها',
      paragraphs: ['لا نجمع إلا ما تحتاجه مساحة العمل التدريبية والباقات المدفوعة:'],
      bullets: [
        'بيانات الحساب — البريد الإلكتروني واسم العرض والفريق.',
        'المحتوى التكتيكي — الحصص والفرق وملفات اللاعبين والتشكيلات والخطط والرسومات والمحاكاة والتحليلات، مع تفاصيل اللاعبين وصورهم.',
        'بيانات الشراء والفوترة — الباقة التي تختارها (باقة الدفع حسب الاستخدام لمرة واحدة أو اشتراك Pro الشهري)، وسجل الشراء وحالة الاستحقاق وفترة الفوترة وتفاصيل الإيصال أو الضريبة.',
        'بيانات المشاركة — اللقطة التكتيكية التي تختار مشاركتها، ورابط وصول للقراءة فقط وحالة الرابط الأساسية. يستطيع أي شخص يملك الرابط عرض اللقطة.',
        `عدّادات الاستخدام — رصيد التحليلات العميقة (${FREE_PLAN.lifetimeAnalyses} تحليلات على مدى الاستخدام في المجاني/الضيف، و${PRICING.pack.analyses} رصيداً لمرة واحدة في الباقة، و${PRICING.pro.analyses} شهرياً في Pro) واستخدام المزايا اللازم لتطبيق حدود الباقة.`,
        'تحليلات اختيارية — أحداث مجمّعة مثل مشاهدات الصفحات والنقرات والتصدير. لا تُرسل عناوين البريد أو كلمات المرور أو الخطط أو معرّفات روابط المشاركة.',
      ],
      closing: ['لا نطلب الموقع الدقيق أو معرّفات الهوية الحكومية أو البيانات الحساسة. وتُدخل بيانات بطاقة الدفع لدى مزوّد الدفع ولا نخزّنها.'],
    },
    {
      id: 'local-storage-and-caching',
      title: 'البيانات على جهازك',
      paragraphs: [
        'Tactical Genius محلي أولاً. تبقى الحصص والفرق والتشكيلات والمحاكاة والتحليلات والتفضيلات في متصفحك على هذا الجهاز؛ ودون المزامنة السحابية، فهي النسخة الوحيدة. ويتيح تصدير/استيراد JSON الاحتفاظ بنسخة احتياطية أو نقل عملك.',
        'المزامنة السحابية متاحة فقط في اشتراك Pro (ولأصحاب صلاحية المالك/المسؤول)، لذا يبقى مستخدمو المجاني والضيف وباقة الدفع حسب الاستخدام محليين أولاً. وعند تفعيل المزامنة السحابية، تُحفظ بيانات مساحة العمل في حسابك لاستعادتها على أجهزتك. وتدعم المزامنة السحابية أيضاً روابط المشاركة للقراءة فقط: يفتح الرابط لقطة مشتركة ويحتوي على معرّف وصول، لذا يستطيع أي شخص يملك الرابط عرضها. شاركها مع المستهدفين فقط. وتُزامَن تعديلاتك دون اتصال عند عودة الاتصال.',
        'تثبيت التطبيق اختيارياً يبقي هيكل التطبيق والملفات الثابتة فقط لتسريع التحميل، ولا يحتفظ ببيانات مساحة العمل. ويمكنك مسح البيانات المحلية في أي وقت من إعدادات المتصفح.',
      ],
    },
    {
      id: 'how-we-use-information',
      title: 'كيف نستخدم البيانات',
      paragraphs: [
        'نستخدم البيانات لتشغيل مساحات العمل ومزامنتها حيث تكون المزامنة السحابية مفعّلة، وتقديم التحليلات المطلوبة، ومعالجة المشتريات وإدارة الاستحقاقات، وتطبيق حدود الباقات، ومنع إساءة الاستخدام وتحسين الخدمة.',
        'لا نبيع البيانات الشخصية ولا نستخدم المحتوى التكتيكي للإعلانات أو لتدريب نماذج ذكاء اصطناعي لطرف ثالث. ولا تصل البيانات إلى المزوّد إلا عندما تطلب التحليل.',
        'يمكنك الاعتراض على التحليلات الاختيارية عبر إعدادات المتصفح أو بالتواصل معنا.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'مزوّدو الخدمات من الأطراف الثالثة',
      paragraphs: ['نستعين بمزوّدين موثوقين يعالجون البيانات نيابةً عنا:'],
      bullets: [
        'البنية السحابية — المصادقة والتخزين والمزامنة السحابية لمساحات عمل Pro وروابط المشاركة للقراءة فقط.',
        'مزوّدو الدفع والفوترة — معالجة المشتريات والاشتراكات والفواتير والاسترداد. نتلقى بيانات الشراء والاستحقاق، ولا نتلقى بيانات بطاقة الدفع الكاملة.',
        'مزوّدو الذكاء الاصطناعي — بيانات مساحة العمل والوقائع المحسوبة، وتُرسل فقط عند طلبك التحليل.',
        'مزوّدو التحليلات — أحداث استخدام مجمّعة، فقط عند تفعيل التحليلات الاختيارية.',
      ],
    },
    {
      id: 'data-retention-and-security',
      title: 'الاحتفاظ بالبيانات وأمنها',
      paragraphs: [
        'تبقى البيانات المحلية حتى تمسحها. ومع المزامنة السحابية (Pro)، تُحذف مساحات العمل السحابية أو تُجهَّل بعد طلب حذف صالح (انظر "حقوقك").',
        'نحتفظ بتفاصيل الشراء والاستحقاق للمدة اللازمة للفوترة والضرائب والاسترداد والمحاسبة.',
        'نحمي البيانات السحابية بضوابط وصول، وفحوص صلاحيات، وحدود باقات مفروضة، وروابط مشاركة للقراءة فقط. ويُشفَّر الاتصال أثناء النقل.',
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
  // Early Access → live billing: these Terms now describe the current
  // Free / Pack / Pro plans, including Pro-only Cloud Sync and Share Links.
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
        'Tactical Genius is a browser-based football coaching workspace with a 3D tactical studio for 11v11, 7v7 and 5v5 futsal, simulation, local-first storage with JSON export/import, optional Cloud Sync, read-only Share Links and an AI Tactical Analyst.',
        'It is a coaching aid: it does not officiate matches, replace professional judgement or give medical, legal or financial advice. Features may change.',
      ],
    },
    {
      id: 'accounts-and-security',
      title: 'Accounts and Security',
      paragraphs: [
        'You are responsible for your account information, credentials and all activity under it. Use a strong password and report suspected unauthorised access.',
        'If you invite team members, you choose their roles and remove access when it ends. Keep your sign-in credentials and private Share Links confidential; Share Links are read-only and anyone with the link can view the shared snapshot. We may suspend accounts that breach these Terms or pose a security risk.',
      ],
    },
    {
      id: 'fair-use-and-limits',
      title: 'Fair Use and Usage Limits',
      paragraphs: [
        `Plan allowances: Free/Guest includes ${FREE_PLAN.lifetimeAnalyses} lifetime deep AI analyses; the one-time ${PRICING.pack.name} Pack includes ${PRICING.pack.analyses} AI analysis credits; and Pro includes ${PRICING.pro.analyses} AI analyses per month. Cloud Sync and read-only Share Links are available only on Pro (and owner/admin access). Current prices and limits are shown on the pricing page.`,
        'Failed, timed-out or interrupted analyses never deduct from your allowance. Limits may change for capacity, security or provider constraints. Evading limits, such as by creating multiple accounts or automating requests, breaches these Terms.',
      ],
    },
    {
      id: 'acceptable-use',
      title: 'Acceptable Use',
      paragraphs: ['You are responsible for what you create and share. Do not use the Service to:'],
      bullets: [
        'send spam or bulk unsolicited messages;',
        'harass, threaten or discriminate;',
        'share unlawful, defamatory or harmful content;',
        'impersonate anyone or misstate your affiliation;',
        'upload malware or disrupt the Service;',
        'infringe intellectual-property or privacy rights; or',
        "capture or share another person's image, voice or personal data without lawful consent.",
      ],
      closing: [
        'You must have the rights and consents needed for the player data, photos and other content you add or share.',
        'We may remove content or suspend accounts for serious breaches.',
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
        'The Service relies on independent third-party providers for hosting, payment processing, AI analysis and analytics. Their terms, availability and data locations may change.',
        'AI analyses may be delayed when providers are busy. Paid checkout is available and is handled by a payment provider; we do not store full payment card details.',
        'Links to third-party sites do not imply endorsement; their services are governed by their own terms.',
      ],
    },
    {
      id: 'intellectual-property',
      title: 'Intellectual Property',
      paragraphs: [
        'Tactical Genius, its name, logo, interface, source code, design and trademarks belong to us or our licensors. You may not copy, resell or reverse engineer the Service except as allowed by law.',
        'You keep ownership of the tactics, formations, squad data, drawings, reports and other content you create ("User Content") and grant us a licence to host, process, display and share it where you choose.',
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
      paragraphs: ['Paid plans, billing, cancellations and refunds are covered by our standalone Refund & Cancellation Policy.'],
    },
  ],
}

const termsArabic: LegalDocument = {
  id: 'terms',
  title: 'الشروط والأحكام',
  summary: 'القواعد المنظّمة لاستخدام مساحة عمل Tactical Genius ومزاياها.',
  lastUpdated: LEGAL_LAST_UPDATED,
  // Early Access → live billing: these Terms now describe the current
  // Free / Pack / Pro plans, including Pro-only Cloud Sync and Share Links.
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
        'Tactical Genius مساحة عمل تدريبية لكرة القدم عبر المتصفح، تضم استوديو تكتيكياً ثلاثي الأبعاد لملاعب 11 ضد 11 و7 ضد 7 وخماسي الصالات، ومحاكاة، وتخزيناً محلياً أولاً مع تصدير/استيراد JSON، ومزامنة سحابية اختيارية، وروابط مشاركة للقراءة فقط، ومحللاً تكتيكياً بالذكاء الاصطناعي.',
        'الخدمة أداة مساعدة للتدريب، لا تدير المباريات ولا تغني عن الحكم المهني أو المشورة الطبية أو القانونية أو المالية.',
      ],
    },
    {
      id: 'accounts-and-security',
      title: 'الحسابات والأمن',
      paragraphs: [
        'أنت مسؤول عن بيانات حسابك وبيانات الدخول وكل نشاط يجري عبره. استخدم كلمة مرور قوية وفريدة وأبلغنا عن أي وصول غير مصرّح به.',
        'إذا دعوت أعضاء فريق، فأنت تختار أدوارهم وتزيل صلاحياتهم عند انتهاء الحاجة. حافظ على سرية بيانات الدخول وروابط المشاركة الخاصة؛ فروابط المشاركة للقراءة فقط ويستطيع أي شخص يملك الرابط عرض اللقطة المشتركة. وقد نعلّق الحسابات المخالفة لهذه الشروط أو المهددة للأمن.',
      ],
    },
    {
      id: 'fair-use-and-limits',
      title: 'الاستخدام العادل وحدود الاستخدام',
      paragraphs: [
        `حدود الباقات: يتضمن المجاني/الضيف ${FREE_PLAN.lifetimeAnalyses} تحليلات ذكاء اصطناعي عميقة على مدى الاستخدام؛ وتتضمن باقة الدفع حسب الاستخدام لمرة واحدة ${PRICING.pack.analyses} رصيد تحليل؛ ويتضمن Pro ${PRICING.pro.analyses} تحليلاً شهرياً. المزامنة السحابية وروابط المشاركة للقراءة فقط متاحة فقط في Pro (ولأصحاب صلاحية المالك/المسؤول). وتُعرض الأسعار والحدود الحالية في صفحة الأسعار.`,
        'لا تُخصم التحليلات التي تفشل أو تنتهي مهلتها أو تُقاطع من رصيدك. وقد تتغير الحدود حسب السعة أو الأمن أو قيود المزوّدين. ويُعدّ التحايل عليها، كإنشاء حسابات متعددة أو أتمتة الطلبات، مخالفةً لهذه الشروط.',
      ],
    },
    {
      id: 'acceptable-use',
      title: 'الاستخدام المقبول',
      paragraphs: ['أنت مسؤول عما تنشئه وتشاركه. يُحظر استخدام الخدمة في:'],
      bullets: [
        'إرسال رسائل مزعجة أو جماعية؛',
        'مضايقة الآخرين أو تهديدهم أو التمييز ضدهم؛',
        'نشر محتوى غير قانوني أو تشهيري أو ضار؛',
        'انتحال شخصية أحد أو تضليل الارتباط بمؤسسة؛',
        'رفع برمجيات خبيثة أو تعطيل الخدمة؛',
        'انتهاك حقوق الملكية الفكرية أو الخصوصية؛ أو',
        'التقاط صورة الغير أو صوته أو بياناته الشخصية أو مشاركتها دون موافقة قانونية.',
      ],
      closing: [
        'يجب أن تملك الحقوق والموافقات اللازمة لبيانات اللاعبين والصور والمحتوى الآخر الذي تضيفه أو تشاركه.',
        'ولنا إزالة المحتوى أو تعليق الحسابات عند المخالفات الجسيمة.',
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
        'تعتمد الخدمة على مزوّدين مستقلين للاستضافة ومعالجة المدفوعات والتحليل بالذكاء الاصطناعي والتحليلات. وقد تتغير شروطهم وتوافرهم ومواقع بياناتهم.',
        'قد يتأخر التحليل عند انشغال المزوّدين. الدفع للباقات المدفوعة متاح ويتولى مزوّد دفع طرف ثالث إتمام الدفع والفوترة، ولا نخزّن بيانات بطاقة الدفع الكاملة.',
        'روابط مواقع الأطراف الثالثة لا تعني التأييد، ويخضع استخدامك لتلك الخدمة لشروطها.',
      ],
    },
    {
      id: 'intellectual-property',
      title: 'الملكية الفكرية',
      paragraphs: [
        'Tactical Genius واسمه وشعاره وواجهته وتصميمه وعلاماته التجارية مملوكة لنا أو لمرخّصينا. ولا يجوز نسخ الخدمة أو إعادة بيعها أو هندستها عكسياً إلا وفق ما يسمح به القانون.',
        'تحتفظ بملكية الخطط والتشكيلات وبيانات الفرق والرسومات والتقارير والمحتوى الآخر الذي تنشئه ("محتوى المستخدم")، وتمنحنا ترخيصاً لاستضافته ومعالجته وعرضه ومشاركته حيث تختار ذلك.',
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
      paragraphs: ['تخضع الباقات المدفوعة والفوترة والإلغاء والاسترداد لسياسة الاسترجاع والإلغاء المستقلة، ويمكنك قراءة التفاصيل عبر الرابط أدناه.'],
    },
  ],
}

const refundEnglish: LegalDocument = {
  id: 'refund',
  title: 'Refund & Cancellation Policy',
  summary: 'How paid plans, billing, cancellations and refunds work.',
  lastUpdated: LEGAL_LAST_UPDATED,
  lastUpdatedLabel: 'December 2026',
  // Early Access → live billing: the former status and upcoming-plan sections
  // now describe paid checkout as available.
  sections: [
    {
      id: 'paid-plans',
      title: 'Paid Plans and Billing',
      paragraphs: [
        `Paid checkout is available. Purchases are billed at checkout. The Free/Guest workspace remains free and local-first, with ${FREE_PLAN.lifetimeAnalyses} lifetime deep AI analyses and JSON export/import.`,
        `The paid plans are the one-time ${PRICING.pack.name} Pack (${PRICING.pack.priceLabel} — ${PRICING.pack.analyses} AI analysis credits) and the monthly Pro subscription (${PRICING.pro.priceLabel}/month — ${PRICING.pro.analyses} AI analyses per month). The prices and limits shown on the pricing page at checkout apply.`,
      ],
    },
    {
      id: 'what-your-plan-includes',
      title: 'What Your Plan Includes',
      paragraphs: [
        `The one-time ${PRICING.pack.name} Pack unlocks Pro output tools but not Cloud Sync or Share Links. Pro adds Cloud Sync across devices, read-only Share Links and all Pro output and AI features. Cloud Sync is available only on the Pro subscription (and owner/admin access).`,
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
  summary: 'كيف تعمل الباقات المدفوعة والفوترة والإلغاء والاسترداد.',
  lastUpdated: LEGAL_LAST_UPDATED,
  lastUpdatedLabel: 'ديسمبر 2026',
  // Early Access → live billing: the old status/upcoming-plan sections now
  // describe paid checkout as available.
  sections: [
    {
      id: 'paid-plans',
      title: 'الباقات المدفوعة والفوترة',
      paragraphs: [
        `أصبح الدفع للباقات المدفوعة متاحاً الآن، وتُحصّل قيمة المشتريات عند الدفع. وتبقى مساحة العمل المجانية/للضيف مجانية ومحلية أولاً، مع ${FREE_PLAN.lifetimeAnalyses} تحليلات ذكاء اصطناعي عميقة على مدى الاستخدام وتصدير/استيراد JSON.`,
        `الباقات المدفوعة هي باقة الدفع حسب الاستخدام لمرة واحدة (${PRICING.pack.priceLabel} — ${PRICING.pack.analyses} رصيد تحليل بالذكاء الاصطناعي) واشتراك Pro الشهري (${PRICING.pro.priceLabel}/شهر — ${PRICING.pro.analyses} تحليل ذكاء اصطناعي شهرياً). تسري الأسعار والحدود المعروضة في صفحة الأسعار عند الدفع.`,
      ],
    },
    {
      id: 'what-your-plan-includes',
      title: 'ما تتضمنه باقتك',
      paragraphs: [
        `تفتح باقة الدفع حسب الاستخدام لمرة واحدة أدوات مخرجات Pro، لكنها لا تشمل المزامنة السحابية أو روابط المشاركة. ويضيف Pro المزامنة السحابية عبر الأجهزة وروابط المشاركة للقراءة فقط وجميع مخرجات Pro ومزايا الذكاء الاصطناعي. والمزامنة السحابية متاحة فقط في اشتراك Pro (ولأصحاب صلاحية المالك/المسؤول).`,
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
