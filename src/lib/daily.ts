import prompts from '../data/prompts.json';

export const EPOCH_UTC_DAY = '2026-12-19';
const MS_PER_DAY = 86_400_000;

export interface DailyPrompt {
  id: number;
  prompt: string;
}

export interface DailyChallenge {
  day: string;
  challengeNumber: number;
  challengeLabel: string;
  promptIndex: number;
  promptId: number;
  prompt: string;
}

export function getUtcDayString(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseUtcDayMs(dayStr: string): number {
  const [year, month, day] = dayStr.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

export function getChallengeNumber(dayStr: string): number {
  const epochMs = parseUtcDayMs(EPOCH_UTC_DAY);
  const currentMs = parseUtcDayMs(dayStr);
  const daysSinceEpoch = Math.floor((currentMs - epochMs) / MS_PER_DAY);
  return Math.max(1, daysSinceEpoch + 1);
}

export function formatChallengeLabel(challengeNumber: number): string {
  return `#${String(challengeNumber).padStart(2, '0')}`;
}

export function getPromptIndex(challengeNumber: number, totalPrompts: number = prompts.length): number {
  if (totalPrompts <= 0) return 0;
  return (Math.max(1, challengeNumber) - 1) % totalPrompts;
}

export function getDailyChallenge(date: Date = new Date()): DailyChallenge {
  const day = getUtcDayString(date);
  const challengeNumber = getChallengeNumber(day);
  const promptIndex = getPromptIndex(challengeNumber, prompts.length);
  const entry = prompts[promptIndex] as DailyPrompt;
  return {
    day,
    challengeNumber,
    challengeLabel: formatChallengeLabel(challengeNumber),
    promptIndex,
    promptId: entry.id,
    prompt: entry.prompt,
  };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}
