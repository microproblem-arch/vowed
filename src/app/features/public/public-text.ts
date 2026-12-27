import { Signal, computed, inject } from '@angular/core';
import { Language, LanguageService } from '../../core/i18n/language.service';
import type { PackageFeature } from '../packages/package.service';

/** Videos and downloads are not built yet, so the website does not mention them. */
export type AdvertisedFeature = Exclude<PackageFeature, 'video' | 'download'>;

const enDays = (days: number): string => (days === 1 ? '1 day' : `${days} days`);

/**
 * Public website text in English and Bahasa Melayu. `PublicText` is derived from the English
 * dictionary, so the compiler rejects a Malay dictionary with a missing or extra entry.
 * Packages, add-ons and prices come from the database, in the language the Admin typed them.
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
    titleEnd: 'to shared album',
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
      { title: 'Look back', body: 'See the photos of each guest and read their wishes.' },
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
      {
        title: 'Photo styles',
        body: 'Wedding styles to choose before each upload. Your package sets which ones.',
      },
      { title: 'Wedding album', body: 'Every guest photo in one private album.' },
      { title: 'Guest wishes', body: 'Written doa and notes, kept with the photos.' },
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
    title: 'Choose your package',
    body: 'Every price is for one event, whether a nikah, sanding or tandang. Message us with your date and we’ll help you choose.',
    whatsapp: 'Enquire on WhatsApp',
    whatsappMessage: 'Hello Dua Dara, I would like to ask about Vowed for our wedding.',
    whatsappUnavailable:
      'Our WhatsApp contact is not available at the moment. Please check back soon.',
    packageMessage: (name: string) =>
      `Hello Dua Dara, I would like to ask about the ${name} package of Vowed.`,
    ask: (name: string) => `Ask about ${name}`,
    sample: 'Sample packages',
    loading: 'Loading packages…',
    failed: 'Packages could not be loaded. Check your connection and try again.',
    retry: 'Try again',
    empty: 'No packages are listed at the moment. Please ask us.',
    badges: { recommended: 'Recommended', popular: 'Popular' },
    perEvent: 'per event',
    normalPrice: (price: string) => `Normally ${price}`,
    uploads: 'Guests can share',
    uploadPeriod: (days: number) =>
      days === 0 ? 'On the event day' : `Until ${enDays(days)} after`,
    album: 'Album kept',
    albumPeriod: (days: number) => `${enDays(days)} after the event`,
    themes: 'Themes',
    photoStyles: 'Photo styles',
    printed: (count: number) =>
      count === 1 ? '1 printed invitation' : `${count} printed invitations`,
    compare: 'Compare packages',
    price: 'Price',
    printedInvitations: 'Printed invitations',
    none: 'None',
    storage: 'Storage limit',
    storageLimit: (gb: number) => `${gb} GB of photo storage`,
    addonsTitle: 'Add-ons',
    addonsBody: 'Add these to any package. We confirm availability for your date.',
    eachUpTo: (quantity: number) => `each, up to ${quantity}`,
    chooseOne: 'Choose one',
    features: {
      invitation: 'Digital invitation',
      qr: 'QR code',
      camera: 'Guest camera',
      gallery_upload: 'Photos from the phone gallery',
      wishes: 'Guest wishes',
      guest_album: 'Personal album for each guest',
    } satisfies Record<AdvertisedFeature, string>,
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
          'Straight from the guest’s browser to your album. There is no fixed number of photos per guest. All photos together share the storage of your package.',
      },
      {
        question: 'Who can see the wedding album?',
        answer:
          'Only the two of you. Guests see the photos they shared themselves, never other guests’ photos.',
      },
      {
        question: 'How long are photos stored?',
        answer:
          'For the album period of your package, counted from the event date. After that, the album is no longer available.',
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
    body: 'A digital invitation, a camera for every guest and one private album.',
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
    titleEnd: 'ke album bersama',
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
      { title: 'Imbas kembali', body: 'Lihat gambar setiap tetamu dan baca ucapan mereka.' },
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
      {
        title: 'Gaya gambar',
        body: 'Gaya perkahwinan untuk dipilih sebelum muat naik, mengikut pakej anda.',
      },
      { title: 'Album perkahwinan', body: 'Setiap gambar tetamu dalam satu album peribadi.' },
      { title: 'Ucapan tetamu', body: 'Doa dan pesanan bertulis, disimpan bersama gambar.' },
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
    title: 'Pilih pakej anda',
    body: 'Setiap harga adalah untuk satu majlis, sama ada nikah, sanding atau tandang. Hantar mesej dengan tarikh anda dan kami akan membantu anda memilih.',
    whatsapp: 'Tanya melalui WhatsApp',
    whatsappMessage:
      'Hai Dua Dara, saya ingin bertanya tentang Vowed untuk majlis perkahwinan kami.',
    whatsappUnavailable:
      'WhatsApp kami tidak tersedia buat masa ini. Sila semak semula tidak lama lagi.',
    packageMessage: (name) => `Hai Dua Dara, saya ingin bertanya tentang pakej ${name} Vowed.`,
    ask: (name) => `Tanya tentang ${name}`,
    sample: 'Contoh pakej',
    loading: 'Memuatkan pakej…',
    failed: 'Pakej tidak dapat dimuatkan. Semak sambungan anda dan cuba lagi.',
    retry: 'Cuba lagi',
    empty: 'Tiada pakej disenaraikan buat masa ini. Sila tanya kami.',
    badges: { recommended: 'Disyorkan', popular: 'Popular' },
    perEvent: 'setiap majlis',
    normalPrice: (price) => `Harga biasa ${price}`,
    uploads: 'Tetamu boleh berkongsi',
    uploadPeriod: (days) => (days === 0 ? 'Pada hari majlis' : `Hingga ${days} hari selepas`),
    album: 'Album disimpan',
    albumPeriod: (days) => `${days} hari selepas majlis`,
    themes: 'Tema',
    photoStyles: 'Gaya gambar',
    printed: (count) => `${count} jemputan bercetak`,
    compare: 'Bandingkan pakej',
    price: 'Harga',
    printedInvitations: 'Jemputan bercetak',
    none: 'Tiada',
    storage: 'Had storan',
    storageLimit: (gb) => `Storan gambar ${gb} GB`,
    addonsTitle: 'Perkhidmatan tambahan',
    addonsBody:
      'Boleh ditambah pada mana-mana pakej. Kami akan mengesahkan ketersediaan untuk tarikh anda.',
    eachUpTo: (quantity) => `seunit, hingga ${quantity}`,
    chooseOne: 'Pilih satu',
    features: {
      invitation: 'Jemputan digital',
      qr: 'Kod QR',
      camera: 'Kamera tetamu',
      gallery_upload: 'Gambar dari galeri telefon',
      wishes: 'Ucapan tetamu',
      guest_album: 'Album peribadi setiap tetamu',
    },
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
          'Terus dari pelayar tetamu ke album anda. Tiada had tetap bilangan gambar bagi setiap tetamu. Semua gambar berkongsi storan pakej anda.',
      },
      {
        question: 'Siapa boleh melihat album perkahwinan?',
        answer:
          'Hanya anda berdua. Tetamu hanya melihat gambar yang mereka kongsi sendiri, bukan gambar tetamu lain.',
      },
      {
        question: 'Berapa lama gambar disimpan?',
        answer:
          'Sepanjang tempoh album dalam pakej anda, dikira dari tarikh majlis. Selepas itu, album tidak lagi tersedia.',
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
    body: 'Jemputan digital, kamera untuk setiap tetamu dan satu album peribadi.',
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
