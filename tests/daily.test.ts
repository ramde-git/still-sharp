import { describe, expect, it } from 'vitest';
import prompts from '../src/data/prompts.json';
import {
  countWords,
  formatChallengeLabel,
  getChallengeNumber,
  getDailyChallenge,
  getPromptIndex,
  getUtcDayString,
} from '../src/lib/daily';

describe('daily challenge rotation', () => {
  it('starts at Challenge #01 on launch epoch 2026-12-19 UTC', () => {
    const day = getUtcDayString(new Date('2026-12-19T00:00:00Z'));
    expect(day).toBe('2026-12-19');
    expect(getChallengeNumber(day)).toBe(1);
    expect(formatChallengeLabel(1)).toBe('#01');

    const challenge = getDailyChallenge(new Date('2026-12-19T23:59:59Z'));
    expect(challenge.challengeNumber).toBe(1);
    expect(challenge.promptIndex).toBe(0);
    expect(challenge.promptId).toBe(1);
    expect(challenge.prompt).toBe(prompts[0].prompt);
  });

  it('clamps dates before the epoch to Challenge #01', () => {
    expect(getChallengeNumber('2026-12-18')).toBe(1);
    expect(getChallengeNumber('2025-01-01')).toBe(1);
  });

  it('increments sequentially and wraps around after all 18 prompts', () => {
    expect(getChallengeNumber('2026-12-20')).toBe(2);
    expect(getPromptIndex(18, 18)).toBe(17);
    expect(getPromptIndex(19, 18)).toBe(0);

    const day19 = getDailyChallenge(new Date('2027-01-06T12:00:00Z'));
    expect(day19.challengeNumber).toBe(19);
    expect(day19.promptIndex).toBe(0);
    expect(day19.promptId).toBe(prompts[0].id);
  });

  it('counts words accurately with irregular whitespace', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   \n\t  ')).toBe(0);
    expect(countWords('one   two\nthree\tfour')).toBe(4);
  });
});
