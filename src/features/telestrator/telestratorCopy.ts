import type { TelestratorTool } from './telestratorTypes'

/**
 * Local, type-checked EN/AR copy for the Video Telestrator. Keeping this out of
 * the global localization catalog lets the module ship its own complete
 * bilingual surface without touching shared translation files.
 */
export type TelestratorLanguage = 'en' | 'ar'

export interface TelestratorCopy {
  readonly documentTitle: string
  readonly eyebrow: string
  readonly title: string
  readonly description: string
  readonly onDeviceBadge: string
  readonly sessionBadge: string
  readonly emptyTitle: string
  readonly emptyDescription: string
  readonly chooseFile: string
  readonly acceptedFormats: string
  readonly replaceMedia: string
  readonly chooseAnother: string
  readonly loadingMedia: string
  readonly loadErrorTitle: string
  readonly loadError: string
  readonly playFailed: string
  readonly exportError: string
  readonly fileReadError: string
  readonly unsupportedType: string
  readonly tooLarge: string
  readonly emptyFile: string
  readonly viewerEyebrow: string
  readonly videoType: string
  readonly imageType: string
  readonly imageAlt: string
  readonly stageLabel: string
  readonly canvasLabel: string
  readonly stillHint: string
  readonly drawingPausesPlayback: string
  readonly playbackGroup: string
  readonly play: string
  readonly pause: string
  readonly stepBack: string
  readonly stepForward: string
  readonly seek: string
  readonly timeReadout: string
  readonly toolsTitle: string
  readonly tools: Readonly<Record<TelestratorTool, string>>
  readonly select: string
  readonly selectHint: string
  readonly undo: string
  readonly redo: string
  readonly deleteSelected: string
  readonly clear: string
  readonly styleTitle: string
  readonly colorLabel: string
  readonly customColor: string
  readonly strokeWidthLabel: string
  readonly widthThin: string
  readonly widthMedium: string
  readonly widthThick: string
  readonly dashed: string
  readonly solid: string
  readonly opacityLabel: string
  readonly textLabel: string
  readonly textPlaceholder: string
  readonly textHint: string
  readonly speedLabel: string
  readonly frameBack: string
  readonly frameForward: string
  readonly exportSnapshot: string
  readonly exporting: string
  readonly exportHint: string
  readonly annotationsTitle: string
  readonly noAnnotations: string
  readonly annotationCount: (count: number) => string
  readonly snapshotDownloaded: (filename: string) => string
  readonly shortcutsTitle: string
  readonly shortcutsText: string
  readonly stepsTitle: string
  readonly steps: readonly string[]
  readonly privacyTitle: string
  readonly privacyText: string
  readonly sessionNoteTitle: string
  readonly sessionNote: string
}

const en: TelestratorCopy = {
  documentTitle: 'Video Telestrator',
  eyebrow: 'Intelligence · frame-by-frame whiteboard',
  title: 'Video Telestrator',
  description:
    'Load a local match clip or still image, freeze the moment and draw arrows, passing lines, circles and zones over the frame. Your media never leaves this browser.',
  onDeviceBadge: 'On-device only',
  sessionBadge: 'Nothing is uploaded',
  emptyTitle: 'Load a clip or image to begin',
  emptyDescription:
    'Choose a short MP4 or WebM clip, or a PNG, JPEG or WebP image. The file is read from this device and never uploaded.',
  chooseFile: 'Choose video or image',
  acceptedFormats: 'MP4, WebM, PNG, JPEG or WebP · up to 200 MB',
  replaceMedia: 'Replace media',
  chooseAnother: 'Choose another file',
  loadingMedia: 'Loading media…',
  loadErrorTitle: 'This media could not be loaded',
  loadError:
    'This media could not be loaded. It may be damaged or use a format this browser cannot play. Try another file.',
  playFailed: 'Playback could not start. Try again, or step through the clip frame by frame.',
  exportError: 'The snapshot could not be exported. Try again, or replace the media.',
  fileReadError: 'This file could not be opened. Choose another file.',
  unsupportedType: 'That file type is not supported. Choose an MP4, WebM, PNG, JPEG or WebP file.',
  tooLarge: 'This file is larger than 200 MB. Choose a shorter clip or a smaller image.',
  emptyFile: 'This file is empty. Choose another file.',
  viewerEyebrow: 'Current frame',
  videoType: 'Video',
  imageType: 'Still image',
  imageAlt: 'Loaded reference image',
  stageLabel: 'Loaded media with a drawing overlay. Choose a tool, then drag on the frame to draw.',
  canvasLabel: 'Drawing overlay. Choose a tool, then drag on the frame to add a shape.',
  stillHint: 'Still image · playback is not available. Draw directly on the frame.',
  drawingPausesPlayback: 'Drawing pauses the clip on the current frame.',
  playbackGroup: 'Playback controls',
  play: 'Play',
  pause: 'Pause',
  stepBack: 'Step back one frame',
  stepForward: 'Step forward one frame',
  seek: 'Seek through the video',
  timeReadout: 'Current time and duration',
  toolsTitle: 'Annotation tools',
  tools: {
    arrow: 'Arrow',
    circle: 'Circle',
    pass: 'Passing line',
    zone: 'Zone',
    'curved-arrow': 'Curved arrow',
    pen: 'Freehand pen',
    text: 'Text / Callout',
    spotlight: 'Player spotlight',
  },
  select: 'Select',
  selectHint: 'Click an annotation to select it, drag to move it, or drag a corner handle to resize.',
  undo: 'Undo',
  redo: 'Redo',
  deleteSelected: 'Delete selected',
  clear: 'Clear',
  styleTitle: 'Style',
  colorLabel: 'Colour',
  customColor: 'Custom colour',
  strokeWidthLabel: 'Stroke width',
  widthThin: 'Thin',
  widthMedium: 'Medium',
  widthThick: 'Thick',
  dashed: 'Dashed',
  solid: 'Solid',
  opacityLabel: 'Zone / spotlight opacity',
  textLabel: 'Callout text',
  textPlaceholder: 'Short coaching note…',
  textHint: 'Pick Text / Callout, click the frame, then type here.',
  speedLabel: 'Playback speed',
  frameBack: '−1 frame',
  frameForward: '+1 frame',
  exportSnapshot: 'Export Snapshot (PNG)',
  exporting: 'Exporting…',
  exportHint:
    'Merges the current frame and every annotation at the media’s native resolution and downloads a PNG.',
  annotationsTitle: 'Annotations',
  noAnnotations: 'No annotations yet',
  annotationCount: (count) => `${count} annotation${count === 1 ? '' : 's'}`,
  snapshotDownloaded: (filename) => `Snapshot downloaded: ${filename}`,
  shortcutsTitle: 'Keyboard shortcuts',
  shortcutsText:
    'With the frame focused: Space plays or pauses, Left/Right step one frame, Ctrl+Z undoes, Ctrl+Y (or Ctrl+Shift+Z) redoes, and Delete/Backspace removes the selected annotation.',
  stepsTitle: 'How it works',
  steps: [
    'Choose a short clip or a still image from this device.',
    'Pause a video at the moment you want and pick a drawing tool.',
    'Drag on the frame to add arrows, passing lines, circles or zones.',
    'Export a PNG snapshot of the frame with every annotation merged in.',
  ],
  privacyTitle: 'Private by design',
  privacyText:
    'Media is opened from a local file URL in this browser. It is not uploaded, sent to a server, or saved to an account, and the URL is released when you replace the file or leave the page.',
  sessionNoteTitle: 'Session only',
  sessionNote: 'Drawings are not saved automatically. Export a PNG snapshot to keep the annotated frame.',
}

const ar: TelestratorCopy = {
  documentTitle: 'الشرح المرئي التكتيكي',
  eyebrow: 'الذكاء · رسم فوق إطار المباراة',
  title: 'الشرح المرئي التكتيكي',
  description:
    'حمّل مقطع مباراة أو صورة من جهازك، أوقف اللحظة مؤقتاً، ثم ارسم الأسهم وخطوط التمرير والدوائر والمناطق فوق الإطار. لا تغادر الوسائط متصفحك.',
  onDeviceBadge: 'داخل جهازك فقط',
  sessionBadge: 'لا يُرفع أي شيء',
  emptyTitle: 'حمّل مقطعاً أو صورة للبدء',
  emptyDescription:
    'اختر مقطع MP4 أو WebM قصيراً، أو صورة PNG أو JPEG أو WebP. يُقرأ الملف من هذا الجهاز ولا يُرفع إلى أي مكان.',
  chooseFile: 'اختر فيديو أو صورة',
  acceptedFormats: 'MP4 أو WebM أو PNG أو JPEG أو WebP · حتى 200 ميغابايت',
  replaceMedia: 'استبدل الوسائط',
  chooseAnother: 'اختر ملفاً آخر',
  loadingMedia: 'جارٍ تحميل الوسائط…',
  loadErrorTitle: 'تعذّر تحميل هذه الوسائط',
  loadError:
    'تعذّر تحميل هذه الوسائط. قد تكون تالفة أو بصيغة لا يستطيع هذا المتصفح تشغيلها. جرّب ملفاً آخر.',
  playFailed: 'تعذّر بدء التشغيل. حاول مرة أخرى، أو تنقّل بين إطارات المقطع إطاراً بإطار.',
  exportError: 'تعذّر تصدير اللقطة. حاول مرة أخرى أو استبدل الوسائط.',
  fileReadError: 'تعذّر فتح هذا الملف. اختر ملفاً آخر.',
  unsupportedType: 'نوع الملف هذا غير مدعوم. اختر ملف MP4 أو WebM أو PNG أو JPEG أو WebP.',
  tooLarge: 'حجم الملف أكبر من 200 ميغابايت. اختر مقطعاً أقصر أو صورة أصغر.',
  emptyFile: 'هذا الملف فارغ. اختر ملفاً آخر.',
  viewerEyebrow: 'الإطار الحالي',
  videoType: 'فيديو',
  imageType: 'صورة ثابتة',
  imageAlt: 'الصورة المرجعية المحمّلة',
  stageLabel: 'الوسائط المحمّلة مع طبقة رسم فوقها. اختر أداة ثم اسحب على الإطار للرسم.',
  canvasLabel: 'طبقة الرسم فوق الوسائط. اختر أداة ثم اسحب على الإطار لإضافة شكل.',
  stillHint: 'صورة ثابتة · التشغيل غير متاح. ارسم مباشرة على الإطار.',
  drawingPausesPlayback: 'الرسم يوقف المقطع عند الإطار الحالي.',
  playbackGroup: 'أدوات التحكم في التشغيل',
  play: 'تشغيل',
  pause: 'إيقاف مؤقت',
  stepBack: 'خطوة إطار إلى الخلف',
  stepForward: 'خطوة إطار إلى الأمام',
  seek: 'التنقل داخل الفيديو',
  timeReadout: 'الوقت الحالي ومدة المقطع',
  toolsTitle: 'أدوات الرسم',
  tools: {
    arrow: 'سهم',
    circle: 'دائرة',
    pass: 'خط تمرير',
    zone: 'منطقة',
    'curved-arrow': 'سهم منحني',
    pen: 'قلم حر',
    text: 'نص / تسمية',
    spotlight: 'تسليط الضوء على لاعب',
  },
  select: 'تحديد',
  selectHint: 'انقر على رسم لتحديده، واسحبه للتحريك، أو اسحب إحدى زواياه لتغيير حجمه.',
  undo: 'تراجع',
  redo: 'إعادة',
  deleteSelected: 'حذف المحدد',
  clear: 'مسح',
  styleTitle: 'النمط',
  colorLabel: 'اللون',
  customColor: 'لون مخصص',
  strokeWidthLabel: 'سماكة الخط',
  widthThin: 'رفيع',
  widthMedium: 'متوسط',
  widthThick: 'سميك',
  dashed: 'متقطع',
  solid: 'متصل',
  opacityLabel: 'شفافية المنطقة / تسليط الضوء',
  textLabel: 'نص التسمية',
  textPlaceholder: 'ملاحظة تدريبية قصيرة…',
  textHint: 'اختر «نص / تسمية»، انقر على الإطار، ثم اكتب هنا.',
  speedLabel: 'سرعة التشغيل',
  frameBack: '−1 إطار',
  frameForward: '+1 إطار',
  exportSnapshot: 'تصدير لقطة (PNG)',
  exporting: 'جارٍ التصدير…',
  exportHint: 'يدمج الإطار الحالي مع جميع الرسوم بدقّة الوسائط الأصلية ثم ينزّل ملف PNG.',
  annotationsTitle: 'الرسوم',
  noAnnotations: 'لا توجد رسوم بعد',
  annotationCount: (count) => `عدد الرسوم: ${count}`,
  snapshotDownloaded: (filename) => `تم تنزيل اللقطة: ${filename}`,
  shortcutsTitle: 'اختصارات لوحة المفاتيح',
  shortcutsText:
    'عند التركيز على الإطار: مفتاح المسافة للتشغيل أو الإيقاف المؤقت، وسهما اليسار واليمين للتنقل إطاراً واحداً، وCtrl+Z للتراجع، وCtrl+Y (أو Ctrl+Shift+Z) للإعادة، وDelete/Backspace لحذف الرسم المحدد.',
  stepsTitle: 'طريقة الاستخدام',
  steps: [
    'اختر مقطعاً قصيراً أو صورة ثابتة من جهازك.',
    'أوقف الفيديو عند اللحظة المطلوبة واختر أداة رسم.',
    'اسحب على الإطار لإضافة أسهم أو خطوط تمرير أو دوائر أو مناطق.',
    'صدّر لقطة PNG للإطار مع جميع الرسوم مدموجة.',
  ],
  privacyTitle: 'خصوصية بالتصميم',
  privacyText:
    'تُفتح الوسائط من رابط ملف محلي داخل هذا المتصفح. لا تُرفع ولا تُرسل إلى خادم ولا تُحفظ في حساب، ويُحرَّر الرابط عند استبدال الملف أو مغادرة الصفحة.',
  sessionNoteTitle: 'للجلسة فقط',
  sessionNote: 'لا تُحفظ الرسوم تلقائياً. صدّر لقطة PNG للاحتفاظ بالإطار المشروح.',
}

export const TELESTRATOR_COPY: Readonly<Record<TelestratorLanguage, TelestratorCopy>> = { en, ar }
