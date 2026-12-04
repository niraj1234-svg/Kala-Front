/**
 * KALA BRAND VIDEOS REGISTRY — PHASE 9
 *
 * Central configuration for brand, collection, and craftsmanship film experiences.
 *
 * OWNER INSTRUCTIONS:
 * - To activate video streaming, place your optimized MP4 / WebM video files into
 *   `client/public/videos/` and set the `src` field below to `/videos/your-film.mp4`.
 * - You may also provide a direct Cloudflare Stream, AWS CloudFront, or R2 CDN URL.
 * - When `src` is undefined or unavailable, the player gracefully renders the luxury
 *   cinematic poster preview with ambient styling, interactive badges, and film metadata.
 */

export interface BrandVideoData {
  id: string
  src?: string // Video URL or public path (e.g. '/videos/kala-craft-film.mp4')
  poster: string // High-definition poster image from existing KALA assets
  eyebrow: string
  title: string
  subtitle?: string
  description: string
  divisionBadge: string
  durationLabel: string
  aspectRatio?: '16/9' | '21/9' | '4/3'
  tags: string[]
  detailsBullets?: string[]
}

export const BRAND_VIDEOS: Record<string, BrandVideoData> = {
  // 1. Homepage Craftsmanship Film
  homepageCraftFilm: {
    id: 'homepage-craft-film',
    src: undefined, // Owner can populate e.g. '/videos/kala-craftsmanship.mp4'
    poster: '/home/statement-banner.jpg',
    eyebrow: 'KALA CRAFTSMANSHIP FILM',
    title: 'CRAFTED WITH INTENTION',
    subtitle: 'Discipline, Thread & Living Heritage',
    description:
      'An intimate perspective inside our textile atelier. Witness high-density precision embroidery, hand zardozi detailing, and heavyweight combed cotton shaped by generations of Indian artisan mastery.',
    divisionBadge: 'ATELIER FILM',
    durationLabel: '02:15 · 4K UHD',
    aspectRatio: '16/9',
    tags: ['Zardozi Needlework', '220 GSM Cotton', 'Cultural Narratives', 'Precision Craft'],
    detailsBullets: [
      'Industrial multi-needle framing creating razor-sharp typography and metallic accents',
      'Artisanal hand embroidery preserving regional heritage motifs',
      'Pre-shrunk, bio-washed combed cotton engineered for structural longevity',
    ],
  },

  // 2. KALA Atelier Collection Film (Shop Page)
  atelierCollectionFilm: {
    id: 'atelier-collection-film',
    src: undefined,
    poster: '/home/hero-banner.jpg',
    eyebrow: 'KALA ATELIER COLLECTION FILM',
    title: 'THE ATELIER IN MOTION',
    subtitle: 'Architectural Silhouettes & Living Cultural Narratives',
    description:
      'Experience the four signature oversized heritage tees—Rani Ki Vav, Kathakali, Ellora Caves, and Theyyam—in dynamic visual motion. Demonstrating relaxed architectural drape, tactile chest prints, and expressive back panels.',
    divisionBadge: 'COLLECTION FILM',
    durationLabel: '01:45 · 4K UHD',
    aspectRatio: '16/9',
    tags: ['Rani Ki Vav', 'Kathakali', 'Ellora Caves', 'Theyyam'],
    detailsBullets: [
      '240 GSM heavy combed cotton drape in fluid 360-degree motion',
      'High-definition graphic translations of sacred Indian architecture',
      'Lyra-ribbed collar and dropped shoulder streetwear silhouette',
    ],
  },

  // 3. KALA Custom Visual Process Film (Custom Apparel Page)
  customProcessFilm: {
    id: 'custom-process-film',
    src: undefined,
    poster: '/home/custom-apparel.jpg',
    eyebrow: 'KALA CUSTOM APPAREL FILM',
    title: 'PRECISION AT SCALE',
    subtitle: 'From Thread Conception to Enterprise Fulfillment',
    description:
      'Step inside our high-volume production facilities. From automated screen-print tables and multi-head embroidery stations to strict quality inspection and nationwide logistics for corporates, colleges, and teams.',
    divisionBadge: 'PROCESS FILM',
    durationLabel: '02:30 · 4K UHD',
    aspectRatio: '16/9',
    tags: ['Screen Printing', 'DTF Technique', 'Corporate Uniforming', 'Tiered MOQ'],
    detailsBullets: [
      'Automated textile printing ensuring zero ink bleed and Pantone color fidelity',
      'Batch-consistent fabric sourcing from verified Indian textile mills',
      'Standard MOQ 25 pieces with insured pan-India delivery',
    ],
  },

  // 4. KALA Bespoke Craftsmanship Film (Bespoke Page)
  bespokeConsultationFilm: {
    id: 'bespoke-consultation-film',
    src: undefined,
    poster: '/custom-apparel/kala-editorial-tee.jpg',
    eyebrow: 'KALA BESPOKE PRIVATE ATELIER',
    title: 'THE PRIVATE ATELIER',
    subtitle: 'One-to-One Collaborative Haute Streetwear',
    description:
      'A private consultative journey that transforms personal narrative and abstract inspirations into singular, made-to-order garments. Direct collaboration with our senior couturiers and textile artists.',
    divisionBadge: 'PRIVATE COMMISSIONS',
    durationLabel: '01:50 · 4K UHD',
    aspectRatio: '16/9',
    tags: ['1-on-1 Consultation', 'Custom Heraldry', 'Metallic Thread', 'Singular Pieces'],
    detailsBullets: [
      'Private conceptual consultation exploring silhouette, drape, and graphic scale',
      'Custom needlework proofs and artisanal embroidery swatches before crafting',
      'Sealed in museum-grade packaging with numbered certificate of authenticity',
    ],
  },
}
