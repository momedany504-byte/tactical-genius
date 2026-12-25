/**
 * Tactical Genius legal copy, kept as structured bilingual data so the Privacy
 * Policy and Terms of Service share one layout, one Last Updated date and one
 * set of section anchors in English and Arabic.
 *
 * The contact section intentionally stays free of hard-coded addresses: its
 * live links come from `src/config/socialLinks.ts` (see ContactChannels in
 * LegalPage). Section ids are stable URL fragments and never translated.
 */

export type LegalDocumentId = 'privacy' | 'terms'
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
}

export interface LegalDocument {
  id: LegalDocumentId
  title: string
  summary: string
  /** ISO date shown in the "Last Updated" badge and the schema.org timestamp. */
  lastUpdated: string
  sections: readonly LegalSection[]
}

export const LEGAL_LAST_UPDATED = '2026-12-25'

const privacyEnglish: LegalDocument = {
  id: 'privacy',
  title: 'Privacy Policy',
  summary:
    'How Tactical Genius collects, uses, stores and protects your data — and what stays on your own device.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'introduction',
      title: 'Introduction & Scope',
      paragraphs: [
        'Tactical Genius ("Tactical Genius", "we", "us" or "our") provides a browser-based football coaching workspace with a 3D tactical studio, keyframe simulation and video export, Live Lectures and an AI Tactical Analyst (together, the "Service").',
        'This Privacy Policy explains what we collect, why we collect it and the choices available to you. It applies to the Tactical Genius website, the installable Progressive Web App and the related API endpoints. It does not cover third-party websites, Jitsi rooms or AI providers that we do not control.',
        'By using the Service you acknowledge the practices described in this Policy. Where local law requires a different legal basis, we rely on your consent, the performance of our agreement with you or our legitimate interests as described below.',
      ],
    },
    {
      id: 'information-we-collect',
      title: 'Information We Collect',
      paragraphs: [
        'We limit collection to what the coaching workspace needs. Depending on how you use the Service, this includes:',
      ],
      bullets: [
        'Account email and profile — when you create an account, Supabase Auth provides your email address and account identifier. Display names, team names, workspace names and membership details you add are stored with your workspace.',
        'Tactical workspaces, formations and drawings — the sessions, squads, player profiles, formations, lineups, tactics, instructions, tactical drawings, training equipment, saved simulation scenarios and performance-analysis runs that you create. These may contain names, shirt numbers, positions and optional photos or attributes of players you enter.',
        'Live Lecture metadata — the host account, room identifier, timestamps, status and quota counters for rooms you host. Live audio, video and screen sharing are handled by Jitsi infrastructure; Tactical Genius does not record them on its servers.',
        'Usage counters — server-side counters for the rolling 24-hour AI analysis quota (currently 3 analyses), the Live Lecture host quota (currently 2 new lectures) and the single-active-room rule. They are associated with your account so the limits can be enforced.',
        'Anonymous analytics events — when Google Analytics 4 is configured for a deployment, we collect aggregated events such as page views, clicks on "Open Studio" or "Install App", share and social-link clicks, simulation runs, AI analysis requests, Live Lecture starts, video exports and language changes. Emails, names, passwords, tactic contents and room tokens are never sent to analytics.',
      ],
      closing: [
        'We do not intentionally collect precise location data, payment card details, government identifiers or special-category data. Please do not enter sensitive personal data about yourself or other people in free-text fields.',
      ],
    },
    {
      id: 'local-storage-and-caching',
      title: 'Local Storage, IndexedDB & PWA Caching',
      paragraphs: [
        'Tactical Genius is local-first. Your active sessions, squads, formations, simulation runs, analysis history and preferences are kept in your browser\'s IndexedDB and localStorage. If you use the Service without an account, that local copy is the only copy.',
        'When you sign in and enable cloud sync, your workspace data is uploaded to your Supabase project so it can be restored across devices and shared with team workspaces. Edits made offline stay local and are queued for sync when you reconnect.',
        'The installable PWA keeps an app shell and static assets (JavaScript, CSS, fonts and icons) in the browser Cache Storage so it opens quickly. It never caches `/api/*`, Supabase authentication, Realtime or REST requests, or Google Analytics requests — those always go to the network. HTML page documents are network-first and kept only as an offline fallback.',
        'You can clear local data at any time through your browser\'s site-data controls. On a shared device, local copies of your work may remain until you do.',
      ],
    },
    {
      id: 'how-we-use-information',
      title: 'How We Use Information',
      paragraphs: [
        'We use information to provide and synchronise your workspaces across devices and team members; to deliver, queue and validate the AI analysis you request; to enforce rolling usage limits, prevent abuse and protect the Service; and to understand aggregate product usage so we can improve reliability, accessibility and features.',
        'We do not sell your personal information. We do not use the content of your tactical workspaces for advertising, and we do not use it to train third-party AI models. An analysis payload is sent only to the configured provider when you request that analysis.',
        'Where we rely on legitimate interests, we balance them against your rights and process only the minimum data needed. You can object to optional analytics through browser tracking controls or by contacting us.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'Third-Party Services & Data Processors',
      paragraphs: [
        'We rely on carefully chosen processors. Each receives only the data necessary for its function and handles it under its own terms and privacy commitments:',
      ],
      bullets: [
        'Supabase — authentication, the Postgres database, row-level-security protected REST APIs and Realtime channels for synced workspaces and Live Lecture metadata.',
        'Vercel — static hosting, edge delivery and serverless API functions, including the AI analysis queue, provider fallback and Live Lecture token endpoints.',
        'Jitsi — video, audio and screen-sharing infrastructure for Live Lectures, including iframe and WebRTC connections. Depending on the deployment this may be the public meet.jit.si service, JaaS or a self-hosted provider.',
        'AI analysis providers — when you request an analysis, the server sends the relevant tactical workspace and locally computed geometric facts to the configured provider (for example Gemini, Groq, Cerebras, Mistral, OpenRouter or Cloudflare Workers AI) to generate the coaching response. Provider keys remain server-side.',
        'Google Analytics 4 — optional and controlled by the deployment owner through `VITE_GA_MEASUREMENT_ID`; used only for the aggregate usage analytics described above.',
      ],
    },
    {
      id: 'live-lectures-and-media',
      title: 'Live Lectures & Media Privacy',
      paragraphs: [
        'Live Lectures use Jitsi for real-time communication. Tactical Genius does not record lecture audio, video, screen shares or chat on its servers, and it does not provide a server-side recording feature.',
        'Room links contain access identifiers. Anyone with an invite link may be able to join a public or unauthenticated room, so share links only with intended participants and use the lock, removal and end-lecture controls when appropriate.',
        'Participants are responsible for their own conduct and for any local recording or screenshot they take. Do not record or share another person\'s image, voice or personal data without the consent required by applicable law. A Jitsi provider or a participant\'s device may keep local copies outside our control.',
      ],
    },
    {
      id: 'data-retention-and-security',
      title: 'Data Retention & Security',
      paragraphs: [
        'Local browser data remains until you clear it. Cloud workspaces and account records remain while your account is active and are deleted or anonymised after a valid deletion request (see section 8). Saved analyses, simulation records and Live Lecture metadata stay until you delete them or your account is removed. Limited security or abuse logs may be kept longer where the law requires it.',
        'We protect cloud data with Supabase Row Level Security so workspaces are isolated by account and team membership; server-side authorisation checks protect privileged API routes; server-enforced rolling quotas limit AI analysis and Live Lecture usage; hashed invitation tokens and short-lived Jitsi tokens reduce exposure; and traffic between your browser and our services uses HTTPS / WSS encryption.',
        'No method of transmission or storage is completely secure. Use a strong, unique password, protect your email account, sign out on shared devices and remove team members promptly when access changes.',
      ],
    },
    {
      id: 'your-rights',
      title: 'Your Rights',
      paragraphs: [
        'Subject to applicable law, you may request access to the personal data we hold about you, ask us to correct or delete it, export a copy, object to or restrict certain processing, and withdraw consent for optional analytics. Much of your data can be viewed and updated directly in the workspace.',
        'You can export or copy your tactical work locally and clear your browser or IndexedDB data at any time. Local data is kept separately per account on the same device.',
        'To request account or data deletion — including cloud workspaces, profile data and analysis history — contact us using section 10. We may need to verify your identity and will respond within the timeframe required by law. Deleting an account does not automatically erase copies held by other team members or short-lived backups.',
      ],
    },
    {
      id: 'children-and-policy-updates',
      title: "Children's Privacy & Updates to This Policy",
      paragraphs: [
        'Tactical Genius is intended for coaches, analysts, clubs and other professional or adult users. It is not directed to children under 16 (or the minimum age required in your jurisdiction), and we do not knowingly collect personal information from children. If you believe a child has provided personal data, contact us so we can delete it.',
        'We may update this Policy as the Service, its providers or the law change. We will post the revised version on this page with a new "Last updated" date; material changes will also be communicated through the Service where reasonably possible. Continued use after an update means you accept the revised Policy.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact Information',
      contact: true,
      paragraphs: [
        'If you have a question, request or complaint about this Policy or your data, contact Tactical Genius through the channels configured below. We aim to acknowledge privacy requests promptly and to resolve concerns in good faith.',
      ],
    },
  ],
}

const privacyArabic: LegalDocument = {
  id: 'privacy',
  title: 'سياسة الخصوصية',
  summary: 'كيف يجمع Tactical Genius بياناتك ويستخدمها ويخزّنها ويحميها — وما يبقى على جهازك أنت.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'introduction',
      title: 'المقدمة ونطاق السياسة',
      paragraphs: [
        'تقدّم Tactical Genius ("Tactical Genius" أو "نحن") مساحة عمل تدريبية لكرة القدم تعمل عبر المتصفح، وتشمل استوديو تكتيكياً ثلاثي الأبعاد، ومحاكاة بإطارات مفتاحية وتصدير الفيديو، ومحاضرات مباشرة، ومحللاً تكتيكياً بالذكاء الاصطناعي (ويُشار إليها مجتمعةً بـ "الخدمة").',
        'توضح سياسة الخصوصية هذه البيانات التي نجمعها، وسبب جمعها، والخيارات المتاحة لك. وهي تسري على موقع Tactical Genius وتطبيق الويب التقدمي القابل للتثبيت ونقاط API المرتبطة به. ولا تشمل مواقع الطرف الثالث أو غرف Jitsi أو مزوّدي الذكاء الاصطناعي الذين لا نتحكم فيهم.',
        'باستخدامك الخدمة فإنك تقرّ بالممارسات الموضحة في هذه السياسة. وحيث يتطلب القانون المحلي أساساً قانونياً مختلفاً، فإننا نعتمد على موافقتك، أو تنفيذ اتفاقنا معك، أو مصالحنا المشروعة على النحو الموضح أدناه.',
      ],
    },
    {
      id: 'information-we-collect',
      title: 'البيانات التي نجمعها',
      paragraphs: ['نقتصر في الجمع على ما تحتاجه مساحة العمل التدريبية. وبحسب طريقة استخدامك للخدمة، يشمل ذلك:'],
      bullets: [
        'بريد الحساب وملفه الشخصي — عند إنشاء حساب، يوفّر Supabase Auth بريدك الإلكتروني ومعرّف حسابك. وتُخزَّن أسماء العرض وأسماء الفرق ومساحات العمل وتفاصيل العضوية التي تضيفها مع مساحة عملك.',
        'مساحات العمل التكتيكية والتشكيلات والرسومات — الحصص والفرق وملفات اللاعبين والتشكيلات وخطوط البدء والتعليمات التكتيكية والرسومات ومعدات التدريب وسيناريوهات المحاكاة المحفوظة وتقارير تحليل الأداء التي تنشئها. وقد تتضمن أسماء اللاعبين وأرقام قمصانهم ومراكزهم وصورهم أو سماتهم الاختيارية التي تدخلها.',
        'بيانات المحاضرات المباشرة — حساب المضيف، ومعرّف الغرفة، والأوقات، والحالة، وعدّادات الحصة. يتولى Jitsi تشغيل الصوت والفيديو ومشاركة الشاشة المباشرة، ولا يسجّل Tactical Genius هذه الوسائط على خوادمه.',
        'عدّادات الاستخدام — عدّادات على الخادم لحدّ تحليل الذكاء الاصطناعي خلال 24 ساعة متدحرجة (حالياً 3 تحليلات)، وحدّ استضافة المحاضرات المباشرة (حالياً محاضرتان جديدتان)، وقاعدة الغرفة النشطة الواحدة. وترتبط بحسابك لتطبيق الحدود.',
        'أحداث تحليل عامة (Google Analytics 4) — عند إعداد Google Analytics 4 للنشر، نجمع أحداثاً مجمّعة مثل مشاهدة الصفحات، والنقر على "Open Studio" أو "Install App"، ومشاركة التطبيق والنقر على روابط التواصل، وتشغيل المحاكاة، وطلبات التحليل، وبدء المحاضرات، وتصدير الفيديو، وتغيير اللغة. لا تُرسل رسائل البريد أو الأسماء أو كلمات المرور أو محتوى الخطط أو رموز الغرف إلى التحليلات.',
      ],
      closing: [
        'لا نجمع عن قصد بيانات الموقع الدقيقة أو بيانات بطاقات الدفع أو معرّفات الهوية الحكومية أو البيانات الحساسة. يُرجى عدم إدخال بيانات شخصية حساسة عنك أو عن الآخرين في الحقول النصية الحرة.',
      ],
    },
    {
      id: 'local-storage-and-caching',
      title: 'التخزين المحلي وIndexedDB وتخزين PWA المؤقت',
      paragraphs: [
        'Tactical Genius محلي أولاً. تُحفظ حصصك النشطة وفرقك وتشكيلاتك ومحاكاةك وسجل تحليلاتك وتفضيلاتك في IndexedDB وlocalStorage داخل متصفحك. وإذا استخدمت الخدمة دون حساب، فهذه النسخة المحلية هي النسخة الوحيدة.',
        'عند تسجيل الدخول وتفعيل المزامنة السحابية، تُرفع بيانات مساحة عملك إلى مشروع Supabase الخاص بك ليمكن استعادتها على أجهزتك ومشاركتها مع مساحات عمل الفريق. وتبقى التعديلات التي تُجرى دون اتصال محلية وتنتظر المزامنة عند عودة الاتصال.',
        'يحتفظ تطبيق PWA القابل للتثبيت بهيكل التطبيق والملفات الثابتة (JavaScript وCSS والخطوط والأيقونات) في Cache Storage بالمتصفح ليفتح بسرعة. ولا يخزّن أبداً طلبات `/api/*` أو مصادقة Supabase أو Realtime أو REST أو طلبات Google Analytics، إذ تذهب هذه دائماً إلى الشبكة. أما مستندات HTML فتُجلب أولاً من الشبكة ولا تُحفظ إلا كبديل عند انقطاع الاتصال.',
        'يمكنك مسح البيانات المحلية في أي وقت من إعدادات بيانات الموقع في متصفحك. على الأجهزة المشتركة، قد تبقى نسخ محلية من عملك حتى تقوم بذلك.',
      ],
    },
    {
      id: 'how-we-use-information',
      title: 'كيف نستخدم البيانات',
      paragraphs: [
        'نستخدم البيانات لتقديم مساحات عملك ومزامنتها بين الأجهزة وأعضاء الفريق؛ ولتنفيذ طلبات التحليل بالذكاء الاصطناعي ووضعها في قائمة الانتظار والتحقق منها؛ ولتطبيق حدود الاستخدام المتدحرجة ومنع إساءة الاستخدام وحماية الخدمة؛ ولفهم استخدام المنتج بشكل مجمّع لتحسين الموثوقية وإمكانية الوصول والمزايا.',
        'لا نبيع بياناتك الشخصية، ولا نستخدم محتوى مساحات عملك التكتيكية للإعلانات، ولا لتدريب نماذج ذكاء اصطناعي تابعة لأطراف ثالثة. ولا تُرسل بيانات التحليل إلى المزوّد المُعدّ إلا عندما تطلب أنت ذلك التحليل.',
        'حيث نعتمد على المصالح المشروعة، نوازن بينها وبين حقوقك ولا نعالج إلا أقل قدر من البيانات اللازم. ويمكنك الاعتراض على التحليلات الاختبارية عبر إعدادات التتبّع في متصفحك أو بالتواصل معنا.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'خدمات ومزوّدو الخدمة من الأطراف الثالثة',
      paragraphs: ['نعتمد على مزوّدي خدمة مختارين بعناية. يتلقى كل منهم البيانات اللازمة لوظيفته فقط، ويعالجها وفق شروطه والتزاماته المتعلقة بالخصوصية:'],
      bullets: [
        'Supabase — المصادقة وقاعدة بيانات Postgres وواجهات REST المحمية بـ Row Level Security وقنوات Realtime لمزامنة مساحات العمل وبيانات المحاضرات المباشرة.',
        'Vercel — الاستضافة الثابتة والتوزيع عبر الشبكة الحافية ووظائف API بلا خادم، بما في ذلك قائمة انتظار التحليل والتبديل بين المزوّدين ونقاط رموز المحاضرات المباشرة.',
        'Jitsi — بنية الفيديو والصوت ومشاركة الشاشة للمحاضرات المباشرة، بما فيها إطارات iframe واتصالات WebRTC. وقد تكون الخدمة العامة meet.jit.si أو JaaS أو مزوّداً مستضافاً ذاتياً بحسب النشر.',
        'مزوّدو تحليل الذكاء الاصطناعي — عند طلب التحليل، يرسل الخادم مساحة العمل التكتيكية ذات الصلة والقياسات الهندسية المحسوبة إلى المزوّد المُعدّ (مثل Gemini أو Groq أو Cerebras أو Mistral أو OpenRouter أو Cloudflare Workers AI) لتوليد استجابة التدريب. وتبقى مفاتيح المزوّدين على الخادم.',
        'Google Analytics 4 — اختياري ويتحكم فيه مالك النشر عبر `VITE_GA_MEASUREMENT_ID`، ويُستخدم فقط للتحليلات المجمّعة الموضحة أعلاه.',
      ],
    },
    {
      id: 'live-lectures-and-media',
      title: 'المحاضرات المباشرة وخصوصية الوسائط',
      paragraphs: [
        'تعتمد المحاضرات المباشرة على Jitsi للتواصل الفوري. ولا يسجّل Tactical Genius الصوت أو الفيديو أو مشاركة الشاشة أو الدردشة على خوادمه، ولا يوفّر ميزة تسجيل من جهة الخادم.',
        'تحتوي روابط الغرف على معرّفات وصول. وقد يتمكن أي شخص لديه رابط الدعوة من الانضمام إلى غرفة عامة أو غير مصادَق عليها؛ لذلك شارك الروابط مع المشاركين المستهدفين فقط، واستخدم أدوات القفل والإزالة وإنهاء المحاضرة عند الحاجة.',
        'يتحمل المشاركون مسؤولية سلوكهم وأي تسجيل أو لقطة شاشة محلية يلتقطونها. لا تسجّل صورة شخص آخر أو صوته أو بياناته الشخصية أو تشاركها دون الموافقة التي يفرضها القانون. وقد يحتفظ مزوّد Jitsi أو جهاز أحد المشاركين بنسخ محلية خارج سيطرتنا.',
      ],
    },
    {
      id: 'data-retention-and-security',
      title: 'الاحتفاظ بالبيانات وأمنها',
      paragraphs: [
        'تبقى البيانات المحلية في المتصفح حتى تمسحها. وتبقى مساحات العمل السحابية وسجلات الحساب ما دام حسابك نشطاً، ثم تُحذف أو تُجهَّل بعد طلب حذف صالح (انظر القسم 8). وتبقى التحليلات المحفوظة وسجلات المحاكاة وبيانات المحاضرات المباشرة حتى تحذفها أو يُحذف حسابك. وقد تُحفظ سجلات أمنية أو متعلقة بإساءة الاستخدام لمدة أطول إذا اقتضى القانون ذلك.',
        'نحمي البيانات السحابية بـ Row Level Security في Supabase بحيث تُعزل مساحات العمل حسب الحساب وعضوية الفريق؛ وتحمي فحوص الصلاحيات على الخادم مسارات API الحساسة؛ وتحدّ الحصص المتدحرجة التي يفرضها الخادم استخدام تحليل الذكاء الاصطناعي والمحاضرات المباشرة؛ وتقلّل رموز الدعوات المُجزّأة ورموز Jitsi قصيرة الأجل من مخاطر التسريب؛ ويُشفَّر الاتصال بين متصفحك وخدماتنا عبر HTTPS / WSS.',
        'لا توجد وسيلة نقل أو تخزين آمنة تماماً. استخدم كلمة مرور قوية وفريدة، واحمِ بريدك الإلكتروني، وسجّل الخروج على الأجهزة المشتركة، وأزل أعضاء الفريق فور تغيّر صلاحياتهم.',
      ],
    },
    {
      id: 'your-rights',
      title: 'حقوقك',
      paragraphs: [
        'وفقاً للقانون المعمول به، يحق لك طلب الوصول إلى بياناتك الشخصية التي نحتفظ بها، أو تصحيحها أو حذفها، أو تصدير نسخة منها، أو الاعتراض على معالجة معينة أو تقييدها، أو سحب الموافقة على التحليلات الاختيارية. ويمكنك عرض كثير من بياناتك وتعديلها مباشرةً داخل مساحة العمل.',
        'يمكنك تصدير عملك التكتيكي أو نسخه محلياً، ومسح بيانات متصفحك أو IndexedDB في أي وقت. وتُحفظ البيانات المحلية منفصلة لكل حساب على الجهاز نفسه.',
        'لطلب حذف الحساب أو البيانات — بما في ذلك مساحات العمل السحابية وبيانات الملف الشخصي وسجل التحليلات — تواصل معنا عبر القسم 10. وقد نحتاج إلى التحقق من هويتك، وسنرد خلال المدة التي يفرضها القانون. ولا يؤدي حذف الحساب تلقائياً إلى محو النسخ التي يحتفظ بها أعضاء الفريق الآخرون أو النسخ الاحتياطية قصيرة الأجل.',
      ],
    },
    {
      id: 'children-and-policy-updates',
      title: 'خصوصية الأطفال وتحديثات هذه السياسة',
      paragraphs: [
        'صُمم Tactical Genius للمدربين والمحللين والأندية وغيرهم من المستخدمين المحترفين أو البالغين. وهو غير موجّه إلى الأطفال دون السادسة عشرة (أو السن الأدنى المطلوب في نطاقك القضائي)، ولا نجمع بيانات شخصية من الأطفال عن علم. إذا اعتقدت أن طفلاً قدّم بيانات شخصية، فتواصل معنا لنحذفها.',
        'قد نحدّث هذه السياسة بتغيّر الخدمة أو مزوّديها أو القانون. سننشر النسخة المعدّلة على هذه الصفحة بتاريخ "آخر تحديث" جديد، وسنبلّغ بالتغييرات الجوهرية عبر الخدمة حيثما أمكن. ويُعدّ استمرار استخدامك بعد التحديث موافقةً على السياسة المعدّلة.',
      ],
    },
    {
      id: 'contact',
      title: 'بيانات التواصل',
      contact: true,
      paragraphs: [
        'إذا كان لديك سؤال أو طلب أو شكوى بخصوص هذه السياسة أو بياناتك، فتواصل مع Tactical Genius عبر القنوات المُعدّة أدناه. نهدف إلى الإقرار بطلبات الخصوصية سريعاً وحل المخاوف بحسن نية.',
      ],
    },
  ],
}

const termsEnglish: LegalDocument = {
  id: 'terms',
  title: 'Terms of Service',
  summary:
    'The rules for using the Tactical Genius coaching workspace, its Live Lectures, AI analysis and exports.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'acceptance',
      title: 'Acceptance of Terms & Eligibility',
      paragraphs: [
        'These Terms of Service ("Terms") govern your access to and use of the Tactical Genius website, installable Progressive Web App, API endpoints and related services (the "Service"). By opening the Service, creating an account or using any feature you agree to these Terms and to the Privacy Policy. If you do not agree, do not use the Service.',
        'You must be at least 16 years old (or the age of digital consent in your jurisdiction) and have the legal capacity to enter into these Terms. If you use the Service for a club, school or other organisation, you confirm that you are authorised to do so; both you and the organisation are responsible for compliance.',
      ],
    },
    {
      id: 'service-description',
      title: 'Service Description',
      paragraphs: [
        'Tactical Genius is a browser-based football coaching workspace. It includes the 3D Tactical Studio for 11v11, 7v7 and 5v5 futsal pitches; keyframe simulation, replay and 30-second video export; Live Lectures delivered through third-party Jitsi infrastructure; and an AI Tactical Analyst that reviews the workspace you submit.',
        'The Service is a coaching aid. It does not officiate matches, replace your professional judgement, or provide medical, legal or financial advice. Features, limits and availability may change as described in these Terms.',
      ],
    },
    {
      id: 'accounts-and-security',
      title: 'Accounts, Security & Responsibility',
      paragraphs: [
        'You are responsible for the accuracy of the information in your account and workspaces, for keeping your credentials confidential and for all activity under your account. Use a strong, unique password and tell us promptly if you suspect unauthorised access.',
        'If you invite team members or share workspace access, you are responsible for choosing appropriate roles (for example a read-only analyst or an editing coach) and for removing access when it is no longer needed. Do not share private Live Lecture links with untrusted parties.',
        'We may suspend or limit accounts that we reasonably believe present a security risk, breach these Terms or applicable law, or are used for abuse. We will try to give notice where practical.',
      ],
    },
    {
      id: 'fair-use-and-limits',
      title: 'Fair Use & Daily Usage Limits',
      paragraphs: [
        'To keep the Service fair and affordable, server-enforced rolling limits apply. AI tactical analyses are limited to 3 requests per 24 hours per account; cached results and in-flight jobs follow the rules shown in the product. Live Lecture hosts may start 2 new lectures per 24 hours and may have only one active Live Lecture room at a time. Accounts designated as administrators for a deployment may receive priority access as configured.',
        'Limits may be adjusted, added or removed without prior notice where necessary for capacity, security, abuse prevention or provider constraints. Current values are shown in the product where practical. Attempts to evade limits — for example by creating multiple accounts or automating requests — are a breach of these Terms.',
        'You are responsible for what you submit to the AI analysis queue and for complying with the usage terms of any connected third-party service.',
      ],
    },
    {
      id: 'live-lecture-conduct',
      title: 'Live Lecture Conduct & Acceptable Use',
      paragraphs: ['Live Lectures are shared spaces. You agree not to use them or the Service to:'],
      bullets: [
        'send spam, unsolicited advertising or bulk messages;',
        'abuse, threaten, harass, bully or discriminate against any person;',
        'share illegal, defamatory, fraudulent, sexually explicit or otherwise harmful content;',
        'impersonate another person, or misrepresent your affiliation with a club, school or organisation;',
        'upload malware or attempt to disrupt the Service, a Jitsi room or another participant\'s device;',
        'infringe intellectual-property or privacy rights; or',
        'record or broadcast another person\'s image, voice or personal data without lawful consent.',
      ],
      closing: [
        'Hosts are responsible for the sessions they create, the participants they admit and the content they present. Participants must follow the host\'s reasonable instructions and any applicable club, school or competition rules.',
        'We may remove content, mute a participant, end a Live Lecture, or suspend or terminate accounts immediately for serious or repeated breaches, or where legally required. Where a room is ended or an account is terminated, access may be lost without refund of any prepaid amount except where applicable law requires otherwise.',
      ],
    },
    {
      id: 'ai-disclaimer',
      title: 'AI Tactical Analyst Disclaimer',
      paragraphs: [
        'The AI Tactical Analyst generates coaching ideas from the lineup, roles, formations, drawings, spatial facts and other inputs you provide. Outputs are analytical coaching aids only. They are probabilistic, may be incomplete or incorrect, and are not guarantees of match outcomes, player development, safety or success.',
        'AI outputs are not professional, medical, legal, financial or employment advice, and they are not a substitute for a qualified coach\'s judgement. Verify every recommendation against your own knowledge, player welfare and applicable rules. Do not submit personal or sensitive data about players or third parties unless you have a lawful basis and the necessary permissions.',
        'AI providers, models and availability may change. We may cache a validated result for an identical setup, and you can clear saved analyses at any time. Do not rely on the Service as the only record of a decision.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'Third-Party Services Disclaimer',
      paragraphs: [
        'The Service depends on third-party infrastructure including Supabase, Vercel, Jitsi, AI analysis providers and, if enabled, Google Analytics 4. These providers are independent: their terms, privacy practices, uptime, coverage and data locations may change, and they may experience outages, rate limits or security incidents outside our control.',
        'Live Lectures require a working Jitsi service and network path; public Jitsi rooms are open to anyone with the link and are intended for appropriate, non-sensitive use. AI analyses may be delayed or unavailable when no provider is configured or when all providers are busy. We do not guarantee that any third-party service will remain available, compatible or free of defects, and we are not liable for external outages to the fullest extent permitted by law.',
        'Links to third-party websites or resources are provided for convenience and do not imply endorsement. Your use of a third-party service is governed by that provider\'s terms.',
      ],
    },
    {
      id: 'intellectual-property',
      title: 'Intellectual Property',
      paragraphs: [
        'Tactical Genius, its name, logo, interface, source code, documentation, pitch geometry, visual design, copy and trademarks are owned by us or our licensors and are protected by applicable intellectual-property laws. You may not copy, resell, reverse engineer or create derivative works from the Service except as expressly permitted by law or with written permission.',
        'You retain ownership of the tactics, formations, squad data, drawings, session notes, comments, exported reports and videos that you create, and of other content you submit ("User Content"). You grant us a limited licence to host, store, transmit, process and display User Content solely to operate the Service, synchronise your workspaces and deliver the features you request — including sending the relevant payload to AI providers.',
        'You are responsible for having the rights and consents needed to submit User Content, including player names, photos and performance data. You choose how to share your own exports; Tactical Genius does not claim ownership of them. Feedback you send us may be used to improve the Service without obligation.',
      ],
    },
    {
      id: 'availability-and-warranty',
      title: 'Service Availability, Modifications & "As-Is" Disclaimer',
      paragraphs: [
        'The Service is provided on an "as is" and "as available" basis. To the maximum extent permitted by law, we make no warranties of any kind, whether express, implied or statutory, including merchantability, fitness for a particular purpose, non-infringement, accuracy or uninterrupted availability.',
        'We may add, change, suspend or discontinue features, formats, integrations, limits or providers at any time. We aim to communicate significant changes but do not guarantee advance notice that any feature, data export format or saved workspace will remain compatible indefinitely. Keep your own backups of important work.',
        'Some jurisdictions do not allow certain warranty exclusions, so parts of this section may not apply to you. Nothing in these Terms excludes warranties that cannot lawfully be excluded.',
      ],
    },
    {
      id: 'liability-and-indemnification',
      title: 'Limitation of Liability & Indemnification',
      paragraphs: [
        'To the fullest extent permitted by law, Tactical Genius, its operators, contributors and licensors will not be liable for indirect, incidental, special, consequential, exemplary or punitive damages, or for lost profits, revenues, data, goodwill or coaching opportunities, arising out of or relating to the Service or these Terms, even if advised of the possibility.',
        'To the fullest extent permitted by law, our total aggregate liability for any claim relating to the Service or these Terms will not exceed the greater of (a) the amount you paid us for the Service in the 12 months before the event giving rise to the claim, or (b) USD 100. Where applicable consumer law does not permit this limitation, our liability is limited to the minimum extent allowed.',
        'You agree to indemnify and hold harmless Tactical Genius and its operators from claims, damages, liabilities, losses and reasonable legal costs arising from your misuse of the Service, your User Content, your breach of these Terms or applicable law, or your infringement of another person\'s rights. We will notify you of a claim for which we seek indemnity and may participate in its defence.',
      ],
    },
    {
      id: 'changes-and-contact',
      title: 'Changes to Terms & Contact Information',
      contact: true,
      paragraphs: [
        'We may update these Terms to reflect changes to the Service, legal requirements or risk practices. The revised Terms will be posted on this page with a new "Last updated" date. Where changes are material, we will take reasonable steps to notify you through the Service. Continued use after the effective date means the revised Terms apply.',
        'If any provision is held invalid or unenforceable, the remaining provisions remain in full force. Our failure to enforce a right is not a waiver. These Terms do not limit rights that cannot be limited by applicable law. Questions about these Terms or the Service can be sent through the contact channels below.',
      ],
    },
  ],
}

const termsArabic: LegalDocument = {
  id: 'terms',
  title: 'الشروط والأحكام',
  summary: 'القواعد المنظّمة لاستخدام مساحة العمل التدريبية Tactical Genius ومحاضراتها المباشرة وتحليلاتها وتصديرها.',
  lastUpdated: LEGAL_LAST_UPDATED,
  sections: [
    {
      id: 'acceptance',
      title: 'قبول الشروط والأهلية',
      paragraphs: [
        'تنظّم شروط الخدمة هذه ("الشروط") وصولك إلى موقع Tactical Genius وتطبيق الويب التقدمي القابل للتثبيت ونقاط API والخدمات المرتبطة به (ويُشار إليها بـ "الخدمة") واستخدامك لها. وبفتحك الخدمة أو إنشائك حساباً أو استخدامك أي ميزة، فإنك توافق على هذه الشروط وعلى سياسة الخصوصية. وإن لم توافق، فلا تستخدم الخدمة.',
        'يجب أن يكون عمرك 16 عاماً على الأقل (أو سن الموافقة الرقمية في نطاقك القضائي)، وأن تمتلك الأهلية القانونية لإبرام هذه الشروط. وإذا استخدمت الخدمة لحساب نادٍ أو مدرسة أو مؤسسة أخرى، فإنك تقرّ بأنك مفوّض بذلك؛ وتتحمل أنت والمؤسسة مسؤولية الالتزام.',
      ],
    },
    {
      id: 'service-description',
      title: 'وصف الخدمة',
      paragraphs: [
        'Tactical Genius مساحة عمل تدريبية لكرة القدم تعمل عبر المتصفح. وتشمل الاستوديو التكتيكي ثلاثي الأبعاد لملاعب 11 لاعباً و7 لاعبين وخماسي الصالات، ومحاكاة الإطارات المفتاحية وإعادة التشغيل وتصدير فيديو مدته 30 ثانية، والمحاضرات المباشرة عبر بنية Jitsi التابعة لطرف ثالث، والمحلل التكتيكي بالذكاء الاصطناعي الذي يراجع مساحة العمل التي ترسلها.',
        'الخدمة أداة مساعدة للتدريب. وهي لا تدير المباريات ولا تحل محل حكمك المهني ولا تقدّم مشورة طبية أو قانونية أو مالية. وقد تتغير المزايا والحدود والتوافر على النحو الموضح في هذه الشروط.',
      ],
    },
    {
      id: 'accounts-and-security',
      title: 'الحسابات والأمن والمسؤولية',
      paragraphs: [
        'أنت مسؤول عن دقة المعلومات في حسابك ومساحات عملك، وعن الحفاظ على سرية بيانات الدخول، وعن كل نشاط يجري عبر حسابك. استخدم كلمة مرور قوية وفريدة، وأبلغنا فوراً إذا اشتبهت في وصول غير مصرّح به.',
        'إذا دعوت أعضاء فريق أو شاركت صلاحيات مساحة العمل، فأنت مسؤول عن اختيار الأدوار المناسبة (مثل محلل للقراءة فقط أو مدرب محرّر) وعن إزالة الصلاحيات عند انتهاء الحاجة إليها. لا تشارك روابط المحاضرات المباشرة الخاصة مع أشخاص غير موثوقين.',
        'قد نعلّق الحسابات أو نقيّدها إذا رأينا بشكل معقول أنها تمثل خطراً أمنياً أو تخالف هذه الشروط أو القانون المعمول به أو تُستخدم في إساءة الاستخدام. وسنحاول إشعارك حيثما أمكن.',
      ],
    },
    {
      id: 'fair-use-and-limits',
      title: 'الاستخدام العادل والحدود اليومية',
      paragraphs: [
        'للحفاظ على عدالة الخدمة وتكلفتها المعقولة، تُطبَّق حدود متدحرجة يفرضها الخادم. يقتصر التحليل التكتيكي بالذكاء الاصطناعي على 3 طلبات كل 24 ساعة لكل حساب؛ وتخضع النتائج المخزّنة مؤقتاً والطلبات قيد التنفيذ للقواعد المعروضة في المنتج. ويمكن لمضيفي المحاضرات المباشرة بدء محاضرتين جديدتين كل 24 ساعة، مع السماح بغرفة محاضرة مباشرة نشطة واحدة فقط في الوقت نفسه. وقد تحظى الحسابات المعيّنة كمسؤولين للنشر بأولوية وصول بحسب الإعداد.',
        'يجوز تعديل الحدود أو إضافتها أو إلغاؤها دون إشعار مسبق عند الحاجة إلى السعة أو الأمن أو منع إساءة الاستخدام أو قيود المزوّدين. وتُعرض القيم الحالية في المنتج حيثما أمكن. وتُعدّ محاولات التحايل على الحدود — مثل إنشاء حسابات متعددة أو أتمتة الطلبات — مخالفةً لهذه الشروط.',
        'أنت مسؤول عما ترسله إلى قائمة انتظار التحليل وعن الالتزام بشروط الاستخدام لأي خدمة طرف ثالث متصلة.',
      ],
    },
    {
      id: 'live-lecture-conduct',
      title: 'سلوك المحاضرات المباشرة والاستخدام المقبول',
      paragraphs: ['المحاضرات المباشرة مساحات مشتركة. وتوافق على عدم استخدامها أو استخدام الخدمة من أجل:'],
      bullets: [
        'إرسال رسائل مزعجة أو إعلانات غير مرغوبة أو رسائل جماعية؛',
        'إساءة أي شخص أو تهديده أو مضايقته أو التنمّر عليه أو التمييز ضده؛',
        'مشاركة محتوى غير قانوني أو تشهيري أو احتيالي أو جنسي صريح أو ضار بأي شكل؛',
        'انتحال شخصية أي شخص أو تضليل بشأن ارتباطك بنادٍ أو مدرسة أو مؤسسة؛',
        'رفع برمجيات خبيثة أو محاولة تعطيل الخدمة أو غرفة Jitsi أو جهاز مشارك آخر؛',
        'انتهاك حقوق الملكية الفكرية أو حقوق الخصوصية؛ أو',
        'تسجيل صورة شخص آخر أو صوته أو بياناته الشخصية أو بثّها دون الموافقة القانونية.',
      ],
      closing: [
        'المضيفون مسؤولون عن الجلسات التي ينشئونها والمشاركين الذين يقبلونهم والمحتوى الذي يعرضونه. وعلى المشاركين اتباع تعليمات المضيف المعقولة وأي قواعد نادٍ أو مدرسة أو مسابقة معمول بها.',
        'يجوز لنا إزالة المحتوى أو كتم مشارك أو إنهاء محاضرة مباشرة أو تعليق الحسابات أو إنهائها فوراً في حالات المخالفات الجسيمة أو المتكررة أو عند اقتضاء القانون ذلك. وعند إنهاء غرفة أو حساب، قد يُفقد الوصول دون رد أي مبلغ مدفوع مسبقاً، إلا إذا اقتضى القانون المعمول به خلاف ذلك.',
      ],
    },
    {
      id: 'ai-disclaimer',
      title: 'إخلاء مسؤولية المحلل التكتيكي بالذكاء الاصطناعي',
      paragraphs: [
        'يولّد المحلل التكتيكي بالذكاء الاصطناعي أفكاراً تدريبية من خطوط البدء والأدوار والتشكيلات والرسومات والقياسات المكانية وغيرها من المدخلات التي تقدّمها. ومخرجاته أدوات مساعدة تحليلية للتدريب فقط. وهي احتمالية وقد تكون ناقصة أو غير صحيحة، ولا تضمن نتائج مباراة أو تطوير لاعب أو السلامة أو النجاح.',
        'مخرجات الذكاء الاصطناعي ليست مشورة مهنية أو طبية أو قانونية أو مالية أو مهنية توظيفية، وليست بديلاً عن حكم مدرب مؤهل. تحقّق من كل توصية مقابل معرفتك ورفاهية اللاعبين والقواعد المعمول بها. لا ترسل بيانات شخصية أو حساسة عن اللاعبين أو الأطراف الثالثة إلا إذا كان لديك أساس قانوني والأذونات اللازمة.',
        'قد يتغير مزوّدو الذكاء الاصطناعي ونماذجه وتوفّره. وقد نخزّن نتيجة مُتحقَّقاً منها مؤقتاً لإعداد مماثل، ويمكنك مسح التحليلات المحفوظة في أي وقت. لا تعتمد على الخدمة كسجل وحيد لأي قرار.',
      ],
    },
    {
      id: 'third-party-services',
      title: 'إخلاء مسؤولية خدمات الأطراف الثالثة',
      paragraphs: [
        'تعتمد الخدمة على بنية طرف ثالث تشمل Supabase وVercel وJitsi ومزوّدي تحليل الذكاء الاصطناعي وGoogle Analytics 4 إن كان مفعّلاً. وهؤلاء المزوّدون مستقلون: قد تتغير شروطهم وممارساتهم المتعلقة بالخصوصية وتوافرهم وتغطيتهم ومواقع بياناتهم، وقد يتعرضون لانقطاعات أو حدود طلبات أو حوادث أمنية خارج سيطرتنا.',
        'تتطلب المحاضرات المباشرة خدمة Jitsi عاملة ومسار شبكة سليماً؛ وغرف Jitsi العامة متاحة لأي شخص يحمل الرابط ومخصصة للاستخدام المناسب غير الحساس. وقد يتأخر التحليل أو يتعذر عند عدم إعداد مزوّد أو انشغال جميع المزوّدين. لا نضمن أن تبقى أي خدمة طرف ثالث متاحة أو متوافقة أو خالية من العيوب، ولا نتحمل المسؤولية عن الانقطاعات الخارجية إلى أقصى حد يسمح به القانون.',
        'تُقدَّم روابط المواقع أو الموارد التابعة لأطراف ثالثة للتيسير ولا تعني التأييد. ويخضع استخدامك لخدمة الطرف الثالث لشروط ذلك المزوّد.',
      ],
    },
    {
      id: 'intellectual-property',
      title: 'الملكية الفكرية',
      paragraphs: [
        'Tactical Genius واسمه وشعاره وواجهته وشفرته المصدرية ووثائقه وهندسة ملعبه وتصميمه البصري ونصوصه وعلاماته التجارية مملوكة لنا أو لمرخّصينا ومحمية بقوانين الملكية الفكرية المعمول بها. لا يجوز نسخ الخدمة أو إعادة بيعها أو هندستها عكسياً أو إنشاء أعمال مشتقة منها إلا وفق ما يسمح به القانون صراحةً أو بإذن كتابي.',
        'تحتفظ بملكية الخطط والتشكيلات وبيانات الفرق والرسومات وملاحظات الحصص والتعليقات والتقارير والفيديوهات التي تصدّرها وأي محتوى آخر تقدّمه ("محتوى المستخدم"). وتمنحنا ترخيصاً محدوداً لاستضافة محتوى المستخدم وتخزينه ونقله ومعالجته وعرضه لتشغيل الخدمة ومزامنة مساحات عملك وتقديم المزايا التي تطلبها فقط — بما في ذلك إرسال الحمولة ذات الصلة إلى مزوّدي الذكاء الاصطناعي.',
        'أنت مسؤول عن امتلاك الحقوق والموافقات اللازمة لإرسال محتوى المستخدم، بما في ذلك أسماء اللاعبين وصورهم وبيانات أدائهم. وأنت تختار كيفية مشاركة صادراتك؛ ولا يدّعي Tactical Genius ملكيتها. وقد نستخدم ملاحظاتك لتحسين الخدمة دون التزام.',
      ],
    },
    {
      id: 'availability-and-warranty',
      title: 'توافر الخدمة والتعديلات وإخلاء الضمان',
      paragraphs: [
        'تُقدَّم الخدمة على أساس "كما هي" و"حسب التوافر". وإلى أقصى حد يسمح به القانون، لا نقدّم أي ضمانات صريحة أو ضمنية أو قانونية، بما في ذلك القابلية للتسويق أو الملاءمة لغرض معين أو عدم الانتهاك أو الدقة أو التوافر دون انقطاع.',
        'يجوز لنا إضافة المزايا أو تغييرها أو تعليقها أو إيقافها، وكذلك الصيغ والتكاملات والحدود والمزوّدون، في أي وقت. نهدف إلى إبلاغك بالتغييرات المهمة، لكننا لا نضمن إشعاراً مسبقاً أو استمرار توافق أي ميزة أو صيغة تصدير أو مساحة عمل محفوظة إلى أجل غير مسمى. احتفظ بنسخ احتياطية من عملك المهم.',
        'بعض النطاقات القضائية لا تسمح باستثناءات ضمان معينة، لذا قد لا تنطبق بعض أجزاء هذا القسم عليك. ولا يستثني أي حكم في هذه الشروط ضمانات لا يجوز استثناؤها قانوناً.',
      ],
    },
    {
      id: 'liability-and-indemnification',
      title: 'تحديد المسؤولية والتعويض',
      paragraphs: [
        'إلى أقصى حد يسمح به القانون، لا يتحمل Tactical Genius ولا القائمون عليه ولا المساهمون فيه ولا مرخّصوه مسؤولية أي أضرار غير مباشرة أو عرضية أو خاصة أو تبعية أو تأديبية، أو عن خسارة الأرباح أو الإيرادات أو البيانات أو السمعة أو الفرص التدريبية، الناشئة عن الخدمة أو هذه الشروط أو المتعلقة بهما، حتى إذا أُنبِهوا إلى احتمالها.',
        'إلى أقصى حد يسمح به القانون، لا تتجاوز مسؤوليتنا الإجمالية عن أي مطالبة تتعلق بالخدمة أو بهذه الشروط أكبر المبلغين: (أ) ما دفعته لنا مقابل الخدمة خلال الـ 12 شهراً السابقة للحدث الذي نشأت عنه المطالبة، أو (ب) 100 دولار أمريكي. وحيث لا يسمح قانون حماية المستهلك المعمول به بهذا التحديد، تُحدَّد مسؤوليتنا عند الحد الأدنى الذي يسمح به القانون.',
        'توافق على تعويض Tactical Genius والقائمين عليه وإبراء ذمّتهم من أي مطالبات أو أضرار أو التزامات أو خسائر وتكاليف قانونية معقولة تنشأ عن إساءة استخدامك للخدمة أو محتواك أو مخالفتك هذه الشروط أو القانون المعمول به أو انتهاكك حقوق شخص آخر. وسنخطرك بأي مطالبة نطلب فيها التعويض وقد نشارك في الدفاع عنها.',
      ],
    },
    {
      id: 'changes-and-contact',
      title: 'التغييرات على الشروط وبيانات التواصل',
      contact: true,
      paragraphs: [
        'قد نحدّث هذه الشروط لتعكس تغييرات الخدمة أو المتطلبات القانونية أو ممارسات المخاطر. وستُنشر الشروط المعدّلة على هذه الصفحة بتاريخ "آخر تحديث" جديد. وفي حال التغييرات الجوهرية، سنتخذ خطوات معقولة لإشعارك عبر الخدمة. ويُعدّ استمرار الاستخدام بعد تاريخ السريان موافقةً على الشروط المعدّلة.',
        'إذا اعتُبر أي حكم باطلاً أو غير قابل للتنفيذ، ظلت الأحكام المتبقية ساريةً بكامل قوتها. وعدم إنفاذنا حقاً ما لا يُعدّ تنازلاً عنه. ولا تحدّ هذه الشروط الحقوق التي لا يجوز تقييدها بموجب القانون المعمول به. ويمكن إرسال أي أسئلة عن هذه الشروط أو الخدمة عبر قنوات التواصل أدناه.',
      ],
    },
  ],
}

export const LEGAL_DOCUMENTS: Record<LegalLanguage, Record<LegalDocumentId, LegalDocument>> = {
  en: { privacy: privacyEnglish, terms: termsEnglish },
  ar: { privacy: privacyArabic, terms: termsArabic },
}
