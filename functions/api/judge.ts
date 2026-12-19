import { countWords, getDailyChallenge } from '../_lib/prompts';
import { judgeEssayWithDecision2, roundToDecimals } from '../_lib/judge';
import {
  evaluateLeaderboardEligibility,
  extractClientCountry,
  hashClientIp,
  sanitizeTelemetry,
  verifyTurnstileToken,
} from '../_lib/security';
import type { Env, JudgeApiResponse } from '../_lib/types';

function jsonResponse(payload: unknown, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  // 1. Parse & Validate Input
  const rawEssay = body.essay;
  if (typeof rawEssay !== 'string') {
    return jsonResponse({ error: 'Word count must be between 20 and 65.' }, 400);
  }
  const essay = rawEssay.trim();
  if (essay.length > 1500) {
    return jsonResponse({ error: 'Submission must be 1,500 characters or fewer.' }, 400);
  }

  const wordCount = countWords(essay);
  if (wordCount < 20 || wordCount > 65) {
    return jsonResponse({ error: 'Word count must be between 20 and 65.' }, 400);
  }

  const turnstileToken = typeof body.turnstileToken === 'string' ? body.turnstileToken.trim() : '';
  const telemetry = sanitizeTelemetry(body.telemetry);

  const clientIp = request.headers.get('CF-Connecting-IP') || '127.0.0.1';
  const bypassTurnstile = env.DEV_BYPASS_TURNSTILE === 'true';
  const bypassIpLock = env.DEV_BYPASS_IP_LOCK === 'true';

  // 2. Verify Cloudflare Turnstile (unless DEV_BYPASS_TURNSTILE === "true")
  if (!bypassTurnstile) {
    const valid = await verifyTurnstileToken({
      token: turnstileToken,
      remoteIp: clientIp,
      secretKey: env.TURNSTILE_SECRET_KEY || '',
    });
    if (!valid) {
      return jsonResponse({ error: 'Human verification failed. Refresh and try again.' }, 403);
    }
  }

  const challenge = getDailyChallenge(new Date());
  const dayStr = challenge.day;

  // 3. Check Hard Daily Quota Circuit Breaker
  const maxDaily = Number(env.MAX_DAILY_EVALS || 9500);
  const quotaRow = await env.DB.prepare('SELECT eval_count FROM daily_quota WHERE day = ?')
    .bind(dayStr)
    .first<{ eval_count: number }>();
  if ((quotaRow?.eval_count ?? 0) >= maxDaily) {
    return jsonResponse(
      {
        error: "Today's free verification slots are full. Resets at midnight UTC.",
        code: 'QUOTA_FULL',
      },
      503
    );
  }

  // 4. Enforce 1 Play Per Day Per IP Hash (unless DEV_BYPASS_IP_LOCK === "true")
  let ipHash = '';
  if (!bypassIpLock) {
    if (!env.IP_HASH_SALT) {
      return jsonResponse({ error: 'Server configuration error.' }, 500);
    }
    ipHash = await hashClientIp(clientIp, dayStr, env.IP_HASH_SALT);
    const existingLock = await env.DB.prepare('SELECT 1 AS locked FROM daily_locks WHERE day = ? AND ip_hash = ?')
      .bind(dayStr, ipHash)
      .first<{ locked: number }>();
    if (existingLock) {
      return jsonResponse(
        {
          error: "You already completed today's challenge. Come back tomorrow at midnight UTC.",
          code: 'ALREADY_PLAYED',
        },
        429
      );
    }
  }

  // 5. Call gemini-decision-2 (never persist essay text)
  if (!env.GEMINI_API_KEY) {
    return jsonResponse({ error: 'Judge service is not configured.' }, 500);
  }

  let result;
  try {
    result = await judgeEssayWithDecision2({
      apiKey: env.GEMINI_API_KEY,
      prompt: challenge.prompt,
      essay,
    });
  } catch (err) {
    console.error('Decision API evaluation failed', err instanceof Error ? err.message : 'unknown_error');
    return jsonResponse({ error: 'Judge is briefly unavailable. Please try again in a moment.' }, 502);
  }

  // 6. Evaluate Shadow Anti-Cheat Telemetry
  const eligibility = evaluateLeaderboardEligibility({
    isInjection: result.isInjection,
    essayLength: essay.length,
    telemetry,
  });
  const country = extractClientCountry(request);
  const countedOnLeaderboard = eligibility.eligible && country !== 'XX';

  // 7. Atomic D1 Writes
  const statements: D1PreparedStatement[] = [];
  if (!bypassIpLock && ipHash) {
    statements.push(
      env.DB.prepare('INSERT OR IGNORE INTO daily_locks (day, ip_hash, created_at) VALUES (?, ?, ?)').bind(
        dayStr,
        ipHash,
        Date.now()
      )
    );
  }

  statements.push(
    env.DB.prepare(
      'INSERT INTO daily_quota (day, eval_count) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET eval_count = eval_count + 1'
    ).bind(dayStr)
  );

  if (countedOnLeaderboard) {
    statements.push(
      env.DB.prepare(
        'INSERT INTO country_stats (day, country, submissions, score_sum) VALUES (?, ?, 1, ?) ON CONFLICT(day, country) DO UPDATE SET submissions = submissions + 1, score_sum = score_sum + excluded.score_sum'
      ).bind(dayStr, country, result.total)
    );
  }

  await env.DB.batch(statements);

  // 8. Query Updated Country Summary & Return HTTP 200
  let countryAvg: number | null = null;
  let countrySubmissions = 0;
  if (country !== 'XX') {
    const countryRow = await env.DB.prepare(
      'SELECT submissions, score_sum FROM country_stats WHERE day = ? AND country = ?'
    )
      .bind(dayStr, country)
      .first<{ submissions: number; score_sum: number }>();
    if (countryRow && countryRow.submissions > 0) {
      countrySubmissions = countryRow.submissions;
      countryAvg = roundToDecimals(countryRow.score_sum / countryRow.submissions, 1);
    }
  }

  const payload: JudgeApiResponse = {
    day: dayStr,
    challengeNumber: challenge.challengeNumber,
    total: result.total,
    originality: result.originality,
    clarity: result.clarity,
    punch: result.punch,
    archetype: result.archetype,
    verdict: result.verdict,
    aiSlopProb: result.aiSlopProb,
    country,
    countryAvg,
    countrySubmissions,
    countedOnLeaderboard,
    latencyMs: result.latencyMs,
  };

  return jsonResponse(payload, 200);
};
