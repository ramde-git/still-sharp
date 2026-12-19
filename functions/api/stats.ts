import { getDailyChallenge } from '../_lib/prompts';
import { roundToDecimals } from '../_lib/judge';
import type { CountryRankEntry, Env, StatsApiResponse } from '../_lib/types';

const MIN_THRESHOLD = 10;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;
  const challenge = getDailyChallenge(new Date());
  const dayStr = challenge.day;

  const [totalsRow, rankedRes, risingRes] = await Promise.all([
    env.DB.prepare(
      'SELECT COALESCE(SUM(submissions), 0) AS total_submissions, COALESCE(SUM(score_sum), 0) AS total_score FROM country_stats WHERE day = ?'
    )
      .bind(dayStr)
      .first<{ total_submissions: number; total_score: number }>(),
    env.DB.prepare(
      'SELECT country, submissions, score_sum FROM country_stats WHERE day = ? AND submissions >= ? ORDER BY (CAST(score_sum AS REAL) / submissions) DESC, submissions DESC LIMIT 25'
    )
      .bind(dayStr, MIN_THRESHOLD)
      .all<{ country: string; submissions: number; score_sum: number }>(),
    env.DB.prepare(
      'SELECT country, submissions, score_sum FROM country_stats WHERE day = ? AND submissions > 0 AND submissions < ? ORDER BY submissions DESC, (CAST(score_sum AS REAL) / submissions) DESC LIMIT 20'
    )
      .bind(dayStr, MIN_THRESHOLD)
      .all<{ country: string; submissions: number; score_sum: number }>(),
  ]);

  const totalSubmissions = Number(totalsRow?.total_submissions ?? 0);
  const totalScore = Number(totalsRow?.total_score ?? 0);
  const globalAvg = totalSubmissions > 0 ? roundToDecimals(totalScore / totalSubmissions, 1) : 0;

  const mapEntry = (row: { country: string; submissions: number; score_sum: number }): CountryRankEntry => ({
    country: row.country,
    submissions: Number(row.submissions),
    avg: row.submissions > 0 ? roundToDecimals(row.score_sum / row.submissions, 1) : 0,
  });

  const payload: StatsApiResponse = {
    day: dayStr,
    challengeNumber: challenge.challengeNumber,
    totalSubmissions,
    globalAvg,
    minThreshold: MIN_THRESHOLD,
    ranked: (rankedRes.results || []).map(mapEntry),
    rising: (risingRes.results || []).map(mapEntry),
  };

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
    },
  });
};
