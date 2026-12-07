import type { SentimentSectionLabels } from '../types';

export type OrientationCategoryId =
  | 'overview'
  | 'business'
  | 'creators'
  | 'civic'
  | 'education'
  | 'lifestyle';

export interface ReportOrientationOption {
  id: string;
  category: OrientationCategoryId;
  categoryLabel: string;
  label: string;
  description: string;
  aiFocus: string;
  sectionLabels: SentimentSectionLabels;
}

export const ORIENTATION_CATEGORIES: Array<{
  id: OrientationCategoryId;
  label: string;
}> = [
  { id: 'overview', label: 'Overview & Core' },
  { id: 'business', label: 'Business & Sales' },
  { id: 'creators', label: 'Creators & Music' },
  { id: 'civic', label: 'News & Civic' },
  { id: 'education', label: 'Education & Tech' },
  { id: 'lifestyle', label: 'Culture & Lifestyle' },
];

export const REPORT_ORIENTATIONS: ReportOrientationOption[] = [
  // 1. Overview & Core (5)
  {
    id: 'general_overview',
    category: 'overview',
    categoryLabel: 'Overview & Core',
    label: 'General Thread Overview',
    description: 'Balanced, neutral summary of mood, key topics, and notable audience voices.',
    aiFocus:
      'Give a balanced, non-commercial general overview of what commenters are talking about, dominant moods, funny or standout reactions, and common questions.',
    sectionLabels: {
      signalsTitle: 'Key Audience Highlights & Questions',
      signalsSubtitle: 'Notable reactions, recurring questions, and viral moments in the thread',
      themesTitle: 'Main Conversation Themes',
      challengesTitle: 'Points of Confusion or Friction',
      planTitle: 'Key Takeaways & Follow-Up Ideas',
      planSubtitle: 'Practical ways to respond or build on this conversation',
      actionColumnLabel: 'Suggested Follow-Up',
    },
  },
  {
    id: 'deep_audience_pulse',
    category: 'overview',
    categoryLabel: 'Overview & Core',
    label: 'Deep Audience Pulse',
    description: 'Emotional undercurrents, unspoken attitudes, and community sentiment shifts.',
    aiFocus:
      'Analyze subtle emotional undercurrents, Kenyan sarcasm, empathy, skepticism, and loyalty shifts beneath surface comments.',
    sectionLabels: {
      signalsTitle: 'Emotional & Community Signals',
      signalsSubtitle: 'Strongest mood cues, shared feelings, and audience reactions',
      themesTitle: 'Dominant Sentiment Drivers',
      challengesTitle: 'Tension Points & Pushback',
      planTitle: 'Community Response Priorities',
      planSubtitle: 'Steps to connect authentically with what viewers actually feel',
      actionColumnLabel: 'Recommended Response',
    },
  },
  {
    id: 'debate_controversy',
    category: 'overview',
    categoryLabel: 'Overview & Core',
    label: 'Debate & Controversy Breakdown',
    description: 'Maps opposing sides, hot takes, and points of disagreement cleanly.',
    aiFocus:
      'Break down the main camps or sides arguing in the thread, core arguments for each view, flashpoints, and common ground.',
    sectionLabels: {
      signalsTitle: 'Major Viewpoints & Flashpoints',
      signalsSubtitle: 'Competing opinions and arguments driving replies',
      themesTitle: 'Core Debate Topics',
      challengesTitle: 'Heated Arguments & Friction Areas',
      planTitle: 'Balanced Moderation & Follow-Up',
      planSubtitle: 'How to clarify facts or frame a fair follow-up post',
      actionColumnLabel: 'Clarification Angle',
    },
  },
  {
    id: 'highlight_meme_recap',
    category: 'overview',
    categoryLabel: 'Overview & Core',
    label: 'Highlights, Jokes & Viral Moments',
    description: 'Captures funniest Sheng punchlines, memes, timestamps, and top banter.',
    aiFocus:
      'Spotlight humor, iconic Sheng/Swahili jokes, inside references, timestamp shoutouts, and the most replay-worthy audience banter.',
    sectionLabels: {
      signalsTitle: 'Top Viral Lines & Banter Categories',
      signalsSubtitle: 'Funniest jokes, inside references, and standout viewer quotes',
      themesTitle: 'Comedy & Replay Themes',
      challengesTitle: 'Jokes That Missed or Sparked Pushback',
      planTitle: 'Part-2 Content & Remix Ideas',
      planSubtitle: 'How to turn top comments into your next viral clip or stitch',
      actionColumnLabel: 'Creator Remix Move',
    },
  },
  {
    id: 'cross_platform_compare',
    category: 'overview',
    categoryLabel: 'Overview & Core',
    label: 'TikTok vs YouTube Comparison',
    description: 'Contrasts tone, depth, and slang differences across blended platforms.',
    aiFocus:
      'Compare how TikTok commenters react (fast slang, brevity, humor) versus YouTube commenters (longer thoughts, detailed feedback) when both are present.',
    sectionLabels: {
      signalsTitle: 'Cross-Platform Audience Signals',
      signalsSubtitle: 'How reactions and requests differ between platforms',
      themesTitle: 'Shared vs Platform-Specific Themes',
      challengesTitle: 'Platform-Specific Friction',
      planTitle: 'Cross-Platform Publishing Strategy',
      planSubtitle: 'Tailoring your next post for both short-form and long-form viewers',
      actionColumnLabel: 'Platform Tactic',
    },
  },

  // 2. Business & Sales (5)
  {
    id: 'business_sales',
    category: 'business',
    categoryLabel: 'Business & Sales',
    label: 'Brand Sales & Buyer Leads',
    description: 'Finds price inquiries, M-Pesa/delivery intent, objections, and conversion steps.',
    aiFocus:
      'Identify commercial buyer intent ("Bei ngapi?", location, delivery, Till/Pochi), purchase objections, and conversion-focused next steps.',
    sectionLabels: {
      signalsTitle: 'Buyer & Commercial Intent Signals',
      signalsSubtitle: 'High-intent questions on price, delivery, M-Pesa, and stock',
      themesTitle: 'Top Market & Product Themes',
      challengesTitle: 'Sales Objections & Drop-Off Friction',
      planTitle: 'Revenue & Conversion Action Plan',
      planSubtitle: 'Concrete moves prioritized by sales and customer trust impact',
      actionColumnLabel: 'Suggested Sales Reply',
    },
  },
  {
    id: 'customer_support',
    category: 'business',
    categoryLabel: 'Business & Sales',
    label: 'Customer Support & Delivery Issues',
    description: 'Surfaces complaints, delays, sizing confusion, and service recovery needs.',
    aiFocus:
      'Focus strictly on customer pain points, delayed parcels, unresponsive DMs, warranty questions, and practical service-recovery steps.',
    sectionLabels: {
      signalsTitle: 'Support Tickets & Service Inquiries',
      signalsSubtitle: 'Urgent customer questions needing resolution or clarity',
      themesTitle: 'Service Experience Themes',
      challengesTitle: 'Escalated Complaints & Bottlenecks',
      planTitle: 'Customer Care Recovery Plan',
      planSubtitle: 'Fixes to resolve complaints and protect customer retention',
      actionColumnLabel: 'Support Reply Template',
    },
  },
  {
    id: 'product_launch',
    category: 'business',
    categoryLabel: 'Business & Sales',
    label: 'Product Launch & Quality Review',
    description: 'First impressions, design praise, feature gaps, and early buyer doubts.',
    aiFocus:
      'Evaluate product-market fit from real viewer reactions: craftsmanship praise, requested variants, durability questions, and launch tweaks.',
    sectionLabels: {
      signalsTitle: 'Product Signals & Feature Requests',
      signalsSubtitle: 'What buyers love, question, or want added next',
      themesTitle: 'Product Reception Themes',
      challengesTitle: 'Quality Concerns & Missing Details',
      planTitle: 'Launch Iteration Roadmap',
      planSubtitle: 'Product and messaging refinements based on early feedback',
      actionColumnLabel: 'Product Team Note',
    },
  },
  {
    id: 'pricing_perception',
    category: 'business',
    categoryLabel: 'Business & Sales',
    label: 'Pricing & Value Perception',
    description: 'Tests whether buyers see KES pricing as fair, luxury, or overpriced.',
    aiFocus:
      'Examine how Kenyan viewers react to price ("bei ya wadosi", fair deal, payday jokes vs serious pushback) and perceived value.',
    sectionLabels: {
      signalsTitle: 'Pricing & Value Indicators',
      signalsSubtitle: 'Signals showing affordability, bargaining, or luxury positioning',
      themesTitle: 'Value & Affordability Themes',
      challengesTitle: 'Price Resistance & Trust Barriers',
      planTitle: 'Pricing & Offer Adjustments',
      planSubtitle: 'Bundling, payment plans, or value-proof messaging ideas',
      actionColumnLabel: 'Value Messaging Reply',
    },
  },
  {
    id: 'competitor_trust',
    category: 'business',
    categoryLabel: 'Business & Sales',
    label: 'Trust, Credibility & Scam Audit',
    description: 'Detects authenticity doubts, "wash wash" skepticism, and proof needs.',
    aiFocus:
      'Assess audience trust level, authenticity doubts, comparisons to alternatives, and what social proof removes skepticism.',
    sectionLabels: {
      signalsTitle: 'Trust & Credibility Cues',
      signalsSubtitle: 'Questions about legitimacy, guarantees, and past buyer proof',
      themesTitle: 'Reputation & Brand Trust Themes',
      challengesTitle: 'Skepticism & Red-Flag Perceptions',
      planTitle: 'Trust-Building Action Plan',
      planSubtitle: 'Proof assets, testimonials, and transparency upgrades',
      actionColumnLabel: 'Trust Reassurance Reply',
    },
  },

  // 3. Creators & Music (5)
  {
    id: 'music_reception',
    category: 'creators',
    categoryLabel: 'Creators & Music',
    label: 'Song & Music Video Reception',
    description: 'Tracks favorite bars, beat praise, replay value, and streaming demand.',
    aiFocus:
      'Evaluate audience reaction to vocals, beat/production, favorite lyrics, visuals, and requests for Spotify/YouTube/Apple Music links.',
    sectionLabels: {
      signalsTitle: 'Listener Requests & Standout Moments',
      signalsSubtitle: 'Favorite lyrics, beat praise, timestamps, and streaming inquiries',
      themesTitle: 'Musical & Visual Reception Themes',
      challengesTitle: 'Mix, Lyric, or Visual Critiques',
      planTitle: 'Release Promotion & Visual Next Steps',
      planSubtitle: 'Ways to ride fan momentum into streams and Part-2 clips',
      actionColumnLabel: 'Fan Engagement Idea',
    },
  },
  {
    id: 'artist_fanbase',
    category: 'creators',
    categoryLabel: 'Creators & Music',
    label: 'Artist & Fanbase Loyalty Pulse',
    description: 'Measures day-one support, nostalgia, tour hype, and community loyalty.',
    aiFocus:
      'Measure emotional connection between creator/artist and fans, regional shoutouts (Nairobi, Mombasa, Eldoret, diaspora), and merch/tour demand.',
    sectionLabels: {
      signalsTitle: 'Fan Loyalty & Community Cues',
      signalsSubtitle: 'Regional love, superfan signals, and merch or show requests',
      themesTitle: 'Fanbase Identity Themes',
      challengesTitle: 'Unmet Fan Expectations',
      planTitle: 'Fan Community Engagement Plan',
      planSubtitle: 'Moves to reward loyal supporters and deepen reach',
      actionColumnLabel: 'Fan Reply Idea',
    },
  },
  {
    id: 'comedy_skit',
    category: 'creators',
    categoryLabel: 'Creators & Music',
    label: 'Comedy, Skit & Entertainment Vibe',
    description: 'Spots punchlines that landed, character favorites, and sequel ideas.',
    aiFocus:
      'Analyze comedic timing reactions, recurring character popularity, quotable lines, and audience ideas for sequel skits.',
    sectionLabels: {
      signalsTitle: 'Top Punchlines & Character Buzz',
      signalsSubtitle: 'Moments viewers replayed, quoted, or asked to see continued',
      themesTitle: 'Humor & Storytelling Themes',
      challengesTitle: 'Pacing or Joke Friction',
      planTitle: 'Sequel & Skit Spin-Off Ideas',
      planSubtitle: 'Creative follow-ups drawn straight from audience banter',
      actionColumnLabel: 'Skit Spin-Off Angle',
    },
  },
  {
    id: 'podcast_interview',
    category: 'creators',
    categoryLabel: 'Creators & Music',
    label: 'Podcast & Interview Takeaways',
    description: 'Captures guest reception, hot quotes, and topics fans want next.',
    aiFocus:
      'Summarize how viewers judged the host and guest, standout quotes/timestamps, credibility reactions, and requested future guests.',
    sectionLabels: {
      signalsTitle: 'Guest Reactions & Topic Requests',
      signalsSubtitle: 'Timestamp takeaways, guest praise/critique, and next-guest ideas',
      themesTitle: 'Key Conversation Takeaways',
      challengesTitle: 'Disputed Claims & Interview Blindspots',
      planTitle: 'Editorial & Clip Strategy',
      planSubtitle: 'Short clips to cut and follow-up questions for future episodes',
      actionColumnLabel: 'Clip / Follow-Up Idea',
    },
  },
  {
    id: 'creator_collab',
    category: 'creators',
    categoryLabel: 'Creators & Music',
    label: 'Sponsor & Creator Collab Fit',
    description: 'Audits audience chemistry, organic alignment, and ad pushback.',
    aiFocus:
      'Assess whether the audience welcomed a creator collaboration or sponsored integration organically, or pushed back against forced promos.',
    sectionLabels: {
      signalsTitle: 'Partnership & Alignment Signals',
      signalsSubtitle: 'Audience reaction to chemistry, sponsors, or creator pairings',
      themesTitle: 'Audience Alignment Themes',
      challengesTitle: 'Ad Fatigue or Mismatch Signals',
      planTitle: 'Future Collaboration Strategy',
      planSubtitle: 'How to structure natural, high-trust creator partnerships',
      actionColumnLabel: 'Collab Note',
    },
  },

  // 4. News & Civic (5)
  {
    id: 'news_current_affairs',
    category: 'civic',
    categoryLabel: 'News & Civic',
    label: 'News & Current Affairs Reaction',
    description: 'Public mood, key worries, and headline angles people care about most.',
    aiFocus:
      'Analyze public reaction to a news story: emotional impact, primary concerns, fairness perceptions, and unanswered public questions.',
    sectionLabels: {
      signalsTitle: 'Public Questions & Key Reactions',
      signalsSubtitle: 'Dominant citizen concerns and headline takeaways from viewers',
      themesTitle: 'Public Discourse Themes',
      challengesTitle: 'Distrust, Grief, or Outrage Drivers',
      planTitle: 'Reporting & Follow-Up Angles',
      planSubtitle: 'Unanswered facts and stories the audience wants covered next',
      actionColumnLabel: 'Editorial Angle',
    },
  },
  {
    id: 'civic_governance',
    category: 'civic',
    categoryLabel: 'News & Civic',
    label: 'Civic Policy & Governance Pulse',
    description: 'Tracks citizen priorities, accountability demands, and policy sentiment.',
    aiFocus:
      'Capture civic sentiment around public services, taxes, county governance, youth issues, and accountability expectations fairly and neutrally.',
    sectionLabels: {
      signalsTitle: 'Citizen Priorities & Demands',
      signalsSubtitle: 'Key grievances, policy questions, and civic recommendations',
      themesTitle: 'Governance & Service Themes',
      challengesTitle: 'Institutional Trust & Pain Points',
      planTitle: 'Civic Summary & Engagement Steps',
      planSubtitle: 'Clear takeaways for townhalls, advocacy, or public communication',
      actionColumnLabel: 'Policy Focus Note',
    },
  },
  {
    id: 'community_mtaa',
    category: 'civic',
    categoryLabel: 'News & Civic',
    label: 'Neighborhood & Mtaa Discourse',
    description: 'Local estate chatter, street safety, matatu routes, and community pride.',
    aiFocus:
      'Extract hyper-local Kenyan estate/county context, everyday hustle experiences, neighborhood recommendations, and shared civic observations.',
    sectionLabels: {
      signalsTitle: 'Local Voices & Neighborhood Tips',
      signalsSubtitle: 'Ground-level sightings, estate insights, and local questions',
      themesTitle: 'Mtaa & Everyday Life Themes',
      challengesTitle: 'Local Hassles & Service Gaps',
      planTitle: 'Community Utility Takeaways',
      planSubtitle: 'Useful local roundups and follow-up posts for residents',
      actionColumnLabel: 'Community Note',
    },
  },
  {
    id: 'fact_check_rumors',
    category: 'civic',
    categoryLabel: 'News & Civic',
    label: 'Fact-Check & Misinformation Watch',
    description: 'Spots dubious claims, viral rumors, and what viewers doubt or verify.',
    aiFocus:
      'Identify unverified claims circulating in comments, skepticism patterns, and specific factual questions viewers need clarified with evidence.',
    sectionLabels: {
      signalsTitle: 'Claims & Fact-Check Questions',
      signalsSubtitle: 'Rumors, disputed assertions, and requests for source verification',
      themesTitle: 'Narrative & Information Patterns',
      challengesTitle: 'Misleading Claims & Confusion',
      planTitle: 'Verification & Clarification Steps',
      planSubtitle: 'Priority claims to verify and address with credible sources',
      actionColumnLabel: 'Fact-Check Priority',
    },
  },
  {
    id: 'sports_banter',
    category: 'civic',
    categoryLabel: 'News & Civic',
    label: 'Sports, Football & Match Banter',
    description: 'Tactics talk, player ratings, rivalry banter, and match-day hype.',
    aiFocus:
      'Capture match-day emotions, tactical debates, referee/player ratings, club rivalry banter, and standout moments fans are dissecting.',
    sectionLabels: {
      signalsTitle: 'Player Callouts & Match Moments',
      signalsSubtitle: 'Key plays, tactical debates, and heated fan predictions',
      themesTitle: 'Match & Season Narratives',
      challengesTitle: 'Frustrations & Tactical Weaknesses',
      planTitle: 'Post-Match Content & Debate Hooks',
      planSubtitle: 'Top talking points for match recaps and fan polls',
      actionColumnLabel: 'Fan Poll / Hook',
    },
  },

  // 5. Education & Tech (5)
  {
    id: 'tutorial_qa',
    category: 'education',
    categoryLabel: 'Education & Tech',
    label: 'Tutorial & How-To Q&A Summary',
    description: 'Pinpoints where learners got stuck and what step needs a follow-up.',
    aiFocus:
      'Extract learner questions, confusing steps, helpful tips shared by commenters, and topics for the next tutorial or FAQ.',
    sectionLabels: {
      signalsTitle: 'Learner Questions & Stuck Points',
      signalsSubtitle: 'Steps viewers asked about or clarified for one another',
      themesTitle: 'Learning Outcomes & Helpfulness',
      challengesTitle: 'Confusing Steps & Missing Context',
      planTitle: 'Next Lesson & FAQ Improvements',
      planSubtitle: 'Follow-up tutorials and pinned clarifications to help students',
      actionColumnLabel: 'Helpful Clarification',
    },
  },
  {
    id: 'tech_app_review',
    category: 'education',
    categoryLabel: 'Education & Tech',
    label: 'Tech, App & Gadget Critique',
    description: 'Captures bug reports, UX complaints, feature wishes, and spec comparisons.',
    aiFocus:
      'Identify UX friction, software bugs, device performance comparisons, M-Pesa/local integration requests, and power-user feedback.',
    sectionLabels: {
      signalsTitle: 'Feature Wishes & Technical Signals',
      signalsSubtitle: 'User requests, bug patterns, and hardware/app comparisons',
      themesTitle: 'Usability & Performance Themes',
      challengesTitle: 'Bugs, Lag & Adoption Blockers',
      planTitle: 'Engineering & Product Backlog',
      planSubtitle: 'High-impact fixes and walkthrough topics for users',
      actionColumnLabel: 'Technical Takeaway',
    },
  },
  {
    id: 'academic_research',
    category: 'education',
    categoryLabel: 'Education & Tech',
    label: 'Academic & Research Synthesis',
    description: 'Formal thematic coding of attitudes, discourse tone, and evidence.',
    aiFocus:
      'Provide a structured, objective qualitative synthesis suitable for research briefs: thematic codes, discourse tone, linguistic code-switching, and caveats.',
    sectionLabels: {
      signalsTitle: 'Coded Discourse Categories',
      signalsSubtitle: 'Primary thematic categories observed with illustrative quotations',
      themesTitle: 'Qualitative Coding Themes',
      challengesTitle: 'Methodological Caveats & Polarization',
      planTitle: 'Research Implications & Next Queries',
      planSubtitle: 'Hypotheses and follow-up inquiries grounded in the dataset',
      actionColumnLabel: 'Analytical Note',
    },
  },
  {
    id: 'career_hustle',
    category: 'education',
    categoryLabel: 'Education & Tech',
    label: 'Career, Finance & Hustle Advice',
    description: 'Tracks job/side-hustle struggles, realism checks, and actionable curiosity.',
    aiFocus:
      'Synthesize how Kenyan youth and professionals react to career, entrepreneurship, or personal-finance advice—hope vs realism gaps.',
    sectionLabels: {
      signalsTitle: 'Audience Aspirations & Reality Checks',
      signalsSubtitle: 'Questions about starting out, capital, skills, and credibility',
      themesTitle: 'Work & Hustle Themes',
      challengesTitle: 'Real-World Barriers & Skepticism',
      planTitle: 'Practical Follow-Up Guides',
      planSubtitle: 'Resource links, realistic breakdowns, and mentor Q&A topics',
      actionColumnLabel: 'Practical Tip',
    },
  },
  {
    id: 'event_livestream',
    category: 'education',
    categoryLabel: 'Education & Tech',
    label: 'Event, Concert & Livestream Recap',
    description: 'Post-event highlights, venue logistics, audio quality, and FOMO buzz.',
    aiFocus:
      'Review audience feedback on an event, festival, conference, or livestream: best moments, audio/logistics issues, and next-edition demand.',
    sectionLabels: {
      signalsTitle: 'Event Highlights & Logistics Signals',
      signalsSubtitle: 'Favorite sessions/sets, ticket talk, and attendance buzz',
      themesTitle: 'Overall Event Experience Themes',
      challengesTitle: 'Venue, Audio, or Queue Issues',
      planTitle: 'Next-Edition Organizing Checklist',
      planSubtitle: 'Improvements and recap assets for attendees and sponsors',
      actionColumnLabel: 'Organizer Action',
    },
  },

  // 6. Culture & Lifestyle (5)
  {
    id: 'faith_inspiration',
    category: 'lifestyle',
    categoryLabel: 'Culture & Lifestyle',
    label: 'Faith, Gospel & Moral Reflections',
    description: 'Gratitude, prayer requests, spiritual resonance, and thoughtful debates.',
    aiFocus:
      'Summarize spiritual encouragement, testimonies, thoughtful moral reflections, and respectful questions raised by the community.',
    sectionLabels: {
      signalsTitle: 'Testimonies, Prayers & Reflections',
      signalsSubtitle: 'Personal resonances and questions raised by the message',
      themesTitle: 'Core Spiritual & Moral Themes',
      challengesTitle: 'Doctrinal Questions or Disagreements',
      planTitle: 'Pastoral & Community Follow-Up',
      planSubtitle: 'Ways to encourage viewers and address questions thoughtfully',
      actionColumnLabel: 'Encouragement Note',
    },
  },
  {
    id: 'food_travel',
    category: 'lifestyle',
    categoryLabel: 'Culture & Lifestyle',
    label: 'Food, Recipes & Travel Vibes',
    description: 'Cravings, recipe swaps, restaurant spots, and budget travel tips.',
    aiFocus:
      'Capture culinary reactions, ingredient substitutions, hidden-gem Kenya travel questions, budget inquiries, and crowd-sourced spot tips.',
    sectionLabels: {
      signalsTitle: 'Recipe Swaps, Spots & Budget Queries',
      signalsSubtitle: 'Audience recommendations, cravings, and location questions',
      themesTitle: 'Taste, Vibe & Experience Themes',
      challengesTitle: 'Dietary, Hygiene, or Cost Concerns',
      planTitle: 'Next Guide & Recipe Follow-Ups',
      planSubtitle: 'Pinned ingredient lists, maps, or budget breakdowns',
      actionColumnLabel: 'Food/Travel Tip',
    },
  },
  {
    id: 'fashion_drip',
    category: 'lifestyle',
    categoryLabel: 'Culture & Lifestyle',
    label: 'Fashion, Beauty & Drip Critique',
    description: 'Fit checks, styling compliments, shade debates, and lookbook requests.',
    aiFocus:
      'Analyze style critiques, outfit/hair/beauty compliments, thrifting vs boutique talk, and where-to-find-it styling requests.',
    sectionLabels: {
      signalsTitle: 'Styling Requests & Fit Reactions',
      signalsSubtitle: 'Standout outfit praise, brand curiosity, and grooming questions',
      themesTitle: 'Style & Aesthetic Themes',
      challengesTitle: 'Critiques & Sizing/Shade Doubts',
      planTitle: 'Lookbook & Styling Follow-Ups',
      planSubtitle: 'Outfit breakdowns and creator styling content ideas',
      actionColumnLabel: 'Style Note',
    },
  },
  {
    id: 'fitness_wellness',
    category: 'lifestyle',
    categoryLabel: 'Culture & Lifestyle',
    label: 'Fitness, Health & Mindset Pulse',
    description: 'Workout motivation, routine questions, myth-busting, and wellness goals.',
    aiFocus:
      'Capture health, gym, mental wellness, and habit-building questions, realistic Kenyan diet notes, and motivational resonance.',
    sectionLabels: {
      signalsTitle: 'Routine Questions & Progress Shares',
      signalsSubtitle: 'Viewer goals, form/diet questions, and personal milestones',
      themesTitle: 'Wellness & Discipline Themes',
      challengesTitle: 'Myth Doubts & Consistency Struggles',
      planTitle: 'Guidance & Beginner-Friendly Steps',
      planSubtitle: 'Clear routine recaps and safety caveats for followers',
      actionColumnLabel: 'Coach Note',
    },
  },
  {
    id: 'relationship_stories',
    category: 'lifestyle',
    categoryLabel: 'Culture & Lifestyle',
    label: 'Relationships & Life Story Reactions',
    description: 'Empathy, red-flag debates, advice consensus, and storytelling resonance.',
    aiFocus:
      'Analyze how commenters advise, empathize, tease, or debate red/green flags in personal stories, dating, or family discussions.',
    sectionLabels: {
      signalsTitle: 'Advice Consensus & Story Reactions',
      signalsSubtitle: 'Most common viewer advice, empathy cues, and debate splits',
      themesTitle: 'Emotional & Relationship Themes',
      challengesTitle: 'Divided Advice & Sensitive Flashpoints',
      planTitle: 'Story Follow-Up & Discussion Prompts',
      planSubtitle: 'Thoughtful Part-2 reflection points for the community',
      actionColumnLabel: 'Reflection Prompt',
    },
  },
];

export function getOrientationById(id?: string | null): ReportOrientationOption {
  const found = REPORT_ORIENTATIONS.find((item) => item.id === id);
  return found ?? REPORT_ORIENTATIONS[0];
}

export function getDefaultSectionLabels(
  orientationId?: string | null
): SentimentSectionLabels {
  return getOrientationById(orientationId).sectionLabels;
}
