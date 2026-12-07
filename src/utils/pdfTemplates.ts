import { jsPDF } from 'jspdf';
import { getDefaultSectionLabels, getOrientationById } from '../data/reportOrientations';
import type {
  LyricPdfTemplateId,
  LyricsResult,
  SentimentAnalysisResult,
  SentimentPdfTemplateId,
} from '../types';

export interface PdfTemplateOption<T extends string> {
  id: T;
  name: string;
  tagline: string;
  previewBg: string;
  previewText: string;
  accentA: string;
  accentB: string;
}

export const LYRIC_PDF_TEMPLATES: PdfTemplateOption<LyricPdfTemplateId>[] = [
  {
    id: 'tiktok_poster',
    name: 'TikTok Studio Dark',
    tagline: 'Obsidian poster with cyan & rose studio accents',
    previewBg: '#0B0B0F',
    previewText: '#F8FAFC',
    accentA: '#25F4EE',
    accentB: '#FE2C55',
  },
  {
    id: 'nairobi_editorial',
    name: 'Nairobi Editorial',
    tagline: 'Warm cream literary print with serif typography',
    previewBg: '#FAF8F5',
    previewText: '#111827',
    accentA: '#FE2C55',
    accentB: '#0F172A',
  },
  {
    id: 'swahili_shairi',
    name: 'Swahili Shairi Classic',
    tagline: 'Framed parchment manuscript in Kenyan heritage style',
    previewBg: '#FFFDF7',
    previewText: '#064E3B',
    accentA: '#047857',
    accentB: '#B45309',
  },
  {
    id: 'clean_studio',
    name: 'Recording Booth Sheet',
    tagline: 'Crisp high-contrast white sheet for studio vocals',
    previewBg: '#FFFFFF',
    previewText: '#0F172A',
    accentA: '#0F172A',
    accentB: '#FE2C55',
  },
  {
    id: 'vinyl_liner',
    name: 'Vinyl Liner Notes',
    tagline: 'Midnight sleeve aesthetic with warm gold serif type',
    previewBg: '#18181B',
    previewText: '#F4F4F5',
    accentA: '#EAB308',
    accentB: '#A1A1AA',
  },
  {
    id: 'matatu_zine',
    name: 'Matatu Zine Bold',
    tagline: 'Charcoal street-press look with amber & electric cyan',
    previewBg: '#1E293B',
    previewText: '#F8FAFC',
    accentA: '#F59E0B',
    accentB: '#22D3EE',
  },
  {
    id: 'acoustic_parchment',
    name: 'Acoustic Parchment',
    tagline: 'Soft linen paper with terracotta & espresso ink',
    previewBg: '#F5EFE6',
    previewText: '#292524',
    accentA: '#9A3412',
    accentB: '#78350F',
  },
  {
    id: 'spotlight_broadsheet',
    name: 'Spotlight Broadsheet',
    tagline: 'Newsprint double-rule column sheet with crimson trim',
    previewBg: '#F8FAFC',
    previewText: '#09090B',
    accentA: '#BE123C',
    accentB: '#1E293B',
  },
];

export const SENTIMENT_PDF_TEMPLATES: PdfTemplateOption<SentimentPdfTemplateId>[] = [
  {
    id: 'tiktok_pulse',
    name: 'TikTok Pulse Executive',
    tagline: 'Obsidian header, cyan & rose highlights, full KPI grid',
    previewBg: '#0B0B0F',
    previewText: '#FFFFFF',
    accentA: '#25F4EE',
    accentB: '#FE2C55',
  },
  {
    id: 'nairobi_biashara',
    name: 'Biashara Client Brief',
    tagline: 'Emerald & slate consulting brief for client handoff',
    previewBg: '#064E3B',
    previewText: '#FFFFFF',
    accentA: '#34D399',
    accentB: '#0F172A',
  },
  {
    id: 'minimal_ledger',
    name: 'Compact Print Sheet',
    tagline: 'High-density clean monochrome layout for fast printouts',
    previewBg: '#F8FAFC',
    previewText: '#0F172A',
    accentA: '#334155',
    accentB: '#64748B',
  },
  {
    id: 'broadsheet_editorial',
    name: 'Broadsheet Editorial',
    tagline: 'Ink-on-ivory serif headline sheet with crimson rule',
    previewBg: '#FAFAF9',
    previewText: '#09090B',
    accentA: '#BE123C',
    accentB: '#334155',
  },
  {
    id: 'research_monograph',
    name: 'Research & Policy Monograph',
    tagline: 'Deep navy masthead built for academic & policy teams',
    previewBg: '#0F172A',
    previewText: '#FFFFFF',
    accentA: '#0284C7',
    accentB: '#38BDF8',
  },
  {
    id: 'creator_cyan',
    name: 'Creator Studio Cyan',
    tagline: 'Dark creator deck with vibrant cyan & teal framing',
    previewBg: '#09090B',
    previewText: '#ECFEFF',
    accentA: '#06B6D4',
    accentB: '#14B8A6',
  },
  {
    id: 'civic_dispatch',
    name: 'Civic & Townhall Dispatch',
    tagline: 'Forest green & warm gold bulletin for public discourse',
    previewBg: '#14532D',
    previewText: '#FFFFFF',
    accentA: '#CA8A04',
    accentB: '#166534',
  },
  {
    id: 'warm_magazine',
    name: 'Warm Magazine Digest',
    tagline: 'Espresso banner & coral accents on warm stone stock',
    previewBg: '#292524',
    previewText: '#FAF5F0',
    accentA: '#E11D48',
    accentB: '#EA580C',
  },
];

// Sanitize emojis / unsupported glyphs so standard PDF fonts never render corrupted boxes
function cleanPdfText(input: string | undefined | null): string {
  if (!input) return '';
  return String(input)
    .replace(/[\u{1F525}]/gu, ' [fire]')
    .replace(/[\u{1F602}\u{1F923}]/gu, ' [haha]')
    .replace(/[\u{1F62D}]/gu, ' [sob]')
    .replace(/[\u{1F480}]/gu, ' [skull]')
    .replace(/[\u{2764}\u{1F9E1}\u{1F49B}\u{1F49A}\u{1F499}]/gu, ' <3')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\u00A0-\u00FF\n]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

type RGB = [number, number, number];

interface LyricPdfTheme {
  isDark: boolean;
  fontFamily: 'times' | 'helvetica';
  bg: RGB;
  cardBg: RGB;
  primaryText: RGB;
  mutedText: RGB;
  accentA: RGB;
  accentB: RGB;
}

function getLyricPdfTheme(templateId: LyricPdfTemplateId): LyricPdfTheme {
  switch (templateId) {
    case 'tiktok_poster':
      return {
        isDark: true,
        fontFamily: 'helvetica',
        bg: [11, 11, 15],
        cardBg: [24, 24, 32],
        primaryText: [248, 250, 252],
        mutedText: [148, 163, 184],
        accentA: [37, 244, 238],
        accentB: [254, 44, 85],
      };
    case 'nairobi_editorial':
      return {
        isDark: false,
        fontFamily: 'times',
        bg: [250, 248, 245],
        cardBg: [243, 239, 232],
        primaryText: [15, 23, 42],
        mutedText: [100, 116, 139],
        accentA: [254, 44, 85],
        accentB: [15, 23, 42],
      };
    case 'swahili_shairi':
      return {
        isDark: false,
        fontFamily: 'times',
        bg: [255, 253, 247],
        cardBg: [240, 253, 244],
        primaryText: [6, 78, 59],
        mutedText: [87, 107, 99],
        accentA: [4, 120, 87],
        accentB: [180, 83, 9],
      };
    case 'vinyl_liner':
      return {
        isDark: true,
        fontFamily: 'times',
        bg: [24, 24, 27],
        cardBg: [39, 39, 42],
        primaryText: [244, 244, 245],
        mutedText: [161, 161, 170],
        accentA: [234, 179, 8],
        accentB: [212, 212, 216],
      };
    case 'matatu_zine':
      return {
        isDark: true,
        fontFamily: 'helvetica',
        bg: [30, 41, 59],
        cardBg: [15, 23, 42],
        primaryText: [248, 250, 252],
        mutedText: [148, 163, 184],
        accentA: [245, 158, 11],
        accentB: [34, 211, 238],
      };
    case 'acoustic_parchment':
      return {
        isDark: false,
        fontFamily: 'times',
        bg: [245, 239, 230],
        cardBg: [237, 227, 212],
        primaryText: [41, 37, 36],
        mutedText: [120, 113, 108],
        accentA: [154, 52, 18],
        accentB: [120, 53, 15],
      };
    case 'spotlight_broadsheet':
      return {
        isDark: false,
        fontFamily: 'times',
        bg: [248, 250, 252],
        cardBg: [241, 245, 249],
        primaryText: [9, 9, 11],
        mutedText: [82, 82, 91],
        accentA: [190, 18, 60],
        accentB: [30, 41, 59],
      };
    case 'clean_studio':
    default:
      return {
        isDark: false,
        fontFamily: 'helvetica',
        bg: [255, 255, 255],
        cardBg: [248, 250, 252],
        primaryText: [15, 23, 42],
        mutedText: [100, 116, 139],
        accentA: [254, 44, 85],
        accentB: [15, 23, 42],
      };
  }
}

export function downloadLyricsPdf(
  lyrics: LyricsResult,
  templateId: LyricPdfTemplateId,
  sourceLabel = ''
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;
  const theme = getLyricPdfTheme(templateId);

  const paintPageFrame = () => {
    doc.setFillColor(...theme.bg);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    if (templateId === 'tiktok_poster' || templateId === 'matatu_zine') {
      doc.setFillColor(...theme.accentA);
      doc.rect(0, 0, pageWidth / 2, 6, 'F');
      doc.setFillColor(...theme.accentB);
      doc.rect(pageWidth / 2, 0, pageWidth / 2, 6, 'F');
    } else if (templateId === 'swahili_shairi' || templateId === 'acoustic_parchment') {
      doc.setDrawColor(...theme.accentA);
      doc.setLineWidth(1.5);
      doc.rect(22, 22, pageWidth - 44, pageHeight - 44);
      doc.setDrawColor(...theme.accentB);
      doc.setLineWidth(0.6);
      doc.rect(28, 28, pageWidth - 56, pageHeight - 56);
    } else if (templateId === 'vinyl_liner') {
      doc.setDrawColor(...theme.accentA);
      doc.setLineWidth(1);
      doc.rect(28, 28, pageWidth - 56, pageHeight - 56);
    } else if (templateId === 'spotlight_broadsheet') {
      doc.setDrawColor(...theme.accentA);
      doc.setLineWidth(2);
      doc.line(margin, 32, pageWidth - margin, 32);
      doc.setDrawColor(...theme.accentB);
      doc.setLineWidth(0.7);
      doc.line(margin, 36, pageWidth - margin, 36);
    } else if (templateId === 'nairobi_editorial') {
      doc.setFillColor(...theme.accentA);
      doc.rect(margin, 36, 56, 3, 'F');
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(1);
      doc.line(margin, 44, pageWidth - margin, 44);
    }
  };

  paintPageFrame();
  let y = theme.isDark ? 58 : 64;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 56) {
      doc.addPage();
      paintPageFrame();
      y = 56;
    }
  };

  // Kicker
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...theme.accentA);
  const kindText =
    lyrics.format === 'song_lyrics' ? 'MAONI PULSE · SONG LYRICS' : 'MAONI PULSE · SHORT POEM';
  const lengthLabel = lyrics.lengthPreset ? ` · ${lyrics.lengthPreset.toUpperCase()} LENGTH` : '';
  const langLabel = lyrics.outputLanguage ? ` · ${lyrics.outputLanguage.toUpperCase()}` : '';
  doc.text(
    cleanPdfText(`${kindText} · ${lyrics.style}${langLabel} · ${lyrics.tempoOrMood}${lengthLabel}`).toUpperCase(),
    margin,
    y
  );
  y += 22;

  // Title
  doc.setFont(theme.fontFamily, 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...theme.primaryText);
  const titleLines = doc.splitTextToSize(cleanPdfText(lyrics.title || 'Maoni Freestyle'), contentWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 26 + 4;

  const metaParts: string[] = [];
  if (lyrics.themeSummary && lyrics.themeSummary.trim()) {
    metaParts.push(lyrics.themeSummary.trim());
  }
  if (sourceLabel) metaParts.push(`Inspired by: ${sourceLabel}`);
  if (lyrics.userVibe && lyrics.userVibe.trim()) {
    metaParts.push(`Direction: ${lyrics.userVibe.trim()}`);
  }
  if (metaParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...theme.mutedText);
    const metaLines = doc.splitTextToSize(cleanPdfText(metaParts.join(' · ')), contentWidth);
    doc.text(metaLines, margin, y);
    y += metaLines.length * 13 + 8;
  }

  // Hook / Refrain Card
  const hookLines = doc.splitTextToSize(
    cleanPdfText(lyrics.hookOrRefrain),
    contentWidth - 28
  );
  const hookHeight = Math.max(48, hookLines.length * 16 + 34);
  ensureSpace(hookHeight + 16);

  doc.setFillColor(...theme.cardBg);
  doc.roundedRect(margin, y, contentWidth, hookHeight, 6, 6, 'F');
  doc.setFillColor(...theme.accentB);
  doc.rect(margin, y, 4, hookHeight, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...theme.accentB);
  doc.text('HOOK / REFRAIN', margin + 14, y + 18);

  doc.setFont(theme.fontFamily, 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...theme.primaryText);
  doc.text(hookLines, margin + 14, y + 36);
  y += hookHeight + 22;

  // Stanzas
  for (const stanza of lyrics.stanzas || []) {
    const cleanLines = (stanza.lines || []).flatMap((line) =>
      doc.splitTextToSize(cleanPdfText(line), contentWidth - 10)
    );
    const needed = 24 + cleanLines.length * 16 + 14;
    ensureSpace(needed);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...theme.accentA);
    doc.text(cleanPdfText(`[${stanza.label || 'VERSE'}]`).toUpperCase(), margin, y);
    y += 16;

    doc.setFont(theme.fontFamily, 'normal');
    doc.setFontSize(11);
    doc.setTextColor(...theme.primaryText);
    for (const line of cleanLines) {
      ensureSpace(18);
      doc.text(line, margin + 4, y);
      y += 16;
    }
    y += 12;
  }

  // Commenter Shoutouts
  const callouts = (lyrics.commentCallouts || []).slice(0, 4);
  if (callouts.length > 0) {
    ensureSpace(80);
    doc.setDrawColor(...theme.mutedText);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageWidth - margin, y);
    y += 18;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...theme.primaryText);
    doc.text('REAL AUDIENCE COMMENT SHOUTOUTS', margin, y);
    y += 16;

    for (const c of callouts) {
      const quote = doc.splitTextToSize(
        cleanPdfText(`@${c.user}: "${c.comment}" -> ${c.howUsed}`),
        contentWidth
      );
      ensureSpace(quote.length * 13 + 8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...theme.mutedText);
      doc.text(quote, margin, y);
      y += quote.length * 13 + 6;
    }
  }

  // Part-2 Social Caption
  if (lyrics.tiktokCaption) {
    const capLines = doc.splitTextToSize(
      cleanPdfText(`Part-2 Caption: ${lyrics.tiktokCaption}`),
      contentWidth - 20
    );
    ensureSpace(capLines.length * 13 + 30);
    y += 6;
    doc.setFillColor(...theme.cardBg);
    doc.roundedRect(margin, y, contentWidth, capLines.length * 13 + 20, 5, 5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...theme.primaryText);
    doc.text(capLines, margin + 10, y + 16);
  }

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...theme.mutedText);
    doc.text(
      `Maoni Pulse Kenya · Page ${p} of ${totalPages}`,
      margin,
      pageHeight - 28
    );
  }

  const slug = cleanPdfText(lyrics.title || 'maoni_lyrics')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 32);
  doc.save(`${slug}_${templateId}.pdf`);
}

interface SentimentPdfTheme {
  headerStyle: 'dark_split' | 'solid_banner' | 'light_rule';
  bannerBg: RGB;
  bannerText: RGB;
  kickerText: RGB;
  primaryAccent: RGB;
  secondaryAccent: RGB;
  fontFamily: 'helvetica' | 'times';
  kickerTitle: string;
}

function getSentimentPdfTheme(templateId: SentimentPdfTemplateId): SentimentPdfTheme {
  switch (templateId) {
    case 'tiktok_pulse':
      return {
        headerStyle: 'dark_split',
        bannerBg: [11, 11, 15],
        bannerText: [255, 255, 255],
        kickerText: [37, 244, 238],
        primaryAccent: [254, 44, 85],
        secondaryAccent: [37, 244, 238],
        fontFamily: 'helvetica',
        kickerTitle: 'MAONI PULSE KENYA · EXECUTIVE SENTIMENT REPORT',
      };
    case 'nairobi_biashara':
      return {
        headerStyle: 'solid_banner',
        bannerBg: [6, 78, 59],
        bannerText: [255, 255, 255],
        kickerText: [167, 243, 208],
        primaryAccent: [4, 120, 87],
        secondaryAccent: [15, 23, 42],
        fontFamily: 'helvetica',
        kickerTitle: 'BIASHARA CLIENT BRIEF · KENYAN AUDIENCE INSIGHTS',
      };
    case 'broadsheet_editorial':
      return {
        headerStyle: 'light_rule',
        bannerBg: [250, 250, 249],
        bannerText: [9, 9, 11],
        kickerText: [190, 18, 60],
        primaryAccent: [190, 18, 60],
        secondaryAccent: [51, 65, 85],
        fontFamily: 'times',
        kickerTitle: 'MAONI PULSE · EDITORIAL BRIEFING',
      };
    case 'research_monograph':
      return {
        headerStyle: 'solid_banner',
        bannerBg: [15, 23, 42],
        bannerText: [255, 255, 255],
        kickerText: [125, 211, 252],
        primaryAccent: [2, 132, 199],
        secondaryAccent: [51, 65, 85],
        fontFamily: 'times',
        kickerTitle: 'RESEARCH & POLICY MONOGRAPH · QUALITATIVE SYNTHESIS',
      };
    case 'creator_cyan':
      return {
        headerStyle: 'dark_split',
        bannerBg: [9, 9, 11],
        bannerText: [236, 254, 255],
        kickerText: [34, 211, 238],
        primaryAccent: [6, 182, 212],
        secondaryAccent: [20, 184, 166],
        fontFamily: 'helvetica',
        kickerTitle: 'CREATOR STUDIO DECK · AUDIENCE PULSE',
      };
    case 'civic_dispatch':
      return {
        headerStyle: 'solid_banner',
        bannerBg: [20, 83, 45],
        bannerText: [255, 255, 255],
        kickerText: [253, 224, 71],
        primaryAccent: [20, 83, 45],
        secondaryAccent: [202, 138, 4],
        fontFamily: 'helvetica',
        kickerTitle: 'CIVIC & TOWNHALL DISPATCH · PUBLIC SENTIMENT AUDIT',
      };
    case 'warm_magazine':
      return {
        headerStyle: 'solid_banner',
        bannerBg: [41, 37, 36],
        bannerText: [250, 245, 240],
        kickerText: [253, 164, 175],
        primaryAccent: [225, 29, 72],
        secondaryAccent: [234, 88, 12],
        fontFamily: 'times',
        kickerTitle: 'CULTURE & COMMUNITY DIGEST · AUDIENCE REPORT',
      };
    case 'minimal_ledger':
    default:
      return {
        headerStyle: 'light_rule',
        bannerBg: [248, 250, 252],
        bannerText: [15, 23, 42],
        kickerText: [100, 116, 139],
        primaryAccent: [30, 41, 59],
        secondaryAccent: [100, 116, 139],
        fontFamily: 'helvetica',
        kickerTitle: 'MAONI PULSE · COMPACT SENTIMENT SUMMARY',
      };
  }
}

export function downloadSentimentPdf(
  result: SentimentAnalysisResult,
  templateId: SentimentPdfTemplateId,
  sourceLabel = ''
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  const theme = getSentimentPdfTheme(templateId);

  const labels = result.sectionLabels ?? getDefaultSectionLabels(result.orientationId);
  const orientationTitle =
    result.orientationLabel || getOrientationById(result.orientationId).label;
  const lengthLabel = result.lengthPreset ? `${result.lengthPreset.toUpperCase()} BRIEF` : '';

  const counts = result.sentimentCounts ?? {
    positive: 0,
    neutral: 0,
    negative: 0,
    mixed: 0,
  };
  const total =
    (counts.positive ?? 0) +
    (counts.neutral ?? 0) +
    (counts.negative ?? 0) +
    (counts.mixed ?? 0);
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  const subMetaParts = [
    sourceLabel || 'Comment Thread',
    orientationTitle,
    lengthLabel,
    `${total} analyzed`,
    new Date().toLocaleDateString('en-KE'),
  ].filter(Boolean);

  if (theme.headerStyle === 'dark_split') {
    doc.setFillColor(...theme.bannerBg);
    doc.rect(0, 0, pageWidth, 112, 'F');
    doc.setFillColor(...theme.secondaryAccent);
    doc.rect(0, 0, pageWidth / 2, 5, 'F');
    doc.setFillColor(...theme.primaryAccent);
    doc.rect(pageWidth / 2, 0, pageWidth / 2, 5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...theme.kickerText);
    doc.text(cleanPdfText(theme.kickerTitle), margin, 32);

    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(18.5);
    doc.setTextColor(...theme.bannerText);
    doc.text(cleanPdfText(`Overall Sentiment: ${result.overallSentiment}`), margin, 58);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    const metaLines = doc.splitTextToSize(cleanPdfText(subMetaParts.join(' · ')), contentWidth);
    doc.text(metaLines, margin, 78);
  } else if (theme.headerStyle === 'solid_banner') {
    doc.setFillColor(...theme.bannerBg);
    doc.rect(0, 0, pageWidth, 108, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...theme.kickerText);
    doc.text(cleanPdfText(theme.kickerTitle), margin, 30);

    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(18);
    doc.setTextColor(...theme.bannerText);
    doc.text(cleanPdfText(`Sentiment Audit: ${result.overallSentiment}`), margin, 56);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(236, 240, 245);
    const metaLines = doc.splitTextToSize(cleanPdfText(subMetaParts.join(' · ')), contentWidth);
    doc.text(metaLines, margin, 76);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...theme.kickerText);
    doc.text(cleanPdfText(theme.kickerTitle), margin, 34);

    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...theme.bannerText);
    doc.text(cleanPdfText(`Maoni Pulse — ${result.overallSentiment} Sentiment`), margin, 56);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    const metaLines = doc.splitTextToSize(cleanPdfText(subMetaParts.join(' · ')), contentWidth);
    doc.text(metaLines, margin, 72);
    doc.setDrawColor(...theme.primaryAccent);
    doc.setLineWidth(templateId === 'broadsheet_editorial' ? 1.5 : 0.8);
    doc.line(margin, 86, pageWidth - margin, 86);
  }

  let y = theme.headerStyle === 'light_rule' ? 106 : 132;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      y = 48;
    }
  };

  if (result.userVibe && result.userVibe.trim()) {
    const vibeLines = doc.splitTextToSize(
      cleanPdfText(`Analysis Direction: ${result.userVibe.trim()}`),
      contentWidth - 16
    );
    const boxH = vibeLines.length * 12 + 16;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, boxH, 4, 4, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    doc.text(vibeLines, margin + 8, y + 14);
    y += boxH + 14;
  }

  // KPI Boxes
  const kpiGap = 10;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpis: Array<{ label: string; count: number; color: RGB }> = [
    { label: 'Positive', count: counts.positive ?? 0, color: [5, 150, 105] },
    { label: 'Neutral', count: counts.neutral ?? 0, color: [71, 85, 105] },
    { label: 'Mixed / Sheng', count: counts.mixed ?? 0, color: [217, 119, 6] },
    { label: 'Negative', count: counts.negative ?? 0, color: [225, 29, 72] },
  ];
  kpis.forEach((k, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, kpiW, 54, 5, 5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, x + 10, y + 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...k.color);
    doc.text(`${k.count} (${pct(k.count)}%)`, x + 10, y + 40);
  });
  y += 76;

  // Executive Summary
  doc.setFont(theme.fontFamily, 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...theme.primaryAccent);
  doc.text('EXECUTIVE SUMMARY', margin, y);
  y += 16;

  const summaryLines = doc.splitTextToSize(
    cleanPdfText(result.executiveSummary),
    contentWidth
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.text(summaryLines, margin, y);
  y += summaryLines.length * 14 + 10;

  if (result.confidenceNote) {
    const noteLines = doc.splitTextToSize(
      cleanPdfText(`Linguistic Note: ${result.confidenceNote}`),
      contentWidth
    );
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.8);
    doc.setTextColor(100, 116, 139);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 12 + 14;
  }

  // Action Plan (Adapted to Orientation)
  if ((result.actionablePlan || []).length > 0) {
    ensureSpace(60);
    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...theme.primaryAccent);
    doc.text(cleanPdfText(labels.planTitle).toUpperCase(), margin, y);
    y += 16;

    for (const step of result.actionablePlan) {
      const actionLines = doc.splitTextToSize(
        cleanPdfText(`${step.priority}. ${step.action}`),
        contentWidth - 10
      );
      const impactLines = doc.splitTextToSize(
        cleanPdfText(`Expected Impact: ${step.impact}`),
        contentWidth - 18
      );
      ensureSpace(actionLines.length * 13 + impactLines.length * 12 + 12);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(actionLines, margin, y);
      y += actionLines.length * 13 + 2;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(71, 85, 105);
      doc.text(impactLines, margin + 10, y);
      y += impactLines.length * 12 + 10;
    }
  }

  // Top Themes (Adapted to Orientation)
  if ((result.topThemes || []).length > 0) {
    ensureSpace(60);
    y += 4;
    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...theme.primaryAccent);
    doc.text(cleanPdfText(labels.themesTitle).toUpperCase(), margin, y);
    y += 16;

    for (const th of result.topThemes) {
      const head = cleanPdfText(`${th.theme} (${th.sentiment} · ${th.mentions} mentions)`);
      const insightLines = doc.splitTextToSize(cleanPdfText(th.insight), contentWidth - 12);
      ensureSpace(20 + insightLines.length * 12 + 10);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(head, margin, y);
      y += 14;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(71, 85, 105);
      doc.text(insightLines, margin + 8, y);
      y += insightLines.length * 12 + 8;
    }
  }

  // Key Signals (Adapted to Orientation)
  if ((result.buyerIntentSignals || []).length > 0) {
    ensureSpace(60);
    y += 6;
    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...theme.primaryAccent);
    doc.text(cleanPdfText(labels.signalsTitle).toUpperCase(), margin, y);
    y += 16;

    for (const sig of result.buyerIntentSignals) {
      const head = cleanPdfText(`${sig.category} (~${sig.countEstimate} mentions)`);
      const quote = (sig.sampleQuotes || [])[0]
        ? cleanPdfText(`Quote: "${sig.sampleQuotes[0]}"`)
        : '';
      const reply = cleanPdfText(`${labels.actionColumnLabel}: ${sig.suggestedReply}`);
      const quoteLines = quote ? doc.splitTextToSize(quote, contentWidth - 14) : [];
      const replyLines = doc.splitTextToSize(reply, contentWidth - 14);
      ensureSpace(22 + quoteLines.length * 12 + replyLines.length * 12 + 10);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(head, margin, y);
      y += 14;

      if (quoteLines.length > 0) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.8);
        doc.setTextColor(71, 85, 105);
        doc.text(quoteLines, margin + 8, y);
        y += quoteLines.length * 12 + 2;
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(6, 95, 70);
      doc.text(replyLines, margin + 8, y);
      y += replyLines.length * 12 + 10;
    }
  }

  // Challenges / Friction (Adapted to Orientation)
  if ((result.painPoints || []).length > 0) {
    ensureSpace(50);
    y += 4;
    doc.setFont(theme.fontFamily, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...theme.primaryAccent);
    doc.text(cleanPdfText(labels.challengesTitle).toUpperCase(), margin, y);
    y += 16;

    for (const p of result.painPoints) {
      const lines = doc.splitTextToSize(
        cleanPdfText(`[${p.severity}] ${p.issue} - Evidence: "${p.evidence}"`),
        contentWidth
      );
      ensureSpace(lines.length * 13 + 8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(lines, margin, y);
      y += lines.length * 13 + 6;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Maoni Pulse Kenya · Page ${p} of ${totalPages}`,
      margin,
      pageHeight - 24
    );
  }

  doc.save(`maoni_sentiment_${templateId}_${Date.now()}.pdf`);
}
