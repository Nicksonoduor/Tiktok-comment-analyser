import type { CommentItem, PlanDefinition } from '../types';

export const POCHI_DETAILS = {
  number: '0116343338',
  recipient: 'NICKSON',
  method: 'M-Pesa Pochi La Biashara',
};

export const PRICING_PLANS: PlanDefinition[] = [
  {
    id: 'kumi_pack',
    name: '10 Bob Starter',
    audience: 'Quick single-post check or lyric drop',
    priceKes: 10,
    cadence: 'Pay-as-you-go token',
    limitsSummary: '5 cross-device token credits (KES 2/run)',
    tokenCredits: 5,
    validDays: null,
    highlights: [
      'Generates portable MP-XXXX-XXXX access token',
      '5 runs across Extractor, Sentiment & Lyrics',
      'Works on any phone or laptop you sign into',
      'Credits reduce by 1 only on successful runs',
    ],
  },
  {
    id: 'mtaa_pack',
    name: '25 Bob Biashara',
    audience: 'For TikTok sellers & content creators',
    priceKes: 25,
    cadence: 'Value token bundle',
    limitsSummary: '15 cross-device token credits (KES 1.67/run)',
    tokenCredits: 15,
    validDays: null,
    highlights: [
      'Portable MP-XXXX-XXXX token synced to your account',
      '15 runs across all 3 Kenyan studio tools',
      'Includes all PDF templates, Word, CSV & Markdown',
      'Credits never expire until fully used',
    ],
  },
  {
    id: 'daily_pro',
    name: '50 Bob Day Pass',
    audience: 'Max KES 50/day · Heavy campaign & agency work',
    priceKes: 50,
    cadence: '24-hour day token',
    limitsSummary: '50 cross-device token credits for 24h (KES 1/run)',
    tokenCredits: 50,
    validDays: 1,
    highlights: [
      '50 tool runs valid across devices for 24 hours',
      'Full Sheng, Kiswahili & buyer-intent extraction',
      'Multi-style PDF Lyric Posters & Biashara Reports',
      'Instant M-Pesa Pochi token unlock & ledger receipt',
    ],
  },
];

export const SAMPLE_KENYAN_COMMENTS: CommentItem[] = [
  { id: 'ke_1', type: 'Comment', user: 'kamau_drip', text: 'Hii design iko juu sana 🔥 mnapatikana wapi Nairobi CBD?', replyCount: 2, likes: 128, platform: 'sample' },
  { id: 'ke_1_r1', type: 'Reply', parentId: 'ke_1', parentUser: 'kamau_drip', user: 'vendor_cbd', text: 'Tuko Moi Avenue karibu na Bazaar Plaza, 2nd floor room 14!', replyCount: 0, likes: 34, platform: 'sample' },
  { id: 'ke_1_r2', type: 'Reply', parentId: 'ke_1', parentUser: 'kamau_drip', user: 'cate_nairobi', text: 'Nilienda hapo jana, direction iko accurate kabisa.', replyCount: 0, likes: 11, platform: 'sample' },
  { id: 'ke_2', type: 'Comment', user: 'shiko_m', text: 'Bei ni ngapi boss? Usiseme DM for price tafadhali 😭', replyCount: 3, likes: 312, platform: 'sample' },
  { id: 'ke_2_r1', type: 'Reply', parentId: 'ke_2', parentUser: 'shiko_m', user: 'moraa_ke', text: 'Bana! Transparency ya bei inasaidia sana sisi buyers 😂', replyCount: 0, likes: 74, platform: 'sample' },
  { id: 'ke_2_r2', type: 'Reply', parentId: 'ke_2', parentUser: 'shiko_m', user: 'vendor_cbd', text: 'KES 1,800 retail na KES 1,350 wholesale kuanzia pieces tano!', replyCount: 0, likes: 96, platform: 'sample' },
  { id: 'ke_2_r3', type: 'Reply', parentId: 'ke_2', parentUser: 'shiko_m', user: 'shiko_m', text: 'Hapo sawa sasa, nimekuja CBD saa saba!', replyCount: 0, likes: 21, platform: 'sample' },
  { id: 'ke_3', type: 'Comment', user: 'omondi_flex', text: 'Iko size 42 ama mnauza za wadosi tu 😂', replyCount: 1, likes: 54, platform: 'sample' },
  { id: 'ke_3_r1', type: 'Reply', parentId: 'ke_3', parentUser: 'omondi_flex', user: 'vendor_cbd', text: 'Size 38 hadi 45 zote ziko stock boss, karibu sana.', replyCount: 0, likes: 18, platform: 'sample' },
  { id: 'ke_4', type: 'Comment', user: 'njeri_bakes', text: 'Nilinunua kwenu last month na bado iko intact, kazi safi kabisa!', replyCount: 1, likes: 89, platform: 'sample' },
  { id: 'ke_5', type: 'Comment', user: 'kevo_westy', text: 'Mnadeliver Kisumu ama ni Nairobi pekee?', replyCount: 2, likes: 41, platform: 'sample' },
  { id: 'ke_5_r1', type: 'Reply', parentId: 'ke_5', parentUser: 'kevo_westy', user: 'vendor_cbd', text: 'Tunatuma Kisumu daily na EasyCoach au Wells Fargo, unapata next morning.', replyCount: 0, likes: 15, platform: 'sample' },
  { id: 'ke_6', type: 'Comment', user: 'fatma_mombasa', text: 'Jamani tuma number ya Pochi ama Till niorder mapema', replyCount: 1, likes: 73, platform: 'sample' },
  { id: 'ke_7', type: 'Comment', user: 'brayo_k', text: 'Hii ni moto lakini mbona delivery ya rider ilichelewa siku mbili jana?', replyCount: 2, likes: 62, platform: 'sample' },
  { id: 'ke_7_r1', type: 'Reply', parentId: 'ke_7', parentUser: 'brayo_k', user: 'vendor_cbd', text: 'Pole sana Brayo! Kulikuwa na mvua na jam Thika Road, tumetuma DM turekebishe.', replyCount: 0, likes: 19, platform: 'sample' },
  { id: 'ke_8', type: 'Comment', user: 'wambui_vibes', text: 'Wueh! Salary haijaingia na mnaanza kututesa hivi 💀🔥', replyCount: 0, likes: 194, platform: 'sample' },
  { id: 'ke_9', type: 'Comment', user: 'denno_254', text: 'Acha uongo hiyo leather sio original, nimeona pale Gikomba juzi', replyCount: 2, likes: 27, platform: 'sample' },
  { id: 'ke_9_r1', type: 'Reply', parentId: 'ke_9', parentUser: 'denno_254', user: 'njeri_bakes', text: 'Hapana bro, yangu nimetumia mwezi mzima na haijapasuka bado.', replyCount: 0, likes: 29, platform: 'sample' },
  { id: 'ke_10', type: 'Comment', user: 'amina_style', text: 'Quality inaonekana legit. Do you accept M-Pesa on delivery within Kilimani?', replyCount: 0, likes: 35, platform: 'sample' },
  { id: 'ke_11', type: 'Comment', user: 'tony_githurai', text: 'Umeweza bro! Hii soundtrack pia inabamba, song name?', replyCount: 0, likes: 48, platform: 'sample' },
  { id: 'ke_12', type: 'Comment', user: 'faith_nakuru', text: 'Naomba bei ya wholesale kama nachukua pieces kumi for my boutique in Nakuru', replyCount: 0, likes: 64, platform: 'sample' },
  { id: 'ke_13', type: 'Comment', user: 'mutua_tech', text: 'Mnatubeba ujinga na hizo prices za Westlands, shukisha hadi 1500 tupige sherehe', replyCount: 0, likes: 112, platform: 'sample' },
  { id: 'ke_14', type: 'Comment', user: 'linda_karen', text: 'Love the packaging! Just sent a DM on WhatsApp, check please.', replyCount: 0, likes: 19, platform: 'sample' },
  { id: 'ke_15', type: 'Comment', user: 'kiprop_eld', text: 'Eldoret delivery ni G4S ama Wells Fargo? Nataka mbili haraka.', replyCount: 0, likes: 29, platform: 'sample' },
  { id: 'ke_16', type: 'Comment', user: 'zainab_ke', text: 'Nani mwingine alikuja hapa juu ya video ya jana 😂 team early!', replyCount: 0, likes: 23, platform: 'sample' },
  { id: 'ke_17', type: 'Comment', user: 'macharia_biz', text: 'Weka pinned comment na location, bei, na namba ya M-Pesa. Customer service ni muhimu.', replyCount: 0, likes: 147, platform: 'sample' },
  { id: 'ke_18', type: 'Comment', user: 'stacy_rongai', text: 'Rongai tunafikiwa ama sisi ni diaspora? 😭', replyCount: 0, likes: 88, platform: 'sample' },
];

export const SAMPLE_MPESA_SMS =
  'UBK74X9M2P Confirmed. Ksh25.00 sent to NICKSON 0116343338 on 3/12/26 at 2:18 PM. New M-PESA balance is Ksh2,450.00. Transaction cost, Ksh0.00.';
