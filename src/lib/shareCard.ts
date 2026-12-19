import { formatChallengeLabel } from './daily';
import { getCountryFlag, getCountryName, normalizeCountryCode } from './countries';

export interface ShareCardData {
  day: string;
  challengeNumber: number;
  total: number;
  originality: number;
  clarity: number;
  punch: number;
  archetype: string;
  verdict: string;
  aiSlopProb: number;
  country: string;
  countryAvg: number | null;
  countrySubmissions: number;
  prompt?: string;
  essay?: string;
  elapsedSec?: number;
}

const WIDTH = 1200;
const HEIGHT = 675;

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function scoreColor(score: number): string {
  if (score >= 75) return '#16A34A';
  if (score >= 50) return '#2563EB';
  if (score > 0) return '#D97706';
  return '#DC2626';
}

function scoreSoftBg(score: number): string {
  if (score >= 75) return '#F0FDF4';
  if (score >= 50) return '#EFF6FF';
  if (score > 0) return '#FFFBEB';
  return '#FEF2F2';
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split(/\n+/);
  const allLines: string[] = [];

  for (let p = 0; p < paragraphs.length; p++) {
    const words = paragraphs[p].trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) allLines.push(current);
        current = word;
      }
    }
    if (current) allLines.push(current);

    if (p < paragraphs.length - 1) {
      allLines.push('');
    }
  }
  return allLines;
}

function wrapLinesClamped(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines = wrapLines(ctx, text, maxWidth);
  if (lines.length <= maxLines) return lines;
  const clamped = lines.slice(0, maxLines);
  let last = clamped[maxLines - 1] || '';
  while (last.length > 0 && ctx.measureText(`${last}...`).width > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  clamped[maxLines - 1] = `${last}...`;
  return clamped;
}

function fitEssayLayout(
  ctx: CanvasRenderingContext2D,
  essay: string,
  maxWidth: number,
  maxHeight: number
): { fontSize: number; lineHeight: number; lines: string[] } {
  const sizes = [28, 26, 24, 22, 20, 18.5, 17, 15.5, 14];
  for (const size of sizes) {
    const lineHeight = Math.round(size * 1.46);
    ctx.font = `400 ${size}px "Inter", -apple-system, sans-serif`;
    const lines = wrapLines(ctx, essay, maxWidth);
    if (lines.length * lineHeight <= maxHeight) {
      return { fontSize: size, lineHeight, lines };
    }
  }
  const fallbackSize = 13.5;
  const fallbackLineHeight = Math.round(fallbackSize * 1.42);
  ctx.font = `400 ${fallbackSize}px "Inter", -apple-system, sans-serif`;
  const maxLines = Math.max(1, Math.floor(maxHeight / fallbackLineHeight));
  return {
    fontSize: fallbackSize,
    lineHeight: fallbackLineHeight,
    lines: wrapLinesClamped(ctx, essay, maxWidth, maxLines),
  };
}

export async function renderShareCardToCanvas(
  canvas: HTMLCanvasElement,
  data: ShareCardData
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = scoreColor(data.total);
  const softBg = scoreSoftBg(data.total);
  const humanSignal = Math.round((1 - Math.max(0, Math.min(1, data.aiSlopProb))) * 100);
  const trimmedEssay = data.essay?.trim() || '';
  const hasEssay = trimmedEssay.length > 0;

  // Outer soft frame background
  ctx.fillStyle = '#F3F4F6';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Crisp inner white card
  const cardX = 24;
  const cardY = 24;
  const cardW = WIDTH - 48;
  const cardH = HEIGHT - 48;
  roundRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (!hasEssay) {
    // Fallback compact layout if older saved result has no essay text
    const leftX = 88;
    const rightX = WIDTH - 88;
    const contentW = rightX - leftX;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#111827';
    ctx.font = '700 30px "Inter", -apple-system, sans-serif';
    ctx.fillText(`StillSharp ${formatChallengeLabel(data.challengeNumber)}`, leftX, 108);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 22px "Inter", -apple-system, sans-serif';
    ctx.fillText(data.day, rightX, 106);

    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = '700 156px "Inter", -apple-system, sans-serif';
    const scoreStr = String(data.total);
    ctx.fillText(scoreStr, leftX - 4, 294);
    const scoreW = ctx.measureText(scoreStr).width;
    ctx.fillStyle = '#9CA3AF';
    ctx.font = '500 36px "Inter", -apple-system, sans-serif';
    ctx.fillText('/ 100', leftX + scoreW + 14, 282);

    ctx.font = '600 24px "Inter", -apple-system, sans-serif';
    const chipW = ctx.measureText(data.archetype).width + 44;
    const chipH = 54;
    const chipX = rightX - chipW;
    const chipY = 186;
    roundRect(ctx, chipX, chipY, chipW, chipH, 12);
    ctx.fillStyle = softBg;
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(data.archetype, chipX + chipW / 2, chipY + chipH / 2 + 1);

    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 22px "Inter", -apple-system, sans-serif';
    ctx.fillText(`${humanSignal}% human`, rightX, 282);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#111827';
    ctx.font = '500 34px "Inter", -apple-system, sans-serif';
    const vLines = wrapLinesClamped(ctx, `"${data.verdict}"`, contentW, 2);
    let vy = 374;
    for (const line of vLines) {
      ctx.fillText(line, leftX, vy);
      vy += 44;
    }

    const bars = [
      { label: 'Originality', value: data.originality, max: 35 },
      { label: 'Clarity', value: data.clarity, max: 35 },
      { label: 'Punch', value: data.punch, max: 30 },
    ];
    const gap = 36;
    const colW = (contentW - gap * 2) / 3;
    const barY = 478;
    bars.forEach((bar, i) => {
      const x = leftX + i * (colW + gap);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#6B7280';
      ctx.font = '500 20px "Inter", -apple-system, sans-serif';
      ctx.fillText(bar.label, x, barY);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#111827';
      ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${bar.value}/${bar.max}`, x + colW, barY);
      roundRect(ctx, x, barY + 14, colW, 10, 5);
      ctx.fillStyle = '#F3F4F6';
      ctx.fill();
      const ratio = Math.max(0, Math.min(1, bar.value / bar.max));
      if (ratio > 0) {
        roundRect(ctx, x, barY + 14, Math.max(10, colW * ratio), 10, 5);
        ctx.fillStyle = accent;
        ctx.fill();
      }
    });

    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX, 540);
    ctx.lineTo(rightX, 540);
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#2563EB';
    ctx.font = '600 24px "Inter", -apple-system, sans-serif';
    ctx.fillText('stillsharp.pages.dev', rightX, 592);
    return;
  }

  // ===== TWO-COLUMN X-READY ESSAY + SCORECARD LAYOUT =====
  const splitX = 790;
  const leftPad = 64;
  const leftMaxW = splitX - leftPad - 40;
  const rightX = splitX + 38;
  const rightEdge = cardX + cardW - 44;
  const rightW = rightEdge - rightX;

  // Tinted right-hand scorecard panel (clipped to card right rounded corners)
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.clip();
  ctx.fillStyle = '#FAFAFB';
  ctx.fillRect(splitX, cardY, cardW - (splitX - cardX), cardH);
  ctx.restore();

  // Vertical divider line
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(splitX, cardY + 28);
  ctx.lineTo(splitX, cardY + cardH - 28);
  ctx.stroke();

  // --- LEFT COLUMN: PROMPT + ACTUAL ESSAY ---
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Brand mark & issue number
  ctx.fillStyle = '#111827';
  ctx.font = '700 22px "Inter", -apple-system, sans-serif';
  ctx.fillText('StillSharp', leftPad, 78);
  const brandW = ctx.measureText('StillSharp').width;

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 17px "Inter", -apple-system, sans-serif';
  ctx.fillText(
    `${formatChallengeLabel(data.challengeNumber)}  •  40 words • 60s`,
    leftPad + brandW + 12,
    77
  );

  // Elapsed time badge on top-right of left column
  if (typeof data.elapsedSec === 'number' && data.elapsedSec > 0) {
    const timeLabel = `Written in ${formatDuration(data.elapsedSec)}`;
    ctx.font = '500 15px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6B7280';
    ctx.fillText(timeLabel, splitX - 40, 76);
  }

  // Prompt heading
  let cursorY = 118;
  if (data.prompt) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 17px "Inter", -apple-system, sans-serif';
    const promptLines = wrapLinesClamped(ctx, data.prompt, leftMaxW, 2);
    for (const line of promptLines) {
      ctx.fillText(line, leftPad, cursorY);
      cursorY += 24;
    }
    cursorY += 12;
  }

  // Subtle horizontal rule separating prompt and essay
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftPad, cursorY);
  ctx.lineTo(splitX - 40, cursorY);
  ctx.stroke();

  cursorY += 34;

  // Dynamic fitted essay body
  const footerLineY = 584;
  const maxEssayHeight = footerLineY - 26 - cursorY;
  const fitted = fitEssayLayout(ctx, trimmedEssay, leftMaxW, maxEssayHeight);

  // Subtle blue accent bar beside essay text
  const essayBlockHeight = Math.min(maxEssayHeight, fitted.lines.length * fitted.lineHeight);
  ctx.fillStyle = '#DBEAFE';
  ctx.fillRect(leftPad, cursorY - fitted.fontSize + 2, 4, Math.max(40, essayBlockHeight - 6));

  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = `400 ${fitted.fontSize}px "Inter", -apple-system, sans-serif`;
  let essayY = cursorY;
  for (const line of fitted.lines) {
    if (line === '') {
      essayY += Math.round(fitted.lineHeight * 0.65);
    } else {
      ctx.fillText(line, leftPad + 18, essayY);
      essayY += fitted.lineHeight;
    }
  }

  // Left footer: word count & country comparison
  const wordCount = trimmedEssay.split(/\s+/).filter(Boolean).length;
  ctx.strokeStyle = '#F3F4F6';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftPad, footerLineY - 18);
  ctx.lineTo(splitX - 40, footerLineY - 18);
  ctx.stroke();

  const normalizedCountry = normalizeCountryCode(data.country);
  let leftFooter = `${wordCount} words  ·  No AI  ·  No pasting`;
  if (normalizedCountry !== 'XX') {
    const name = getCountryName(normalizedCountry);
    const flag = getCountryFlag(normalizedCountry);
    if (data.countryAvg !== null) {
      const diff = data.total - data.countryAvg;
      const sign = diff >= 0 ? '+' : '';
      leftFooter = `${flag} ${name} avg ${data.countryAvg.toFixed(1)} (${sign}${diff.toFixed(1)})  ·  ${wordCount} words`;
    } else {
      leftFooter = `${flag} ${name}  ·  ${wordCount} words`;
    }
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#4B5563';
  ctx.font = '500 17px "Inter", -apple-system, sans-serif';
  ctx.fillText(leftFooter, leftPad, footerLineY + 18);

  // --- RIGHT COLUMN: SCORECARD ---
  // Score big numeral
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = '700 112px "Inter", -apple-system, sans-serif';
  const scoreStr = String(data.total);
  ctx.fillText(scoreStr, rightX - 4, 152);
  const scoreW = ctx.measureText(scoreStr).width;

  ctx.fillStyle = '#9CA3AF';
  ctx.font = '500 28px "Inter", -apple-system, sans-serif';
  ctx.fillText('/100', rightX + scoreW + 8, 142);

  // Archetype chip + Human %
  ctx.font = '600 17px "Inter", -apple-system, sans-serif';
  const archW = ctx.measureText(data.archetype).width + 28;
  const archH = 38;
  roundRect(ctx, rightX, 174, archW, archH, 10);
  ctx.fillStyle = softBg;
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.archetype, rightX + archW / 2, 174 + archH / 2 + 1);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#6B7280';
  ctx.font = '500 16px "Inter", -apple-system, sans-serif';
  ctx.fillText(`${humanSignal}% human signal`, rightX, 240);

  // Verdict
  ctx.fillStyle = '#111827';
  ctx.font = '600 21px "Inter", -apple-system, sans-serif';
  const verdictLines = wrapLinesClamped(ctx, `"${data.verdict}"`, rightW, 3);
  let verdictY = 286;
  for (const line of verdictLines) {
    ctx.fillText(line, rightX, verdictY);
    verdictY += 28;
  }

  // Three horizontal breakdown bars
  const bars = [
    { label: 'Originality', value: data.originality, max: 35 },
    { label: 'Clarity', value: data.clarity, max: 35 },
    { label: 'Punch', value: data.punch, max: 30 },
  ];
  let barY = 404;
  for (const bar of bars) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 16px "Inter", -apple-system, sans-serif';
    ctx.fillText(bar.label, rightX, barY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#111827';
    ctx.font = '600 16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${bar.value}/${bar.max}`, rightEdge, barY);

    roundRect(ctx, rightX, barY + 10, rightW, 9, 5);
    ctx.fillStyle = '#E5E7EB';
    ctx.fill();

    const ratio = Math.max(0, Math.min(1, bar.value / bar.max));
    if (ratio > 0) {
      roundRect(ctx, rightX, barY + 10, Math.max(9, rightW * ratio), 9, 5);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    barY += 48;
  }

  // CTA footer on right column
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B7280';
  ctx.font = '500 14px "Inter", -apple-system, sans-serif';
  ctx.fillText('Can you beat this in 60s?', rightX, footerLineY - 2);

  ctx.fillStyle = '#2563EB';
  ctx.font = '700 21px "Inter", -apple-system, sans-serif';
  ctx.fillText('stillsharp.pages.dev', rightX, footerLineY + 24);
}

export async function generateShareCardBlob(data: ShareCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  await renderShareCardToCanvas(canvas, data);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function getShareCardFilename(data: ShareCardData): string {
  return `stillsharp-${String(data.challengeNumber).padStart(2, '0')}-${data.total}.png`;
}

export async function downloadShareCard(data: ShareCardData): Promise<void> {
  const blob = await generateShareCardBlob(data);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = getShareCardFilename(data);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
