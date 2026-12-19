import type { SubmissionTelemetry } from './types';

export interface EligibilityInput {
  isInjection: boolean;
  essayLength: number;
  telemetry: SubmissionTelemetry;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

export function sanitizeTelemetry(raw: unknown): SubmissionTelemetry {
  const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const toNonNegInt = (val: unknown): number => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.floor(n);
  };
  return {
    elapsedMs: toNonNegInt(input.elapsedMs),
    keystrokeCount: toNonNegInt(input.keystrokeCount),
    pasteBlockedCount: toNonNegInt(input.pasteBlockedCount),
    tabSwitchCount: toNonNegInt(input.tabSwitchCount),
    suspiciousInsertCount: toNonNegInt(input.suspiciousInsertCount),
    unfocusedMs: toNonNegInt(input.unfocusedMs),
  };
}

export function evaluateLeaderboardEligibility(input: EligibilityInput): EligibilityResult {
  const reasons: string[] = [];
  const { isInjection, essayLength, telemetry } = input;

  if (isInjection) {
    reasons.push('injection');
  }
  if (telemetry.elapsedMs < 5_000) {
    reasons.push('too_fast');
  }
  const minKeystrokes = Math.floor(essayLength * 0.55);
  if (telemetry.keystrokeCount < minKeystrokes) {
    reasons.push('low_keystrokes');
  }
  if (telemetry.tabSwitchCount > 2) {
    reasons.push('tab_switches');
  }
  if (telemetry.pasteBlockedCount !== 0) {
    reasons.push('paste_attempt');
  }
  if ((telemetry.suspiciousInsertCount ?? 0) > 0) {
    reasons.push('suspicious_insert');
  }
  if ((telemetry.unfocusedMs ?? 0) >= 12_000) {
    reasons.push('unfocused_too_long');
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export async function hashClientIp(ip: string, dayStr: string, salt: string): Promise<string> {
  const payload = new TextEncoder().encode(`${ip}:${dayStr}:${salt}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function extractClientCountry(request: Request): string {
  const cf = (request as Request & { cf?: { country?: unknown } }).cf;
  const raw = typeof cf?.country === 'string' ? cf.country.trim().toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(raw) || raw === 'T1') {
    return 'XX';
  }
  return raw;
}

export async function verifyTurnstileToken(params: {
  token: string;
  remoteIp: string;
  secretKey: string;
}): Promise<boolean> {
  const { token, remoteIp, secretKey } = params;
  if (!token || !secretKey) {
    return false;
  }

  const formData = new FormData();
  formData.append('secret', secretKey);
  formData.append('response', token);
  if (remoteIp) {
    formData.append('remoteip', remoteIp);
  }

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    return false;
  }

  const outcome = (await response.json()) as { success?: boolean };
  return outcome.success === true;
}
