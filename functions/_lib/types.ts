export interface Env {
  DB: D1Database;
  GEMINI_API_KEY: string;
  TURNSTILE_SECRET_KEY?: string;
  IP_HASH_SALT: string;
  MAX_DAILY_EVALS?: string;
  DEV_BYPASS_TURNSTILE?: string;
  DEV_BYPASS_IP_LOCK?: string;
}

export interface SubmissionTelemetry {
  elapsedMs: number;
  keystrokeCount: number;
  pasteBlockedCount: number;
  tabSwitchCount: number;
  suspiciousInsertCount?: number;
  unfocusedMs?: number;
}

export interface JudgeRequestBody {
  essay: string;
  turnstileToken: string;
  telemetry: SubmissionTelemetry;
}

export interface JudgeApiResponse {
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
  countedOnLeaderboard: boolean;
  latencyMs: number;
}

export interface CountryRankEntry {
  country: string;
  submissions: number;
  avg: number;
}

export interface StatsApiResponse {
  day: string;
  challengeNumber: number;
  totalSubmissions: number;
  globalAvg: number;
  minThreshold: number;
  ranked: CountryRankEntry[];
  rising: CountryRankEntry[];
}
