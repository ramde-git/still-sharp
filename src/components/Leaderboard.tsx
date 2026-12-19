import { useState } from 'react';
import { getCountryFlag, getCountryName, normalizeCountryCode } from '../lib/countries';

export interface LeaderboardEntry {
  country: string;
  submissions: number;
  avg: number;
}

export interface StatsPayload {
  day: string;
  challengeNumber: number;
  totalSubmissions: number;
  globalAvg: number;
  minThreshold: number;
  ranked: LeaderboardEntry[];
  rising: LeaderboardEntry[];
}

interface LeaderboardProps {
  stats: StatsPayload | null;
  loading: boolean;
  error: string | null;
  userCountry?: string | null;
  onRefresh?: () => void;
}

export default function Leaderboard({ stats, loading, error, userCountry, onRefresh }: LeaderboardProps) {
  const [tab, setTab] = useState<'ranked' | 'rising'>('ranked');
  const normalizedUser = normalizeCountryCode(userCountry);

  const ranked = stats?.ranked ?? [];
  const rising = stats?.rising ?? [];
  const minThreshold = stats?.minThreshold ?? 10;

  const userRisingEntry =
    normalizedUser !== 'XX'
      ? rising.find((entry) => normalizeCountryCode(entry.country) === normalizedUser)
      : undefined;
  const userRankedIndex =
    normalizedUser !== 'XX'
      ? ranked.findIndex((entry) => normalizeCountryCode(entry.country) === normalizedUser)
      : -1;

  return (
    <section className="mt-16 pt-8 border-t border-line" aria-label="Leaderboard">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-ink">Leaderboard</h2>
          <p className="text-sm text-muted">
            {stats && stats.totalSubmissions > 0
              ? `${stats.totalSubmissions.toLocaleString()} played today, average ${stats.globalAvg.toFixed(1)}`
              : 'Average score by country, updated live.'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-subtle p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('ranked')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              tab === 'ranked' ? 'bg-canvas text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            Ranked{ranked.length > 0 ? ` (${ranked.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('rising')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              tab === 'rising' ? 'bg-canvas text-ink shadow-xs' : 'text-muted hover:text-ink'
            }`}
          >
            Rising{rising.length > 0 ? ` (${rising.length})` : ''}
          </button>
        </div>
      </div>

      {userRisingEntry && (
        <div className="mb-4 rounded-lg bg-blue-50 px-3.5 py-2.5 text-sm text-blue-900 flex items-center justify-between gap-3">
          <span>
            {getCountryFlag(userRisingEntry.country)} {getCountryName(userRisingEntry.country)} needs{' '}
            {minThreshold - userRisingEntry.submissions} more{' '}
            {minThreshold - userRisingEntry.submissions === 1 ? 'play' : 'plays'} to rank.
          </span>
          <span className="font-mono text-xs tabular-nums shrink-0">
            avg {userRisingEntry.avg.toFixed(1)}
          </span>
        </div>
      )}

      {userRankedIndex >= 0 && ranked[userRankedIndex] && (
        <div className="mb-4 rounded-lg bg-blue-50 px-3.5 py-2.5 text-sm text-blue-900 flex items-center justify-between gap-3">
          <span>
            {getCountryFlag(ranked[userRankedIndex].country)}{' '}
            {getCountryName(ranked[userRankedIndex].country)} is #{userRankedIndex + 1} right now.
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
            avg {ranked[userRankedIndex].avg.toFixed(1)}
          </span>
        </div>
      )}

      {loading && !stats ? (
        <div className="py-10 text-center text-sm text-muted">Loading...</div>
      ) : error ? (
        <div className="py-8 text-center space-y-2">
          <p className="text-sm text-muted">{error}</p>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="text-sm font-medium text-pen hover:underline cursor-pointer"
            >
              Try again
            </button>
          )}
        </div>
      ) : tab === 'ranked' ? (
        ranked.length === 0 ? (
          <div className="rounded-xl bg-subtle px-5 py-8 text-center space-y-1">
            <p className="text-sm font-medium text-ink">No country has {minThreshold} plays yet today.</p>
            <p className="text-sm text-muted">
              {rising.length > 0 ? (
                <>
                  See who is warming up under{' '}
                  <button
                    type="button"
                    onClick={() => setTab('rising')}
                    className="font-medium text-pen hover:underline cursor-pointer"
                  >
                    Rising
                  </button>
                  .
                </>
              ) : (
                'Write yours to put your country on the board.'
              )}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line border-t border-b border-line">
            {ranked.map((entry, idx) => {
              const isUser =
                normalizeCountryCode(entry.country) === normalizedUser && normalizedUser !== 'XX';
              return (
                <div
                  key={entry.country}
                  className={`flex items-center justify-between gap-4 py-3 px-2 ${
                    isUser ? 'bg-blue-50/60' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-muted w-6 tabular-nums">{idx + 1}</span>
                    <span className="text-base" aria-hidden="true">
                      {getCountryFlag(entry.country)}
                    </span>
                    <span className={`text-sm truncate ${isUser ? 'font-semibold text-ink' : 'text-ink'}`}>
                      {getCountryName(entry.country)}
                    </span>
                    {isUser && (
                      <span className="text-[11px] font-medium text-pen">You</span>
                    )}
                  </div>
                  <div className="flex items-center gap-5 shrink-0">
                    <span className="text-xs text-muted tabular-nums">
                      {entry.submissions.toLocaleString()} {entry.submissions === 1 ? 'play' : 'plays'}
                    </span>
                    <span className="font-mono text-sm font-semibold text-ink tabular-nums w-11 text-right">
                      {entry.avg.toFixed(1)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : rising.length === 0 ? (
        <div className="rounded-xl bg-subtle px-5 py-8 text-center text-sm text-muted">
          No plays logged yet today.
        </div>
      ) : (
        <div className="divide-y divide-line border-t border-b border-line">
          {rising.map((entry) => {
            const isUser =
              normalizeCountryCode(entry.country) === normalizedUser && normalizedUser !== 'XX';
            return (
              <div
                key={entry.country}
                className={`flex items-center justify-between gap-4 py-3 px-2 ${
                  isUser ? 'bg-blue-50/60' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-base" aria-hidden="true">
                    {getCountryFlag(entry.country)}
                  </span>
                  <span className={`text-sm truncate ${isUser ? 'font-semibold text-ink' : 'text-ink'}`}>
                    {getCountryName(entry.country)}
                  </span>
                  {isUser && <span className="text-[11px] font-medium text-pen">You</span>}
                </div>
                <div className="flex items-center gap-5 shrink-0">
                  <span className="font-mono text-xs text-muted tabular-nums">
                    {entry.submissions}/{minThreshold}
                  </span>
                  <span className="font-mono text-sm font-semibold text-ink tabular-nums w-11 text-right">
                    {entry.avg.toFixed(1)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-3 text-xs text-muted">
        Countries rank once they reach {minThreshold} verified plays. Resets at midnight UTC.
      </p>
    </section>
  );
}
