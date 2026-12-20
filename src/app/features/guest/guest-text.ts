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
    limitReached: 'Photo limit reached',
    uploadsClosed: 'Uploads closed',
    eventUnavailable: 'Event unavailable',
    connectionProblem: 'Connection problem',
  },
  common: {
    back: 'Back',
    backHome: 'Back to guest home',
    language: 'Language',
    photosLeft: (count: number) => (count === 1 ? '1 photo left' : `${count} photos left`),
    photoNumber: (index: number) => `Photo ${index}`,
    demoNote: 'Demo: photos and wishes stay in this browser and are not sent to the couple yet.',
    previewNote:
      'Preview: photos stay in this browser and are not sent to the couple yet. Wishes are sent.',
  },
  problems: {
    connection: 'We couldn’t reach Vowed. Check your connection and try again.',
    tooMany: 'Too many tries at once. Wait a while and try again.',
    invalidName: 'Use 1 to 40 characters for your name.',
    invalidWish: 'Write 1 to 500 characters for your wish.',
    sharingEnded: 'The sharing period for this wedding has ended.',
    wishesClosed: 'This wedding is not accepting wishes.',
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
    used: (used: number, total: number) => `${used} of ${total} used`,
    usedLabel: 'Photos used',
  },
  gallery: {
    title: 'Choose photos',
    empty: 'No photos selected. Go back and pick some from your gallery.',
    selected: (count: number) => `${count} selected`,
    leftAfter: (count: number) => `${count} left after this upload`,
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
    waiting: 'Waiting',
    failedNote: 'Connection lost. Your photo is safe on this phone.',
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
    limitEyebrow: 'Your photos are all in',
    limitTitle: (count: number) => `You’ve shared all ${count} of your photos`,
    limitBody:
      'Terima kasih! Every one of them is safe in the couple’s album. Each guest’s photo limit is part of this wedding’s package.',
    limitNote: 'You can still see your photos and leave a written wish for the couple.',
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
    limitReached: 'Had gambar dicapai',
    uploadsClosed: 'Muat naik ditutup',
    eventUnavailable: 'Majlis tidak tersedia',
    connectionProblem: 'Masalah sambungan',
  },
  common: {
    back: 'Kembali',
    backHome: 'Kembali ke laman tetamu',
    language: 'Bahasa',
    photosLeft: (count: number) => `Baki ${count} gambar`,
    photoNumber: (index: number) => `Gambar ${index}`,
    demoNote:
      'Demo: gambar dan ucapan hanya disimpan dalam pelayar ini dan belum dihantar kepada pengantin.',
    previewNote:
      'Pratonton: gambar hanya disimpan dalam pelayar ini dan belum dihantar kepada pengantin. Ucapan tetap dihantar.',
  },
  problems: {
    connection: 'Vowed tidak dapat dihubungi. Semak sambungan anda dan cuba lagi.',
    tooMany: 'Terlalu banyak percubaan. Tunggu sebentar dan cuba lagi.',
    invalidName: 'Gunakan 1 hingga 40 aksara untuk nama anda.',
    invalidWish: 'Tulis 1 hingga 500 aksara untuk ucapan anda.',
    sharingEnded: 'Tempoh perkongsian untuk majlis ini telah tamat.',
    wishesClosed: 'Majlis ini tidak menerima ucapan.',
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
    used: (used: number, total: number) => `${used} daripada ${total} digunakan`,
    usedLabel: 'Gambar digunakan',
  },
  gallery: {
    title: 'Pilih gambar',
    empty: 'Tiada gambar dipilih. Kembali dan pilih dari galeri anda.',
    selected: (count: number) => `${count} dipilih`,
    leftAfter: (count: number) => `Baki ${count} selepas muat naik ini`,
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
    waiting: 'Menunggu',
    failedNote: 'Sambungan terputus. Gambar anda masih selamat dalam telefon ini.',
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
    limitEyebrow: 'Semua gambar anda sudah dikongsi',
    limitTitle: (count: number) => `Anda telah berkongsi kesemua ${count} gambar anda`,
    limitBody:
      'Terima kasih! Setiap satu selamat dalam album pengantin. Had gambar setiap tetamu ditetapkan oleh pakej majlis ini.',
    limitNote:
      'Anda masih boleh melihat gambar anda dan meninggalkan ucapan bertulis untuk pengantin.',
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
  invalidInput: string,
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
