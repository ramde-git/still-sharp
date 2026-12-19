import { describe, expect, it } from 'vitest';
import {
  evaluateLeaderboardEligibility,
  extractClientCountry,
  hashClientIp,
} from '../functions/_lib/security';

describe('security and anti-cheat rules', () => {
  const baseTelemetry = {
    elapsedMs: 42_000,
    keystrokeCount: 300,
    pasteBlockedCount: 0,
    tabSwitchCount: 0,
    suspiciousInsertCount: 0,
    unfocusedMs: 0,
  };

  it('marks clean human submissions eligible', () => {
    const res = evaluateLeaderboardEligibility({
      isInjection: false,
      essayLength: 400,
      telemetry: baseTelemetry,
    });
    expect(res.eligible).toBe(true);
    expect(res.reasons).toEqual([]);
  });

  it('excludes injections', () => {
    const res = evaluateLeaderboardEligibility({
      isInjection: true,
      essayLength: 400,
      telemetry: baseTelemetry,
    });
    expect(res.eligible).toBe(false);
    expect(res.reasons).toContain('injection');
  });

  it('enforces minimum elapsedMs >= 5000', () => {
    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, elapsedMs: 4_999 },
      }).eligible
    ).toBe(false);

    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, elapsedMs: 5_000 },
      }).eligible
    ).toBe(true);
  });

  it('enforces keystrokeCount >= floor(essayLength * 0.55)', () => {
    // floor(400 * 0.55) = 220
    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 400,
        telemetry: { ...baseTelemetry, keystrokeCount: 219 },
      }).eligible
    ).toBe(false);

    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 400,
        telemetry: { ...baseTelemetry, keystrokeCount: 220 },
      }).eligible
    ).toBe(true);
  });

  it('enforces tabSwitchCount <= 2 and pasteBlockedCount === 0', () => {
    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, tabSwitchCount: 2 },
      }).eligible
    ).toBe(true);

    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, tabSwitchCount: 3 },
      }).eligible
    ).toBe(false);

    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, pasteBlockedCount: 1 },
      }).eligible
    ).toBe(false);
  });

  it('excludes suspicious bulk inserts and >= 12s unfocused time', () => {
    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, suspiciousInsertCount: 1 },
      }).eligible
    ).toBe(false);

    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, unfocusedMs: 11_999 },
      }).eligible
    ).toBe(true);

    expect(
      evaluateLeaderboardEligibility({
        isInjection: false,
        essayLength: 300,
        telemetry: { ...baseTelemetry, unfocusedMs: 12_000 },
      }).eligible
    ).toBe(false);
  });

  it('hashes client IPs deterministically per day and salt', async () => {
    const h1 = await hashClientIp('1.2.3.4', '2026-12-19', 'salt-a');
    const h2 = await hashClientIp('1.2.3.4', '2026-12-19', 'salt-a');
    const hDay = await hashClientIp('1.2.3.4', '2026-12-20', 'salt-a');
    const hSalt = await hashClientIp('1.2.3.4', '2026-12-19', 'salt-b');

    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).not.toBe(hDay);
    expect(h1).not.toBe(hSalt);
  });

  it('validates CF country codes and falls back to XX', () => {
    const makeReq = (country?: string) => {
      const req = new Request('https://stillsharp.pages.dev/api/judge');
      if (country !== undefined) {
        Object.defineProperty(req, 'cf', { value: { country } });
      }
      return req;
    };

    expect(extractClientCountry(makeReq('in'))).toBe('IN');
    expect(extractClientCountry(makeReq('US'))).toBe('US');
    expect(extractClientCountry(makeReq('T1'))).toBe('XX');
    expect(extractClientCountry(makeReq('invalid'))).toBe('XX');
    expect(extractClientCountry(makeReq())).toBe('XX');
  });
});
