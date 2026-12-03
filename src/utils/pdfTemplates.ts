import { jsPDF } from 'jspdf';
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
    tagline: 'Obsidian poster with #25F4EE cyan & #FE2C55 rose accents',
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
];

export const SENTIMENT_PDF_TEMPLATES: PdfTemplateOption<SentimentPdfTemplateId>[] = [
  {
    id: 'tiktok_pulse',
    name: 'TikTok Pulse Executive',
    tagline: 'Obsidian header, cyan & rose highlights, full KPI cards',
    previewBg: '#0B0B0F',
    previewText: '#FFFFFF',
    accentA: '#25F4EE',
    accentB: '#FE2C55',
  },
  {
    id: 'nairobi_biashara',
    name: 'Biashara Client Brief',
    tagline: 'Client-ready emerald & slate consulting audit format',
    previewBg: '#FFFFFF',
    previewText: '#064E3B',
    accentA: '#047857',
    accentB: '#0F172A',
  },
  {
    id: 'minimal_ledger',
    name: 'Compact Print Sheet',
    tagline: 'High-density clean monochrome report for quick sharing',
    previewBg: '#F8FAFC',
    previewText: '#0F172A',
    accentA: '#334155',
    accentB: '#64748B',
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

  const isDark = templateId === 'tiktok_poster';
  const isSerif = templateId === 'nairobi_editorial' || templateId === 'swahili_shairi';
  const fontFamily = isSerif ? 'times' : 'helvetica';

  const bg: RGB =
    templateId === 'tiktok_poster'
      ? [11, 11, 15]
      : templateId === 'nairobi_editorial'
      ? [250, 248, 245]
      : templateId === 'swahili_shairi'
      ? [255, 253, 247]
      : [255, 255, 255];

  const primaryText: RGB = isDark
    ? [248, 250, 252]
    : templateId === 'swahili_shairi'
    ? [6, 78, 59]
    : [15, 23, 42];

  const mutedText: RGB = isDark ? [148, 163, 184] : [100, 116, 139];
  const accentA: RGB =
    templateId === 'tiktok_poster'
      ? [37, 244, 238]
      : templateId === 'swahili_shairi'
      ? [4, 120, 87]
      : [254, 44, 85];
  const accentB: RGB =
    templateId === 'tiktok_poster'
      ? [254, 44, 85]
      : templateId === 'swahili_shairi'
      ? [180, 83, 9]
      : [15, 23, 42];

  const paintPageFrame = () => {
    doc.setFillColor(...bg);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    if (templateId === 'tiktok_poster') {
      doc.setFillColor(...accentA);
      doc.rect(0, 0, pageWidth / 2, 6, 'F');
      doc.setFillColor(...accentB);
      doc.rect(pageWidth / 2, 0, pageWidth / 2, 6, 'F');
    } else if (templateId === 'swahili_shairi') {
      doc.setDrawColor(...accentA);
      doc.setLineWidth(1.5);
      doc.rect(22, 22, pageWidth - 44, pageHeight - 44);
      doc.setDrawColor(...accentB);
      doc.setLineWidth(0.6);
      doc.rect(28, 28, pageWidth - 56, pageHeight - 56);
    } else if (templateId === 'nairobi_editorial') {
      doc.setFillColor(...accentA);
      doc.rect(margin, 36, 56, 3, 'F');
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(1);
      doc.line(margin, 44, pageWidth - margin, 44);
    }
  };

  paintPageFrame();
  let y = templateId === 'tiktok_poster' ? 58 : 64;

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
  doc.setTextColor(...accentA);
  const kindText =
    lyrics.format === 'song_lyrics' ? 'MAONI PULSE · SONG LYRICS' : 'MAONI PULSE · SHORT POEM';
  doc.text(
    cleanPdfText(`${kindText} · ${lyrics.style} · ${lyrics.tempoOrMood}`).toUpperCase(),
    margin,
    y
  );
  y += 22;

  // Title
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...primaryText);
  const titleLines = doc.splitTextToSize(cleanPdfText(lyrics.title || 'Maoni Freestyle'), contentWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 26 + 4;

  if (sourceLabel) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...mutedText);
    doc.text(cleanPdfText(`Inspired by: ${sourceLabel}`), margin, y);
    y += 18;
  }

  // Hook / Refrain Card
  const hookLines = doc.splitTextToSize(
    cleanPdfText(lyrics.hookOrRefrain),
    contentWidth - 28
  );
  const hookHeight = Math.max(48, hookLines.length * 16 + 34);
  ensureSpace(hookHeight + 16);

  const cardBg: RGB = isDark
    ? [24, 24, 32]
    : templateId === 'swahili_shairi'
    ? [240, 253, 244]
    : [248, 250, 252];
  doc.setFillColor(...cardBg);
  doc.roundedRect(margin, y, contentWidth, hookHeight, 6, 6, 'F');
  doc.setFillColor(...accentB);
  doc.rect(margin, y, 4, hookHeight, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...accentB);
  doc.text('HOOK / REFRAIN', margin + 14, y + 18);

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...primaryText);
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
    doc.setTextColor(...accentA);
    doc.text(cleanPdfText(`[${stanza.label || 'VERSE'}]`).toUpperCase(), margin, y);
    y += 16;

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(11);
    doc.setTextColor(...primaryText);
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
    doc.setDrawColor(...mutedText);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageWidth - margin, y);
    y += 18;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...primaryText);
    doc.text('REAL TIKTOK COMMENTER SHOUTOUTS', margin, y);
    y += 16;

    for (const c of callouts) {
      const quote = doc.splitTextToSize(
        cleanPdfText(`@${c.user}: "${c.comment}" -> ${c.howUsed}`),
        contentWidth
      );
      ensureSpace(quote.length * 13 + 8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...mutedText);
      doc.text(quote, margin, y);
      y += quote.length * 13 + 6;
    }
  }

  // TikTok Part-2 Caption
  if (lyrics.tiktokCaption) {
    const capLines = doc.splitTextToSize(
      cleanPdfText(`Part-2 TikTok Caption: ${lyrics.tiktokCaption}`),
      contentWidth - 20
    );
    ensureSpace(capLines.length * 13 + 30);
    y += 6;
    doc.setFillColor(...cardBg);
    doc.roundedRect(margin, y, contentWidth, capLines.length * 13 + 20, 5, 5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...primaryText);
    doc.text(capLines, margin + 10, y + 16);
  }

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...mutedText);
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

  const primaryAccent: RGB =
    templateId === 'tiktok_pulse'
      ? [254, 44, 85]
      : templateId === 'nairobi_biashara'
      ? [4, 120, 87]
      : [30, 41, 59];

  const secondaryAccent: RGB =
    templateId === 'tiktok_pulse'
      ? [37, 244, 238]
      : templateId === 'nairobi_biashara'
      ? [15, 23, 42]
      : [100, 116, 139];

  // Header Banner
  if (templateId === 'tiktok_pulse') {
    doc.setFillColor(11, 11, 15);
    doc.rect(0, 0, pageWidth, 108, 'F');
    doc.setFillColor(...secondaryAccent);
    doc.rect(0, 0, pageWidth / 2, 5, 'F');
    doc.setFillColor(...primaryAccent);
    doc.rect(pageWidth / 2, 0, pageWidth / 2, 5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...secondaryAccent);
    doc.text('MAONI PULSE KENYA · EXECUTIVE SENTIMENT REPORT', margin, 34);

    doc.setFontSize(19);
    doc.setTextColor(255, 255, 255);
    doc.text(
      cleanPdfText(`Overall Sentiment: ${result.overallSentiment}`),
      margin,
      62
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(203, 213, 225);
    doc.text(
      cleanPdfText(
        `Source: ${sourceLabel || 'TikTok Thread'} · ${total} analyzed · ${new Date().toLocaleDateString('en-KE')}`
      ),
      margin,
      84
    );
  } else if (templateId === 'nairobi_biashara') {
    doc.setFillColor(6, 78, 59);
    doc.rect(0, 0, pageWidth, 98, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(167, 243, 208);
    doc.text('BIASHARA CLIENT BRIEF · KENYAN CONSUMER INSIGHTS', margin, 32);
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text(
      cleanPdfText(`Sentiment Audit: ${result.overallSentiment}`),
      margin,
      58
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(236, 253, 245);
    doc.text(
      cleanPdfText(
        `Thread: ${sourceLabel || 'TikTok Comments'} · ${total} comments · ${new Date().toLocaleDateString('en-KE')}`
      ),
      margin,
      78
    );
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text('Maoni Pulse — Kenyan Sentiment Summary', margin, 48);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      cleanPdfText(
        `${sourceLabel || 'TikTok Comments'} | Overall: ${result.overallSentiment} | ${total} comments | ${new Date().toLocaleDateString('en-KE')}`
      ),
      margin,
      66
    );
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, 78, pageWidth - margin, 78);
  }

  let y = templateId === 'minimal_ledger' ? 102 : 132;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      y = 48;
    }
  };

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
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...primaryAccent);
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

  // Actionable Recommendations
  if ((result.actionablePlan || []).length > 0) {
    ensureSpace(60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...primaryAccent);
    doc.text('ACTIONABLE NEXT STEPS', margin, y);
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

  // Buyer Intent Signals
  if ((result.buyerIntentSignals || []).length > 0) {
    ensureSpace(60);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...primaryAccent);
    doc.text('BUYER & COMMERCIAL INTENT SIGNALS', margin, y);
    y += 16;

    for (const sig of result.buyerIntentSignals) {
      const head = cleanPdfText(`${sig.category} (~${sig.countEstimate} mentions)`);
      const quote = (sig.sampleQuotes || [])[0]
        ? cleanPdfText(`Quote: "${sig.sampleQuotes[0]}"`)
        : '';
      const reply = cleanPdfText(`Reply: ${sig.suggestedReply}`);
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

  // Pain Points
  if ((result.painPoints || []).length > 0) {
    ensureSpace(50);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...primaryAccent);
    doc.text('PAIN POINTS & OBJECTIONS', margin, y);
    y += 16;

    for (const p of result.painPoints) {
      const lines = doc.splitTextToSize(
        cleanPdfText(`[${p.severity}] ${p.issue} — Evidence: "${p.evidence}"`),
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
