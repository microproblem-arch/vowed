import { Signal, computed, inject } from '@angular/core';
import { Language, LanguageService } from '../../core/i18n/language.service';

/**
 * Public website text in English and Bahasa Melayu. `PublicText` is derived from the English
 * dictionary, so the compiler rejects a Malay dictionary with a missing or extra entry.
 * Prices and capacities are open business decisions and stay as placeholders.
 */
const EN = {
  nav: {
    label: 'Main navigation',
    howItWorks: 'How it works',
    features: 'Features',
    themes: 'Themes',
    packages: 'Packages',
    faq: 'FAQ',
    logIn: 'Log in',
    enquire: 'Enquire',
    menu: 'Menu',
    closeMenu: 'Close menu',
  },
  hero: {
    eyebrow: 'Wedding guest photography & memories',
    title: 'Every guest’s view of your day,',
    titleEnd: 'in one album.',
    body: 'Vowed gives your wedding a digital invitation, a QR code for every table and a camera in every guest’s phone. Photos and wishes arrive in your private album. No app to install.',
    enquire: 'Enquire with Dua Dara',
    demo: 'View wedding demo',
    invitationCard: 'Digital invitation',
    live: 'Live',
    justShared: 'A guest just shared a photo',
    counts: (photos: number, wishes: number) => `${photos} photos · ${wishes} wishes`,
    sampleWish: '“Semoga berbahagia hingga ke Jannah. Tahniah, both of you!”',
    sampleWishFrom: '— A guest',
    phoneLabel: 'Sample of a couple’s live album',
  },
  album: {
    eyebrow: 'From a sample album',
    title: 'Seen through',
    titleEnd: 'your guests’ eyes',
    body: 'The selfies, the laughter and the family photos your photographer never sees.',
    captions: ['Geng sekolah', 'Ucapan pengantin', 'Sanding', 'Potong kek', 'Ucapan pengantin'],
  },
  steps: {
    eyebrow: 'How it works',
    title: 'From invitation',
    titleEnd: 'to keepsake',
    items: [
      {
        title: 'Create your event',
        body: 'Dua Dara sets up your account. You add the wedding details.',
      },
      { title: 'Share the invitation', body: 'Send the link or print the QR code for each table.' },
      {
        title: 'Guests capture',
        body: 'They open the camera in their browser. No app, no sign-up.',
      },
      { title: 'Memories upload', body: 'Photos and wishes arrive in your private album.' },
      { title: 'Keep them', body: 'Download your wedding memories after the day.' },
    ],
  },
  features: {
    eyebrow: 'Features',
    title: 'Everything for guest memories',
    items: [
      {
        title: 'Digital invitation',
        body: 'A themed invitation page in Bahasa Melayu or English.',
      },
      { title: 'QR code sharing', body: 'One link and one QR code for every table.' },
      { title: 'Guest camera', body: 'Guests shoot straight from their phone browser.' },
      { title: 'Photo styles', body: 'Eight wedding styles to choose before each upload.' },
      { title: 'Wedding album', body: 'Every guest photo in one private album.' },
      { title: 'Guest wishes', body: 'Written doa and notes, kept with the photos.' },
      { title: 'Secure downloads', body: 'Download your memories when you are ready.' },
      { title: 'No app to install', body: 'Works in any modern phone browser.' },
    ],
  },
  themes: {
    eyebrow: 'Themes',
    title: 'Invitation themes',
    sample: 'Sample themes',
    heading: 'WALIMATULURUS',
    preview: 'Preview',
    items: {
      glasshouse: { name: 'Glasshouse', detail: 'Greenery & glass · BM / EN' },
      rose: { name: 'Rose', detail: 'Dusty rose & champagne · BM / EN' },
      ivory: { name: 'Ivory', detail: 'Vowed classic · olive & gold · BM / EN' },
    },
  },
  packages: {
    eyebrow: 'Packages',
    title: 'Tailored to your wedding',
    body: 'Tell us your date and how many guests you expect. We’ll recommend a package for each event, whether a nikah, sanding or tandang, each with its own guest capacity.',
    whatsapp: 'Enquire on WhatsApp',
    whatsappMessage: 'Hello Dua Dara, I would like to ask about Vowed for our wedding.',
    whatsappUnavailable:
      'Our WhatsApp contact is not available at the moment. Please check back soon.',
    capacity: 'Guest capacity',
    photos: 'Photos per guest',
    toBeConfirmed: 'To be confirmed',
    included: [
      'Digital invitation',
      'QR code',
      'Guest camera & styles',
      'Private album',
      'Guest wishes',
      'Downloads',
    ],
  },
  faq: {
    eyebrow: 'FAQ',
    title: 'Questions',
    titleEnd: 'couples ask',
    items: [
      {
        question: 'How does Vowed work?',
        answer:
          'Guests scan the QR code or open the link, enter their name, and take or upload photos in the browser. Everything goes to your private album.',
      },
      {
        question: 'Do guests need to register?',
        answer: 'No. Guests only type their name. There is no email, password or app.',
      },
      {
        question: 'Which phones are supported?',
        answer:
          'Any modern phone browser, such as Safari on iPhone or Chrome on Android. If a guest blocks the camera, they can still upload from their gallery.',
      },
      {
        question: 'How are photos uploaded?',
        answer:
          'Straight from the guest’s browser to your album. Each guest has a photo allowance set by your package, and the camera shows how many they have left.',
      },
      {
        question: 'Who can see the wedding album?',
        answer:
          'Only the two of you. Guests see the photos they shared themselves, never other guests’ photos.',
      },
      {
        question: 'How long are photos stored?',
        answer:
          'For the album period in your package. Download your memories before it ends. Retention periods are still being confirmed.',
      },
      {
        question: 'How do we get support?',
        answer: 'Contact Dua Dara. Our contact details are at the bottom of this page.',
      },
    ],
  },
  closing: {
    title: 'Let your guests',
    titleEnd: 'capture the day',
    body: 'A digital invitation, a camera for every guest and one album to keep.',
    contact: 'Contact Dua Dara',
    demo: 'View demo',
  },
  footer: {
    tagline: 'Wedding guest photography and digital memories, by Dua Dara.',
    explore: 'Explore',
    contact: 'Contact',
    contactUnavailable: 'Not available at the moment',
    demo: 'Wedding demo',
    navLabel: 'Footer navigation',
  },
  notFound: {
    title: 'Page not found',
    body: 'Check the address, or return to the Vowed homepage.',
    home: 'Back to home',
  },
};

export type PublicText = typeof EN;

const MS: PublicText = {
  nav: {
    label: 'Navigasi utama',
    howItWorks: 'Cara ia berfungsi',
    features: 'Ciri-ciri',
    themes: 'Tema',
    packages: 'Pakej',
    faq: 'Soalan lazim',
    logIn: 'Log masuk',
    enquire: 'Pertanyaan',
    menu: 'Menu',
    closeMenu: 'Tutup menu',
  },
  hero: {
    eyebrow: 'Fotografi tetamu & kenangan perkahwinan',
    title: 'Setiap sudut pandangan tetamu,',
    titleEnd: 'dalam satu album.',
    body: 'Vowed memberikan majlis anda jemputan digital, kod QR untuk setiap meja dan kamera dalam telefon setiap tetamu. Gambar dan ucapan masuk terus ke album peribadi anda. Tiada aplikasi perlu dipasang.',
    enquire: 'Hubungi Dua Dara',
    demo: 'Lihat demo majlis',
    invitationCard: 'Jemputan digital',
    live: 'Langsung',
    justShared: 'Seorang tetamu baru berkongsi gambar',
    counts: (photos: number, wishes: number) => `${photos} gambar · ${wishes} ucapan`,
    sampleWish: '“Semoga berbahagia hingga ke Jannah. Tahniah buat kalian berdua!”',
    sampleWishFrom: '— Seorang tetamu',
    phoneLabel: 'Contoh album langsung pengantin',
  },
  album: {
    eyebrow: 'Daripada contoh album',
    title: 'Dilihat melalui',
    titleEnd: 'mata tetamu anda',
    body: 'Swafoto, gelak tawa dan gambar keluarga yang tidak sempat dirakam jurugambar anda.',
    captions: ['Geng sekolah', 'Ucapan pengantin', 'Sanding', 'Potong kek', 'Ucapan pengantin'],
  },
  steps: {
    eyebrow: 'Cara ia berfungsi',
    title: 'Dari jemputan',
    titleEnd: 'ke kenangan',
    items: [
      {
        title: 'Cipta majlis anda',
        body: 'Dua Dara menyediakan akaun anda. Anda masukkan butiran majlis.',
      },
      {
        title: 'Kongsi jemputan',
        body: 'Hantar pautan atau cetak kod QR untuk setiap meja.',
      },
      {
        title: 'Tetamu merakam',
        body: 'Mereka membuka kamera dalam pelayar. Tiada aplikasi, tiada pendaftaran.',
      },
      { title: 'Kenangan dimuat naik', body: 'Gambar dan ucapan masuk ke album peribadi anda.' },
      { title: 'Simpan selamanya', body: 'Muat turun kenangan perkahwinan anda selepas majlis.' },
    ],
  },
  features: {
    eyebrow: 'Ciri-ciri',
    title: 'Semua untuk kenangan tetamu',
    items: [
      {
        title: 'Jemputan digital',
        body: 'Halaman jemputan bertema dalam Bahasa Melayu atau Inggeris.',
      },
      { title: 'Perkongsian kod QR', body: 'Satu pautan dan satu kod QR untuk setiap meja.' },
      { title: 'Kamera tetamu', body: 'Tetamu merakam terus dari pelayar telefon mereka.' },
      { title: 'Gaya gambar', body: 'Lapan gaya perkahwinan untuk dipilih sebelum muat naik.' },
      { title: 'Album perkahwinan', body: 'Setiap gambar tetamu dalam satu album peribadi.' },
      { title: 'Ucapan tetamu', body: 'Doa dan pesanan bertulis, disimpan bersama gambar.' },
      { title: 'Muat turun selamat', body: 'Muat turun kenangan anda apabila anda bersedia.' },
      { title: 'Tiada aplikasi', body: 'Berfungsi dalam mana-mana pelayar telefon moden.' },
    ],
  },
  themes: {
    eyebrow: 'Tema',
    title: 'Tema jemputan',
    sample: 'Contoh tema',
    heading: 'WALIMATULURUS',
    preview: 'Pratonton',
    items: {
      glasshouse: { name: 'Glasshouse', detail: 'Kehijauan & kaca · BM / EN' },
      rose: { name: 'Rose', detail: 'Merah jambu lembut & champagne · BM / EN' },
      ivory: { name: 'Ivory', detail: 'Klasik Vowed · zaitun & emas · BM / EN' },
    },
  },
  packages: {
    eyebrow: 'Pakej',
    title: 'Disesuaikan untuk majlis anda',
    body: 'Beritahu kami tarikh dan anggaran bilangan tetamu. Kami akan mencadangkan pakej untuk setiap majlis, sama ada nikah, sanding atau tandang, masing-masing dengan had tetamu tersendiri.',
    whatsapp: 'Tanya melalui WhatsApp',
    whatsappMessage:
      'Hai Dua Dara, saya ingin bertanya tentang Vowed untuk majlis perkahwinan kami.',
    whatsappUnavailable:
      'WhatsApp kami tidak tersedia buat masa ini. Sila semak semula tidak lama lagi.',
    capacity: 'Had tetamu',
    photos: 'Gambar setiap tetamu',
    toBeConfirmed: 'Akan disahkan',
    included: [
      'Jemputan digital',
      'Kod QR',
      'Kamera & gaya tetamu',
      'Album peribadi',
      'Ucapan tetamu',
      'Muat turun',
    ],
  },
  faq: {
    eyebrow: 'Soalan lazim',
    title: 'Soalan',
    titleEnd: 'daripada pengantin',
    items: [
      {
        question: 'Bagaimana Vowed berfungsi?',
        answer:
          'Tetamu mengimbas kod QR atau membuka pautan, memasukkan nama, dan mengambil atau memuat naik gambar dalam pelayar. Semuanya masuk ke album peribadi anda.',
      },
      {
        question: 'Adakah tetamu perlu mendaftar?',
        answer: 'Tidak. Tetamu hanya menaip nama. Tiada e-mel, kata laluan atau aplikasi.',
      },
      {
        question: 'Telefon apa yang disokong?',
        answer:
          'Mana-mana pelayar telefon moden, seperti Safari di iPhone atau Chrome di Android. Jika tetamu menyekat kamera, mereka masih boleh memuat naik dari galeri.',
      },
      {
        question: 'Bagaimana gambar dimuat naik?',
        answer:
          'Terus dari pelayar tetamu ke album anda. Setiap tetamu mempunyai had gambar mengikut pakej anda, dan kamera menunjukkan baki gambar mereka.',
      },
      {
        question: 'Siapa boleh melihat album perkahwinan?',
        answer:
          'Hanya anda berdua. Tetamu hanya melihat gambar yang mereka kongsi sendiri, bukan gambar tetamu lain.',
      },
      {
        question: 'Berapa lama gambar disimpan?',
        answer:
          'Sepanjang tempoh album dalam pakej anda. Muat turun kenangan anda sebelum tempoh itu tamat. Tempoh simpanan masih dalam pengesahan.',
      },
      {
        question: 'Bagaimana untuk mendapatkan bantuan?',
        answer: 'Hubungi Dua Dara. Butiran hubungan kami ada di bahagian bawah halaman ini.',
      },
    ],
  },
  closing: {
    title: 'Biar tetamu anda',
    titleEnd: 'merakam hari bahagia',
    body: 'Jemputan digital, kamera untuk setiap tetamu dan satu album untuk disimpan.',
    contact: 'Hubungi Dua Dara',
    demo: 'Lihat demo',
  },
  footer: {
    tagline: 'Fotografi tetamu dan kenangan digital perkahwinan, oleh Dua Dara.',
    explore: 'Teroka',
    contact: 'Hubungi',
    contactUnavailable: 'Tidak tersedia buat masa ini',
    demo: 'Demo majlis',
    navLabel: 'Navigasi kaki halaman',
  },
  notFound: {
    title: 'Halaman tidak dijumpai',
    body: 'Semak alamat, atau kembali ke laman utama Vowed.',
    home: 'Kembali ke laman utama',
  },
};

const PUBLIC_TEXT: Record<Language, PublicText> = { en: EN, ms: MS };

/** Public website text in the current language. Call it from an injection context. */
export function injectPublicText(): Signal<PublicText> {
  const language = inject(LanguageService);
  return computed(() => PUBLIC_TEXT[language.current()]);
}
