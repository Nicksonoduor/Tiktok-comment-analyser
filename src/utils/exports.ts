import type {
  CommentItem,
  LyricsResult,
  SentimentAnalysisResult,
} from '../types';

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCommentsCsv(comments: CommentItem[], slug = 'maoni_comments'): void {
  const header = ['Type', 'User', 'Text', 'Reply_Count', 'Likes'].join(',');
  const rows = comments.map((c) =>
    [
      escapeCsvCell(c.type),
      escapeCsvCell(c.user),
      escapeCsvCell(c.text),
      escapeCsvCell(c.replyCount),
      escapeCsvCell(c.likes ?? 0),
    ].join(',')
  );
  // UTF-8 BOM ensures Excel opens emojis and Kiswahili/Sheng cleanly
  const csv = '\uFEFF' + [header, ...rows].join('\n');
  triggerDownload(csv, `${slug}_${Date.now()}.csv`, 'text/csv;charset=utf-8;');
}

export function downloadJson(data: unknown, filename: string): void {
  triggerDownload(JSON.stringify(data, null, 2), filename, 'application/json;charset=utf-8;');
}

export function buildSentimentMarkdown(
  result: SentimentAnalysisResult,
  sourceLabel: string
): string {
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

  const lines: string[] = [
    `# Maoni Pulse — Kenyan Sentiment & Actionable Report`,
    `Source: ${sourceLabel}`,
    `Generated: ${new Date().toLocaleString('en-KE')}`,
    `Overall Sentiment: **${result.overallSentiment ?? 'Mixed'}**`,
    ``,
    `## Executive Summary`,
    result.executiveSummary ?? '',
    ``,
    `> Linguistic Note: ${result.confidenceNote ?? ''}`,
    ``,
    `## Sentiment Distribution (${total} analyzed comments)`,
    `- Positive: ${counts.positive ?? 0} (${pct(counts.positive ?? 0)}%)`,
    `- Neutral: ${counts.neutral ?? 0} (${pct(counts.neutral ?? 0)}%)`,
    `- Mixed / Sarcastic: ${counts.mixed ?? 0} (${pct(counts.mixed ?? 0)}%)`,
    `- Negative: ${counts.negative ?? 0} (${pct(counts.negative ?? 0)}%)`,
    ``,
    `## Language Mix (English / Kiswahili / Sheng)`,
    ...(result.languageBreakdown ?? []).map(
      (l) => `- **${l.language} (${l.sharePercent}%)**: ${l.note}`
    ),
    ``,
    `## Buyer & Commercial Intent Signals`,
    ...((result.buyerIntentSignals ?? []).length
      ? (result.buyerIntentSignals ?? []).flatMap((b) => [
          `### ${b.category} (~${b.countEstimate} mentions)`,
          `- Suggested Reply: ${b.suggestedReply}`,
          ...(b.sampleQuotes ?? []).map((q) => `  - "${q}"`),
          ``,
        ])
      : ['- No direct purchase inquiries detected in this thread.', '']),
    `## Top Themes`,
    ...(result.topThemes ?? []).flatMap((t) => [
      `### ${t.theme} (${t.sentiment}, ${t.mentions} mentions)`,
      `${t.insight}`,
      ...(t.sampleQuotes ?? []).map((q) => `- "${q}"`),
      ``,
    ]),
    `## Pain Points & Objections`,
    ...((result.painPoints ?? []).length
      ? (result.painPoints ?? []).map(
          (p) => `- **[${p.severity}] ${p.issue}**: ${p.evidence}`
        )
      : ['- No significant complaints detected.']),
    ``,
    `## Actionable Next Steps`,
    ...(result.actionablePlan ?? []).map(
      (a) => `${a.priority}. **${a.action}** — _Expected impact:_ ${a.impact}`
    ),
  ];

  return lines.join('\n');
}

export function downloadSentimentMarkdown(
  result: SentimentAnalysisResult,
  sourceLabel: string
): void {
  const md = buildSentimentMarkdown(result, sourceLabel);
  triggerDownload(md, `maoni_sentiment_report_${Date.now()}.md`, 'text/markdown;charset=utf-8;');
}

export function downloadSentimentWordDoc(
  result: SentimentAnalysisResult,
  sourceLabel: string
): void {
  const esc = (s: string) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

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

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Maoni Pulse Sentiment Report</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 780px; margin: 24px auto; }
  h1 { color: #14532d; border-bottom: 2px solid #16a34a; padding-bottom: 8px; }
  h2 { color: #1e293b; margin-top: 24px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 13px; }
  th { background: #f1f5f9; }
  .meta { color: #475569; font-size: 13px; }
</style>
</head>
<body>
  <h1>Maoni Pulse — Kenyan Sentiment &amp; Actionable Report</h1>
  <p class="meta">Source: ${esc(sourceLabel)} &middot; Overall Sentiment: <strong>${esc(result.overallSentiment ?? 'Mixed')}</strong> &middot; Generated ${esc(new Date().toLocaleString('en-KE'))}</p>
  <h2>Executive Summary</h2>
  <p>${esc(result.executiveSummary ?? '')}</p>
  <p><em>${esc(result.confidenceNote ?? '')}</em></p>
  <h2>Sentiment Breakdown (${total} comments)</h2>
  <table>
    <tr><th>Category</th><th>Count</th></tr>
    <tr><td>Positive</td><td>${counts.positive ?? 0}</td></tr>
    <tr><td>Neutral</td><td>${counts.neutral ?? 0}</td></tr>
    <tr><td>Mixed / Sarcastic</td><td>${counts.mixed ?? 0}</td></tr>
    <tr><td>Negative</td><td>${counts.negative ?? 0}</td></tr>
  </table>
  <h2>Buyer &amp; Commercial Intent</h2>
  <table>
    <tr><th>Category</th><th>Est. Mentions</th><th>Sample Quote</th><th>Suggested Action/Reply</th></tr>
    ${(result.buyerIntentSignals ?? [])
      .map(
        (b) =>
          `<tr><td>${esc(b.category)}</td><td>${b.countEstimate}</td><td>${esc(
            (b.sampleQuotes ?? [])[0] || ''
          )}</td><td>${esc(b.suggestedReply)}</td></tr>`
      )
      .join('')}
  </table>
  <h2>Actionable Recommendations</h2>
  <ol>
    ${(result.actionablePlan ?? [])
      .map(
        (a) =>
          `<li><strong>${esc(a.action)}</strong><br/>Impact: ${esc(a.impact)}</li>`
      )
      .join('')}
  </ol>
</body>
</html>`;

  triggerDownload(html, `maoni_sentiment_report_${Date.now()}.doc`, 'application/msword;charset=utf-8;');
}

export function downloadLyricsText(lyrics: LyricsResult, asMarkdown = false): void {
  const title = lyrics.title || 'Maoni Freestyle';
  const lines: string[] = [
    asMarkdown ? `# ${title}` : title.toUpperCase(),
    `${lyrics.format === 'song_lyrics' ? 'Song Lyrics' : 'Short Poem'} · ${lyrics.style ?? ''} · ${lyrics.tempoOrMood ?? ''}`,
    ``,
    asMarkdown ? `## Hook / Refrain` : `HOOK / REFRAIN:`,
    lyrics.hookOrRefrain ?? '',
    ``,
    ...(lyrics.stanzas ?? []).flatMap((s) => [
      asMarkdown ? `### ${s.label}` : `[${s.label}]`,
      ...(s.lines ?? []),
      ``,
    ]),
    asMarkdown ? `## TikTok Part-2 Caption` : `TIKTOK CAPTION:`,
    lyrics.tiktokCaption ?? '',
  ];
  const ext = asMarkdown ? 'md' : 'txt';
  const mime = asMarkdown ? 'text/markdown;charset=utf-8;' : 'text/plain;charset=utf-8;';
  triggerDownload(lines.join('\n'), `maoni_lyrics_${Date.now()}.${ext}`, mime);
}

// Parses CSV from Python Kivy app (Type,User,Text,Reply_Count) OR plain pasted comment lines
export function parseImportedComments(rawText: string): CommentItem[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  // Check if CSV header matches Type,User,Text or has commas in structured form
  const firstLower = lines[0].toLowerCase();
  const isCsv =
    firstLower.includes('user') && firstLower.includes('text') && lines[0].includes(',');

  if (isCsv) {
    const parsed: CommentItem[] = [];
    const headers = parseCsvRow(lines[0]).map((h) => h.trim().toLowerCase());
    const userIdx = headers.findIndex((h) => h.includes('user'));
    const textIdx = headers.findIndex((h) => h.includes('text') || h.includes('comment'));
    const typeIdx = headers.findIndex((h) => h.includes('type'));
    const replyIdx = headers.findIndex((h) => h.includes('reply'));

    for (let i = 1; i < lines.length; i++) {
      const cells = parseCsvRow(lines[i]);
      const text = (textIdx >= 0 ? cells[textIdx] : cells[2] || cells[0] || '').trim();
      if (!text) continue;
      parsed.push({
        id: `csv_${i}`,
        type: typeIdx >= 0 && cells[typeIdx]?.toLowerCase() === 'reply' ? 'Reply' : 'Comment',
        user: (userIdx >= 0 ? cells[userIdx] : cells[1] || `user_${i}`).trim() || `user_${i}`,
        text,
        replyCount: replyIdx >= 0 ? Number(cells[replyIdx] || 0) || 0 : 0,
      });
    }
    return parsed;
  }

  // Plain text lines ("@user: comment" or raw comment per line)
  return lines.map((line, idx) => {
    const colonMatch = line.match(/^@?([a-zA-Z0-9._]{2,30}):\s+(.+)$/);
    if (colonMatch) {
      return {
        id: `txt_${idx + 1}`,
        type: 'Comment',
        user: colonMatch[1],
        text: colonMatch[2].trim(),
        replyCount: 0,
      };
    }
    return {
      id: `txt_${idx + 1}`,
      type: 'Comment',
      user: `commenter_${idx + 1}`,
      text: line.trim(),
      replyCount: 0,
    };
  });
}

function parseCsvRow(row: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (inQuotes) {
      if (ch === '"' && row[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}
