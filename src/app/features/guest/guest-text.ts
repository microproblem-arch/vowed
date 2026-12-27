import { Signal, computed, inject } from '@angular/core';
import { Language, LanguageService } from '../../core/i18n/language.service';
import type { GuestProblem } from './guest-api';

/**
 * Guest-facing text in English and Bahasa Melayu. `GuestText` is derived from the English
 * dictionary, so the compiler rejects a Malay dictionary with a missing or extra entry.
 */
const EN = {
  titles: {
    invitation: 'Wedding invitation',
    name: 'Your name',
    home: 'Guest home',
    camera: 'Camera',
    gallery: 'Choose photos',
    upload: 'Uploading',
    album: 'My album',
    wish: 'Write a wish',
    thanks: 'Thank you',
    uploadsClosed: 'Uploads closed',
    eventUnavailable: 'Event unavailable',
    connectionProblem: 'Connection problem',
  },
  common: {
    back: 'Back',
    backHome: 'Back to guest home',
    language: 'Language',
    photosShared: (count: number) => (count === 1 ? '1 photo shared' : `${count} photos shared`),
    photoNumber: (index: number) => `Photo ${index}`,
    demoNote: 'Demo: photos and wishes stay in this browser and are not sent to the couple yet.',
  },
  problems: {
    connection: 'We couldn’t reach Vowed. Check your connection and try again.',
    tooMany: 'Too many tries at once. Wait a while and try again.',
    invalidName: 'Use 1 to 40 characters for your name.',
    invalidWish: 'Write 1 to 500 characters for your wish.',
    sharingEnded: 'The sharing period for this wedding has ended.',
    wishesClosed: 'This wedding is not accepting wishes.',
    sessionEnded: 'Open the invitation link again to continue.',
    photosClosed: 'The couple has turned off photo sharing.',
    albumFull: 'This wedding’s album is full. Let the couple know.',
    photoUnreadable: 'This browser can’t open this photo. Try a JPEG or PNG copy.',
    photoNotAccepted: 'This photo could not be accepted. Try choosing or taking it again.',
  },
  status: {
    unavailableTitle: 'This event isn’t available',
    unavailableBody:
      'It may have ended or been cancelled, or the link may be incomplete. Check the link or QR code with the couple.',
    connectionTitle: 'We couldn’t open the invitation',
    connectionBody:
      'Check your connection and try again. If you already joined, you won’t need to join again.',
    tryAgain: 'Try again',
  },
  invitation: {
    eyebrow: 'Walimatulurus',
    venueImage: 'The wedding venue',
    join: 'Join & share memories',
    continueAs: (name: string) => `Continue as ${name}`,
    noApp: 'No app to install · works in your browser',
    poweredBy: 'Powered by',
  },
  name: {
    welcome: 'Welcome!',
    question: 'What should we call you?',
    label: 'Your name',
    hint: 'Shown to the couple with your photos and wishes.',
    continue: 'Continue',
    joining: 'Joining…',
    howItWorks: 'How it works',
    steps: ['Take or choose photos', 'Pick a style, then upload', 'Leave a wish for the couple'],
    privacy:
      'No email or password. Your photos go to the couple’s private album, not to other guests.',
  },
  home: {
    greeting: (name: string) => `Hi, ${name}`,
    title: 'Capture today for',
    takePhoto: 'Take a photo',
    openCamera: 'Open your camera',
    gallery: 'Upload from gallery',
    galleryHint: 'Photos already on your phone',
    album: 'My album',
    albumHint: 'Photos you shared',
    wish: 'Leave a wish',
    wishHint: 'A doa or a sweet note',
    yourPhotos: 'Your photos',
  },
  gallery: {
    title: 'Choose photos',
    empty: 'No photos chosen yet.',
    pick: 'Open my gallery',
    limit: (count: number) => `Up to ${count} photos at a time`,
    leftOut: (added: number, leftOut: number) =>
      `${added} of ${added + leftOut} photos added, ${leftOut} not added. Upload these first, then select the remaining photos.`,
    selected: (count: number) => `${count} selected`,
    unreadable: (count: number) =>
      count === 1
        ? 'This browser can’t open 1 photo. Try a JPEG or PNG copy.'
        : `This browser can’t open ${count} photos. Try JPEG or PNG copies.`,
    upload: (count: number) => (count === 1 ? 'Upload 1 photo' : `Upload ${count} photos`),
  },
  upload: {
    eyebrow: 'Uploading',
    title: 'Sending your photos',
    titleEnd: 'to the couple',
    progress: (done: number, total: number) => `${done} of ${total} uploaded`,
    progressLabel: 'Upload progress',
    done: 'Uploaded ✓',
    failed: 'Failed',
    uploading: (percent: number) => `Uploading ${percent}%`,
    preparing: 'Preparing…',
    waiting: 'Waiting',
    none: 'No photos are being uploaded.',
    unfinished: (count: number) =>
      count === 1 ? '1 photo hasn’t been sent yet' : `${count} photos haven’t been sent yet`,
    retry: 'Retry',
    keepOpen:
      'Keep this page open until uploads finish. Weak signal at the hall? Uploads continue when the connection returns.',
    viewAlbum: 'View my album',
  },
  album: {
    eyebrow: 'My album',
    title: 'Your moments,',
    takenBy: (time: string) => `You · ${time}`,
    empty: 'No photos yet. Photos you take or choose will appear here.',
    loading: 'Loading your photos…',
    more: 'Show more',
    addMore: 'Add more photos',
    privacy: 'Only you and the couple see these photos.',
  },
  wish: {
    eyebrow: 'Guest wishes',
    title: 'A wish for',
    signedAs: 'Signed as',
    change: 'Change',
    label: 'Your wish',
    private: 'Only the couple can read this.',
    send: 'Send wish',
    sending: 'Sending…',
  },
  thanks: {
    eyebrow: 'Terima kasih',
    title: 'Your wish was sent to',
    photos: (count: number): string => (count === 1 ? 'photo' : 'photos'),
    wishes: (count: number): string => (count === 1 ? 'wish' : 'wishes'),
    sharedToday: 'Shared today',
    captureMore: 'Capture more memories',
  },
  blocked: {
    close: 'Close',
    closedPill: 'Uploads closed',
    offEyebrow: 'Photo sharing is off',
    offTitle: 'This wedding isn’t collecting photos right now',
    offBody: 'The couple may turn photo sharing on later.',
    closedEyebrow: 'This album is complete',
    closedTitle: 'Uploads have closed for this wedding',
    closedBody:
      'The sharing period for this wedding has ended, so no more photos or wishes can be added.',
    closedNote: 'Photos you take stay on your phone. You can still view your album.',
    viewAlbum: 'View my album',
    leaveWish: 'Leave a wish',
  },
  camera: {
    liveView: 'Live camera view',
    previewImage: (preset: string) => `Your photo with the ${preset} style`,
    opening: 'Opening camera…',
    tryAgain: 'Try again',
    retake: 'Retake',
    preview: 'Preview',
    close: 'Close camera',
    zoom: 'Zoom',
    styleHeading: (preset: string) => `Style · ${preset}`,
    photoStyle: 'Photo style',
    uploadPhoto: 'Upload photo',
    gallery: 'Gallery',
    galleryLabel: 'Upload from gallery',
    shutter: (preset: string) => `Take photo with the ${preset} style`,
    flip: 'Flip',
    flipLabel: 'Flip camera',
    errors: {
      unsupported: 'This browser can’t open the camera. You can still upload from your gallery.',
      blocked:
        'Camera access was blocked. Allow the camera in your browser settings, or upload from your gallery.',
      failed: 'We couldn’t start the camera. You can still upload from your gallery.',
    },
    /** Indexed by preset id. */
    presetNotes: [
      'True colour, nothing added',
      'Fine border, script names, monogram',
      'Embossed ivory card, oval portrait',
      'Magazine cover typography',
      'Black and white with a monogram',
      'Teal-amber grade, letterbox',
      'Perforated stamp on wine card',
      'Warm film tones, light leak',
    ],
  },
};

export type GuestText = typeof EN;
export type CameraError = keyof GuestText['camera']['errors'];

const MS: GuestText = {
  titles: {
    invitation: 'Jemputan perkahwinan',
    name: 'Nama anda',
    home: 'Laman tetamu',
    camera: 'Kamera',
    gallery: 'Pilih gambar',
    upload: 'Memuat naik',
    album: 'Album saya',
    wish: 'Tulis ucapan',
    thanks: 'Terima kasih',
    uploadsClosed: 'Muat naik ditutup',
    eventUnavailable: 'Majlis tidak tersedia',
    connectionProblem: 'Masalah sambungan',
  },
  common: {
    back: 'Kembali',
    backHome: 'Kembali ke laman tetamu',
    language: 'Bahasa',
    photosShared: (count: number) => `${count} gambar dikongsi`,
    photoNumber: (index: number) => `Gambar ${index}`,
    demoNote:
      'Demo: gambar dan ucapan hanya disimpan dalam pelayar ini dan belum dihantar kepada pengantin.',
  },
  problems: {
    connection: 'Vowed tidak dapat dihubungi. Semak sambungan anda dan cuba lagi.',
    tooMany: 'Terlalu banyak percubaan. Tunggu sebentar dan cuba lagi.',
    invalidName: 'Gunakan 1 hingga 40 aksara untuk nama anda.',
    invalidWish: 'Tulis 1 hingga 500 aksara untuk ucapan anda.',
    sharingEnded: 'Tempoh perkongsian untuk majlis ini telah tamat.',
    wishesClosed: 'Majlis ini tidak menerima ucapan.',
    sessionEnded: 'Buka semula pautan jemputan untuk meneruskan.',
    photosClosed: 'Pengantin telah menutup perkongsian gambar.',
    albumFull: 'Album majlis ini sudah penuh. Maklumkan kepada pengantin.',
    photoUnreadable: 'Pelayar ini tidak dapat membuka gambar ini. Cuba salinan JPEG atau PNG.',
    photoNotAccepted: 'Gambar ini tidak dapat diterima. Cuba pilih atau ambil semula.',
  },
  status: {
    unavailableTitle: 'Majlis ini tidak tersedia',
    unavailableBody:
      'Majlis mungkin telah tamat atau dibatalkan, atau pautan tidak lengkap. Semak pautan atau kod QR dengan pengantin.',
    connectionTitle: 'Jemputan tidak dapat dibuka',
    connectionBody:
      'Semak sambungan anda dan cuba lagi. Jika anda sudah menyertai, anda tidak perlu menyertai semula.',
    tryAgain: 'Cuba lagi',
  },
  invitation: {
    eyebrow: 'Walimatulurus',
    venueImage: 'Tempat majlis',
    join: 'Sertai & kongsi kenangan',
    continueAs: (name: string) => `Teruskan sebagai ${name}`,
    noApp: 'Tiada aplikasi perlu dipasang · guna terus dalam pelayar',
    poweredBy: 'Dikuasakan oleh',
  },
  name: {
    welcome: 'Selamat datang!',
    question: 'Siapa nama anda?',
    label: 'Nama anda',
    hint: 'Dipaparkan kepada pengantin bersama gambar dan ucapan anda.',
    continue: 'Teruskan',
    joining: 'Menyertai…',
    howItWorks: 'Cara ia berfungsi',
    steps: [
      'Ambil atau pilih gambar',
      'Pilih gaya, kemudian muat naik',
      'Tinggalkan ucapan untuk pengantin',
    ],
    privacy:
      'Tiada e-mel atau kata laluan. Gambar anda masuk ke album peribadi pengantin, bukan kepada tetamu lain.',
  },
  home: {
    greeting: (name: string) => `Hai, ${name}`,
    title: 'Rakamkan hari ini untuk',
    takePhoto: 'Ambil gambar',
    openCamera: 'Buka kamera anda',
    gallery: 'Muat naik dari galeri',
    galleryHint: 'Gambar yang sedia ada dalam telefon',
    album: 'Album saya',
    albumHint: 'Gambar yang anda kongsi',
    wish: 'Tinggalkan ucapan',
    wishHint: 'Doa atau pesanan manis',
    yourPhotos: 'Gambar anda',
  },
  gallery: {
    title: 'Pilih gambar',
    empty: 'Belum ada gambar dipilih.',
    pick: 'Buka galeri saya',
    limit: (count: number) => `Sehingga ${count} gambar setiap kali`,
    leftOut: (added: number, leftOut: number) =>
      `${added} daripada ${added + leftOut} gambar ditambah, ${leftOut} tidak ditambah. Muat naik gambar ini dahulu, kemudian pilih gambar yang selebihnya.`,
    selected: (count: number) => `${count} dipilih`,
    unreadable: (count: number) =>
      `Pelayar ini tidak dapat membuka ${count} gambar. Cuba salinan JPEG atau PNG.`,
    upload: (count: number) => `Muat naik ${count} gambar`,
  },
  upload: {
    eyebrow: 'Memuat naik',
    title: 'Menghantar gambar anda',
    titleEnd: 'kepada pengantin',
    progress: (done: number, total: number) => `${done} daripada ${total} dimuat naik`,
    progressLabel: 'Kemajuan muat naik',
    done: 'Dimuat naik ✓',
    failed: 'Gagal',
    uploading: (percent: number) => `Memuat naik ${percent}%`,
    preparing: 'Menyediakan…',
    waiting: 'Menunggu',
    none: 'Tiada gambar sedang dimuat naik.',
    unfinished: (count: number) => `${count} gambar belum dihantar`,
    retry: 'Cuba lagi',
    keepOpen:
      'Biarkan halaman ini terbuka sehingga muat naik selesai. Isyarat lemah di dewan? Muat naik akan diteruskan apabila sambungan pulih.',
    viewAlbum: 'Lihat album saya',
  },
  album: {
    eyebrow: 'Album saya',
    title: 'Detik-detik anda,',
    takenBy: (time: string) => `Anda · ${time}`,
    empty: 'Belum ada gambar. Gambar yang anda ambil atau pilih akan dipaparkan di sini.',
    loading: 'Memuatkan gambar anda…',
    more: 'Lihat lagi',
    addMore: 'Tambah gambar',
    privacy: 'Hanya anda dan pengantin boleh melihat gambar ini.',
  },
  wish: {
    eyebrow: 'Ucapan tetamu',
    title: 'Ucapan buat',
    signedAs: 'Daripada',
    change: 'Tukar',
    label: 'Ucapan anda',
    private: 'Hanya pengantin boleh membaca ucapan ini.',
    send: 'Hantar ucapan',
    sending: 'Menghantar…',
  },
  thanks: {
    eyebrow: 'Terima kasih',
    title: 'Ucapan anda telah dihantar kepada',
    photos: () => 'gambar',
    wishes: () => 'ucapan',
    sharedToday: 'Dikongsi hari ini',
    captureMore: 'Rakam lebih banyak kenangan',
  },
  blocked: {
    close: 'Tutup',
    closedPill: 'Muat naik ditutup',
    offEyebrow: 'Perkongsian gambar ditutup',
    offTitle: 'Majlis ini tidak mengumpul gambar buat masa ini',
    offBody: 'Pengantin mungkin membuka perkongsian gambar kemudian.',
    closedEyebrow: 'Album ini sudah lengkap',
    closedTitle: 'Muat naik untuk majlis ini telah ditutup',
    closedBody:
      'Tempoh perkongsian untuk majlis ini telah tamat, jadi tiada lagi gambar atau ucapan boleh ditambah.',
    closedNote:
      'Gambar yang anda ambil kekal dalam telefon anda. Anda masih boleh melihat album anda.',
    viewAlbum: 'Lihat album saya',
    leaveWish: 'Tinggalkan ucapan',
  },
  camera: {
    liveView: 'Paparan kamera langsung',
    previewImage: (preset: string) => `Gambar anda dengan gaya ${preset}`,
    opening: 'Membuka kamera…',
    tryAgain: 'Cuba lagi',
    retake: 'Ambil semula',
    preview: 'Pratonton',
    close: 'Tutup kamera',
    zoom: 'Zum',
    styleHeading: (preset: string) => `Gaya · ${preset}`,
    photoStyle: 'Gaya gambar',
    uploadPhoto: 'Muat naik gambar',
    gallery: 'Galeri',
    galleryLabel: 'Muat naik dari galeri',
    shutter: (preset: string) => `Ambil gambar dengan gaya ${preset}`,
    flip: 'Tukar',
    flipLabel: 'Tukar kamera',
    errors: {
      unsupported:
        'Pelayar ini tidak dapat membuka kamera. Anda masih boleh memuat naik dari galeri.',
      blocked:
        'Akses kamera disekat. Benarkan kamera dalam tetapan pelayar anda, atau muat naik dari galeri.',
      failed: 'Kamera tidak dapat dimulakan. Anda masih boleh memuat naik dari galeri.',
    },
    presetNotes: [
      'Warna asli, tanpa tambahan',
      'Bingkai halus, nama berskrip, monogram',
      'Kad gading bertekstur, potret bujur',
      'Tipografi kulit majalah',
      'Hitam putih dengan monogram',
      'Tona hijau kebiruan dan ambar, bingkai sinema',
      'Setem berlubang pada kad merah wain',
      'Tona filem hangat, kesan cahaya',
    ],
  },
};

const GUEST_TEXT: Record<Language, GuestText> = { en: EN, ms: MS };

/** What to tell a guest when an action fails. `invalidInput` describes the field they filled in. */
export function problemText(
  problems: GuestText['problems'],
  problem: GuestProblem,
  invalidInput = problems.connection,
): string {
  switch (problem) {
    case 'invalid-input':
      return invalidInput;
    case 'too-many':
      return problems.tooMany;
    case 'sharing-ended':
      return problems.sharingEnded;
    case 'wishes-closed':
      return problems.wishesClosed;
    case 'session-ended':
      return problems.sessionEnded;
    case 'photos-closed':
      return problems.photosClosed;
    case 'album-full':
      return problems.albumFull;
    case 'photo-unreadable':
      return problems.photoUnreadable;
    case 'photo-not-accepted':
      return problems.photoNotAccepted;
    default:
      return problems.connection;
  }
}

/** Guest text in the current language. Call it from an injection context. */
export function injectGuestText(): Signal<GuestText> {
  const language = inject(LanguageService);
  return computed(() => GUEST_TEXT[language.current()]);
}

/** Route title in the current language, read when the route activates. */
export function guestTitle(key: keyof GuestText['titles']): () => string {
  return () => `Vowed | ${GUEST_TEXT[inject(LanguageService).current()].titles[key]}`;
}

/** Formats an event date for display, for example "Sabtu, 18 Oktober 2026". */
export function formatEventDate(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(language === 'ms' ? 'ms-MY' : 'en-MY', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/** Formats a time of day for display, for example "3:41 PM" or "3:41 PTG". */
export function formatTime(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(language === 'ms' ? 'ms-MY' : 'en-MY', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}
