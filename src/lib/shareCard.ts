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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    if (lines.length === maxLines - 1 && ctx.measureText(current).width > maxWidth) {
      let trimmed = current;
      while (trimmed.length > 0 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      lines.push(`${trimmed}...`);
    } else {
      lines.push(current);
    }
  }
  return lines;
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

  // Crisp pure white canvas
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Subtle light border
  roundRect(ctx, 28, 28, WIDTH - 56, HEIGHT - 56, 24);
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 2;
  ctx.stroke();

  const leftX = 88;
  const rightX = WIDTH - 88;
  const contentW = rightX - leftX;
  const accent = scoreColor(data.total);

  // Top bar
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#111827';
  ctx.font = '700 30px "Inter", -apple-system, sans-serif';
  ctx.fillText(`StillSharp ${formatChallengeLabel(data.challengeNumber)}`, leftX, 108);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6B7280';
  ctx.font = '500 22px "Inter", -apple-system, sans-serif';
  ctx.fillText(data.day, rightX, 106);

  // Score row
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = '700 160px "Inter", -apple-system, sans-serif';
  const scoreStr = String(data.total);
  ctx.fillText(scoreStr, leftX - 4, 294);
  const scoreW = ctx.measureText(scoreStr).width;

  ctx.fillStyle = '#9CA3AF';
  ctx.font = '500 38px "Inter", -apple-system, sans-serif';
  ctx.fillText('/ 100', leftX + scoreW + 14, 282);

  // Archetype chip
  ctx.font = '600 24px "Inter", -apple-system, sans-serif';
  const chipTextW = ctx.measureText(data.archetype).width;
  const chipW = chipTextW + 44;
  const chipH = 54;
  const chipX = rightX - chipW;
  const chipY = 186;

  roundRect(ctx, chipX, chipY, chipW, chipH, 12);
  ctx.fillStyle = '#F3F4F6';
  ctx.fill();

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.archetype, chipX + chipW / 2, chipY + chipH / 2 + 1);

  const humanSignal = Math.round((1 - Math.max(0, Math.min(1, data.aiSlopProb))) * 100);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#6B7280';
  ctx.font = '500 22px "Inter", -apple-system, sans-serif';
  ctx.fillText(`${humanSignal}% human`, rightX, 282);

  // Verdict
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = '500 34px "Inter", -apple-system, sans-serif';
  const lines = wrapText(ctx, `"${data.verdict}"`, contentW, 2);
  let y = 372;
  for (const line of lines) {
    ctx.fillText(line, leftX, y);
    y += 44;
  }

  // Three clean bars
  const bars = [
    { label: 'Originality', value: data.originality, max: 35 },
    { label: 'Clarity', value: data.clarity, max: 35 },
    { label: 'Punch', value: data.punch, max: 30 },
  ];
  const gap = 36;
  const colW = (contentW - gap * 2) / 3;
  const barY = 474;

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

    roundRect(ctx, x, barY + 14, colW, 12, 6);
    ctx.fillStyle = '#F3F4F6';
    ctx.fill();

    const ratio = Math.max(0, Math.min(1, bar.value / bar.max));
    if (ratio > 0) {
      roundRect(ctx, x, barY + 14, Math.max(12, colW * ratio), 12, 6);
      ctx.fillStyle = accent;
      ctx.fill();
    }
  });

  // Footer
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftX, 540);
  ctx.lineTo(rightX, 540);
  ctx.stroke();

  const normalizedCountry = normalizeCountryCode(data.country);
  let footerLeft = 'Daily 2-minute writing test';
  if (normalizedCountry !== 'XX') {
    const name = getCountryName(normalizedCountry);
    const flag = getCountryFlag(normalizedCountry);
    if (data.countryAvg !== null) {
      footerLeft = `${flag} ${name} avg: ${data.countryAvg.toFixed(1)}`;
    } else {
      footerLeft = `${flag} ${name}`;
    }
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = '500 24px "Inter", -apple-system, sans-serif';
  ctx.fillText(footerLeft, leftX, 594);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#2563EB';
  ctx.font = '600 24px "Inter", -apple-system, sans-serif';
  ctx.fillText('stillsharp.pages.dev', rightX, 594);
}

export async function generateShareCardBlob(data: ShareCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  await renderShareCardToCanvas(canvas, data);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function downloadShareCard(data: ShareCardData): Promise<void> {
  const blob = await generateShareCardBlob(data);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `stillsharp-${String(data.challengeNumber).padStart(2, '0')}-${data.total}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
