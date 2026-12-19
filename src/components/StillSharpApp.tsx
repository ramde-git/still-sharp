import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { countWords, formatChallengeLabel, getDailyChallenge } from '../lib/daily';
import { getCountryFlag, getCountryName, normalizeCountryCode } from '../lib/countries';
import {
  downloadShareCard,
  generateShareCardBlob,
  getShareCardFilename,
  renderShareCardToCanvas,
  type ShareCardData,
} from '../lib/shareCard';
import Leaderboard, { type StatsPayload } from './Leaderboard';
import TurnstileWidget from './TurnstileWidget';

type GamePhase = 'ready' | 'writing' | 'submitting' | 'timed_out' | 'result';

interface JudgeResult extends ShareCardData {
  countedOnLeaderboard: boolean;
  latencyMs: number;
}

interface StillSharpAppProps {
  turnstileSiteKey?: string;
}

const TOTAL_SECONDS = 60;
const MIN_WORDS = 20;
const MAX_WORDS = 55;

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getScoreTone(score: number): { text: string; bar: string } {
  if (score >= 75) return { text: 'text-good', bar: 'bg-good' };
  if (score >= 50) return { text: 'text-pen', bar: 'bg-pen' };
  if (score > 0) return { text: 'text-warn', bar: 'bg-warn' };
  return { text: 'text-bad', bar: 'bg-bad' };
}

export default function StillSharpApp({ turnstileSiteKey = '' }: StillSharpAppProps) {
  const challenge = useMemo(() => getDailyChallenge(new Date()), []);
  const storageKey = `stillsharp_result_${challenge.day}`;

  const [phase, setPhase] = useState<GamePhase>('ready');
  const [essay, setEssay] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(TOTAL_SECONDS);
  const [result, setResult] = useState<JudgeResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const [shareHint, setShareHint] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const startedAtRef = useRef<number>(0);
  const keystrokeCountRef = useRef<number>(0);
  const pasteBlockedCountRef = useRef<number>(0);
  const tabSwitchCountRef = useRef<number>(0);
  const suspiciousInsertRef = useRef<number>(0);
  const unfocusedMsRef = useRef<number>(0);
  const blurStartedAtRef = useRef<number | null>(null);
  const submittingRef = useRef<boolean>(false);
  const essayRef = useRef<string>('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardBlobRef = useRef<Blob | null>(null);
  const leaderboardRef = useRef<HTMLDivElement | null>(null);
  const toastCounterRef = useRef<number>(0);

  essayRef.current = essay;
  const wordCount = useMemo(() => countWords(essay), [essay]);

  const showToast = useCallback((text: string) => {
    toastCounterRef.current += 1;
    setToast({ id: toastCounterRef.current, text });
  }, []);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const res = await fetch('/api/stats');
      if (!res.ok) {
        throw new Error('Could not load leaderboard.');
      }
      const data = (await res.json()) as StatsPayload;
      setStats(data);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Could not load leaderboard.');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as JudgeResult;
        if (parsed && typeof parsed.total === 'number' && parsed.day === challenge.day) {
          setResult(parsed);
          setPhase('result');
        }
      }
    } catch {
      // Ignore corrupt storage
    }
    void fetchStats();
  }, [challenge.day, fetchStats, storageKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (phase !== 'writing') return;

    const markUnfocused = () => {
      if (blurStartedAtRef.current === null) {
        blurStartedAtRef.current = Date.now();
      }
    };

    const markFocused = () => {
      if (blurStartedAtRef.current !== null) {
        unfocusedMsRef.current += Math.max(0, Date.now() - blurStartedAtRef.current);
        blurStartedAtRef.current = null;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        tabSwitchCountRef.current += 1;
        markUnfocused();
      } else {
        markFocused();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', markUnfocused);
    window.addEventListener('focus', markFocused);
    return () => {
      markFocused();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', markUnfocused);
      window.removeEventListener('focus', markFocused);
    };
  }, [phase]);

  useEffect(() => {
    if (phase === 'writing') {
      window.setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }, [phase]);

  useEffect(() => {
    if (phase !== 'result' || !result || !canvasRef.current) return;
    let cancelled = false;
    cardBlobRef.current = null;
    const canvas = canvasRef.current;
    void renderShareCardToCanvas(canvas, result).then(() => {
      canvas.toBlob((blob) => {
        if (!cancelled && blob) {
          cardBlobRef.current = blob;
        }
      }, 'image/png');
    });
    return () => {
      cancelled = true;
    };
  }, [phase, result]);

  const handleSubmit = useCallback(
    async (textOverride?: string, isAutoSubmit = false) => {
      if (submittingRef.current) return;
      const text = (textOverride ?? essayRef.current).trim();
      const wc = countWords(text);
      const effectiveMax = isAutoSubmit ? 65 : MAX_WORDS;

      if (wc < MIN_WORDS || wc > effectiveMax) {
        setSubmitError(`Write between ${MIN_WORDS} and ${effectiveMax} words.`);
        return;
      }

      if (turnstileSiteKey && !turnstileToken) {
        setSubmitError('Please complete the check below first.');
        return;
      }

      submittingRef.current = true;
      setPhase('submitting');
      setSubmitError(null);

      const elapsedMs = startedAtRef.current > 0 ? Math.max(0, Date.now() - startedAtRef.current) : 0;
      const pendingUnfocusedMs =
        blurStartedAtRef.current !== null ? Math.max(0, Date.now() - blurStartedAtRef.current) : 0;
      const totalUnfocusedMs = unfocusedMsRef.current + pendingUnfocusedMs;

      try {
        const res = await fetch('/api/judge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            essay: text,
            turnstileToken,
            telemetry: {
              elapsedMs,
              keystrokeCount: keystrokeCountRef.current,
              pasteBlockedCount: pasteBlockedCountRef.current,
              tabSwitchCount: tabSwitchCountRef.current,
              suspiciousInsertCount: suspiciousInsertRef.current,
              unfocusedMs: totalUnfocusedMs,
            },
          }),
        });

        const data = (await res.json()) as Partial<JudgeResult> & { error?: string; code?: string };

        if (!res.ok) {
          setPhase('writing');
          setSubmitError(data.error || 'Could not score that. Please try again.');
          if (turnstileSiteKey) {
            setTurnstileReset((prev) => prev + 1);
          }
          submittingRef.current = false;
          return;
        }

        const finalResult: JudgeResult = {
          day: data.day || challenge.day,
          challengeNumber: data.challengeNumber ?? challenge.challengeNumber,
          total: data.total ?? 0,
          originality: data.originality ?? 0,
          clarity: data.clarity ?? 0,
          punch: data.punch ?? 0,
          archetype: data.archetype || 'Safe Essayist',
          verdict: data.verdict || 'Safe first thought. Push one layer deeper tomorrow.',
          aiSlopProb: data.aiSlopProb ?? 0,
          country: data.country || 'XX',
          countryAvg: data.countryAvg ?? null,
          countrySubmissions: data.countrySubmissions ?? 0,
          countedOnLeaderboard: Boolean(data.countedOnLeaderboard),
          latencyMs: data.latencyMs ?? 0,
          prompt: challenge.prompt,
          essay: text,
          elapsedSec: Math.max(1, Math.round(elapsedMs / 1000)),
        };

        try {
          window.localStorage.setItem(storageKey, JSON.stringify(finalResult));
        } catch {
          // Storage blocked
        }

        setResult(finalResult);
        setPhase('result');
        void fetchStats();
      } catch {
        setPhase('writing');
        setSubmitError('Connection lost. Try again.');
      } finally {
        submittingRef.current = false;
      }
    },
    [challenge.challengeNumber, challenge.day, fetchStats, storageKey, turnstileSiteKey, turnstileToken]
  );

  useEffect(() => {
    if (phase !== 'writing') return;

    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          const wc = countWords(essayRef.current);
          if (wc >= MIN_WORDS && wc <= 65) {
            void handleSubmit(essayRef.current, true);
          } else {
            setPhase('timed_out');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [phase, handleSubmit]);

  const startChallenge = () => {
    setEssay('');
    setSecondsLeft(TOTAL_SECONDS);
    setSubmitError(null);
    setTurnstileToken('');
    startedAtRef.current = Date.now();
    keystrokeCountRef.current = 0;
    pasteBlockedCountRef.current = 0;
    tabSwitchCountRef.current = 0;
    suspiciousInsertRef.current = 0;
    unfocusedMsRef.current = 0;
    blurStartedAtRef.current = null;
    submittingRef.current = false;
    setPhase('writing');
  };

  const handleBlockedPasteOrDrop = (event: React.ClipboardEvent | React.DragEvent) => {
    event.preventDefault();
    pasteBlockedCountRef.current += 1;
    showToast('No pasting. Type it yourself.');
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (countWords(essayRef.current) >= MIN_WORDS && countWords(essayRef.current) <= MAX_WORDS) {
        void handleSubmit();
      }
      return;
    }
    if (!event.ctrlKey && !event.metaKey) {
      keystrokeCountRef.current += 1;
    }
  };

  const scrollToLeaderboard = () => {
    leaderboardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDownloadPng = async () => {
    if (!result || downloading) return;
    setDownloading(true);
    try {
      await downloadShareCard(result);
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyImage = async () => {
    if (!result) return;
    try {
      const blob = await generateShareCardBlob(result);
      if (!blob) throw new Error('no_blob');
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopyState('copied');
      } else {
        await downloadShareCard(result);
        setCopyState('fallback');
      }
    } catch {
      await downloadShareCard(result);
      setCopyState('fallback');
    }
    window.setTimeout(() => setCopyState('idle'), 2400);
  };

  const tweetText = useMemo(() => {
    if (!result) return '';
    const cc = normalizeCountryCode(result.country);
    const countryPart =
      cc !== 'XX' && result.countryAvg !== null
        ? ` | ${getCountryFlag(cc)} ${getCountryName(cc)} avg: ${result.countryAvg.toFixed(1)}`
        : '';
    return `Got ${result.total}/100 (${result.archetype}) on StillSharp ${formatChallengeLabel(result.challengeNumber)}${countryPart}\n"${result.verdict}"\n\n40 words in 60s without AI:\nhttps://stillsharp.pages.dev`;
  }, [result]);

  const tweetUrl = useMemo(() => {
    if (!result) return '#';
    return `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
  }, [tweetText, result]);

  const handleCopyCard = async () => {
    if (!result) return;
    setShareHint(null);
    const blob = cardBlobRef.current ?? (await generateShareCardBlob(result));

    if (blob) {
      const file = new File([blob], getShareCardFilename(result), { type: 'image/png' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            text: tweetText,
            files: [file],
          });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
        }
      }

      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          setCopyState('copied');
          setShareHint('Card copied. Press Cmd+V (or Ctrl+V) inside X to attach it.');
        } catch {
          await downloadShareCard(result);
          setCopyState('fallback');
          setShareHint('Card downloaded. Attach it inside your X post.');
        }
      } else {
        await downloadShareCard(result);
        setCopyState('fallback');
        setShareHint('Card downloaded. Attach it inside your X post.');
      }
      window.setTimeout(() => setCopyState('idle'), 2400);
      window.setTimeout(() => setShareHint(null), 6000);
    }
  };

  const canSubmit = wordCount >= MIN_WORDS && wordCount <= MAX_WORDS;
  const wordBarPct = Math.min(100, (wordCount / MAX_WORDS) * 100);
  const wordBarColor =
    wordCount > MAX_WORDS
      ? 'bg-bad'
      : wordCount >= MIN_WORDS
        ? 'bg-good'
        : 'bg-line-strong';

  const humanSignal = result ? Math.round((1 - Math.max(0, Math.min(1, result.aiSlopProb))) * 100) : 0;
  const countryCode = result ? normalizeCountryCode(result.country) : 'XX';
  const countryDelta =
    result && result.countryAvg !== null ? result.total - result.countryAvg : null;
  const tone = result ? getScoreTone(result.total) : getScoreTone(0);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto max-w-[640px] px-5 pt-6 pb-16">
        {/* Clean, quiet header */}
        <header className="flex items-center justify-between pb-10">
          <a href="/" className="text-[17px] font-bold tracking-tight text-ink">
            StillSharp{' '}
            <span className="font-normal text-muted tabular-nums">{challenge.challengeLabel}</span>
          </a>

          <button
            type="button"
            onClick={scrollToLeaderboard}
            className="text-sm text-muted hover:text-ink transition-colors cursor-pointer"
          >
            Leaderboard
          </button>
        </header>

        {/* STATE 1: READY (straight to the box, zero landing-page fluff) */}
        {phase === 'ready' && (
          <main className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-ink">
                Can you write ~40 words without AI?
              </h1>
              <p className="text-[15px] text-muted">
                60s • ~40 words (20-55). No pasting. One score a day.
              </p>
            </div>

            <button
              type="button"
              onClick={startChallenge}
              className="group w-full text-left rounded-2xl border-2 border-line hover:border-pen bg-subtle/60 hover:bg-blue-50/40 px-6 py-12 sm:py-16 transition-colors cursor-pointer focus:outline-none focus:border-pen"
            >
              <div className="max-w-sm mx-auto text-center space-y-4">
                <span className="inline-flex items-center justify-center rounded-xl bg-pen group-hover:bg-pen-hover px-6 py-3 text-[15px] font-semibold text-white transition-colors">
                  Start
                </span>
                <p className="text-xs text-muted">
                  The 60s clock starts the moment you reveal today's prompt.
                </p>
              </div>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted pt-1">
              <span>
                {stats && stats.totalSubmissions > 0
                  ? `${stats.totalSubmissions.toLocaleString()} ${stats.totalSubmissions === 1 ? 'person' : 'people'} tried today (avg ${stats.globalAvg.toFixed(1)})`
                  : 'New prompt every day at midnight UTC.'}
              </span>
              <span>Nothing you write is saved.</span>
            </div>
          </main>
        )}

        {/* STATE 2: WRITING / SUBMITTING / TIMED OUT (freezes textarea in place) */}
        {(phase === 'writing' || phase === 'submitting' || phase === 'timed_out') && (
          <main className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <h1
                onCopy={(e) => e.preventDefault()}
                onContextMenu={(e) => e.preventDefault()}
                className="select-none text-xl sm:text-[23px] font-semibold leading-snug tracking-tight text-ink"
              >
                {challenge.prompt}
              </h1>
              <div
                className={`font-mono text-2xl font-bold tabular-nums shrink-0 leading-tight ${
                  secondsLeft <= 10 || phase === 'timed_out' ? 'text-bad' : 'text-ink'
                }`}
                aria-live="polite"
                aria-label="Time remaining"
              >
                {formatTimer(secondsLeft)}
              </div>
            </div>

            <div className="relative rounded-2xl border-2 border-line focus-within:border-pen bg-canvas transition-colors">
              <textarea
                ref={textareaRef}
                value={essay}
                readOnly={phase === 'timed_out'}
                onChange={(e) => {
                  setEssay(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                onPaste={handleBlockedPasteOrDrop}
                onDrop={handleBlockedPasteOrDrop}
                onBeforeInput={(e) => {
                  const text = (e.nativeEvent as InputEvent).data ?? '';
                  if (text.length > 12) {
                    suspiciousInsertRef.current += 1;
                  }
                }}
                onKeyDown={handleKeyDown}
                disabled={phase === 'submitting'}
                maxLength={1500}
                rows={6}
                placeholder="Start typing..."
                className={`w-full resize-none bg-transparent px-5 pt-5 pb-4 text-[17px] leading-relaxed text-ink placeholder:text-muted/60 focus:outline-none disabled:opacity-50 ${
                  phase === 'timed_out' ? 'opacity-75' : ''
                }`}
              />

              {/* Word progress hairline inside bottom of writing box */}
              <div className="h-[3px] w-full bg-subtle overflow-hidden rounded-b-[14px]">
                <div
                  className={`h-full transition-all duration-150 ${wordBarColor}`}
                  style={{ width: `${wordBarPct}%` }}
                />
              </div>

              {toast && (
                <div
                  key={toast.id}
                  className="toast-animate absolute bottom-4 right-4 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white"
                  role="status"
                >
                  {toast.text}
                </div>
              )}
            </div>

            {phase === 'timed_out' ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3">
                <p className="text-sm font-medium text-bad">
                  Time's up (under 20 words)
                </p>
                <button
                  type="button"
                  onClick={startChallenge}
                  className="rounded-lg bg-ink hover:bg-ink/90 px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium tabular-nums text-ink">
                    {wordCount}{' '}
                    <span className="font-normal text-muted">/ ~40 words (20-55)</span>
                  </p>
                  <p className="text-xs text-muted">
                    {wordCount < MIN_WORDS
                      ? `${MIN_WORDS - wordCount} more word${MIN_WORDS - wordCount === 1 ? '' : 's'} to see your score`
                      : wordCount <= MAX_WORDS
                        ? '60s • ~40 words (20-55). Send it when ready.'
                        : `Trim ${wordCount - MAX_WORDS} word${wordCount - MAX_WORDS === 1 ? '' : 's'} to submit.`}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!canSubmit || phase === 'submitting'}
                  onClick={() => void handleSubmit()}
                  className="rounded-xl bg-pen hover:bg-pen-hover px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:bg-line disabled:text-muted cursor-pointer disabled:cursor-not-allowed"
                >
                  {phase === 'submitting' ? 'Scoring...' : 'See my score'}
                </button>
              </div>
            )}

            {turnstileSiteKey && phase !== 'timed_out' && (
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                onToken={setTurnstileToken}
                resetSignal={turnstileReset}
              />
            )}

            {submitError && (
              <p className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-bad">
                {submitError}
              </p>
            )}
          </main>
        )}

        {/* STATE 3: RESULT */}
        {phase === 'result' && result && (
          <main className="space-y-8">
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-baseline gap-2">
                  <span className={`text-7xl sm:text-8xl font-bold tracking-tight tabular-nums leading-none ${tone.text}`}>
                    {result.total}
                  </span>
                  <span className="text-xl font-medium text-muted">/ 100</span>
                </div>

                <div className="space-y-1.5 sm:text-right">
                  <div>
                    <span className="inline-block rounded-lg bg-subtle px-3 py-1.5 text-sm font-semibold text-ink">
                      {result.archetype}
                    </span>
                  </div>
                  <p className="text-xs text-muted tabular-nums">
                    {humanSignal}% human signal
                  </p>
                </div>
              </div>

              <p className="text-xl font-medium leading-snug text-ink">
                "{result.verdict}"
              </p>

              <div className="space-y-3 pt-1">
                {[
                  { label: 'Originality', value: result.originality, max: 35 },
                  { label: 'Clarity', value: result.clarity, max: 35 },
                  { label: 'Punch', value: result.punch, max: 30 },
                ].map((bar) => (
                  <div key={bar.label} className="grid grid-cols-[92px_1fr_48px] items-center gap-3">
                    <span className="text-sm text-muted">{bar.label}</span>
                    <div className="h-2.5 w-full rounded-full bg-subtle overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
                        style={{
                          width: `${Math.max(0, Math.min(100, (bar.value / bar.max) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-xs font-medium text-ink text-right tabular-nums">
                      {bar.value}/{bar.max}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line text-sm text-muted">
                <span>
                  {countryCode !== 'XX' ? (
                    <>
                      {getCountryFlag(countryCode)} {getCountryName(countryCode)} avg:{' '}
                      <span className="font-medium text-ink tabular-nums">
                        {result.countryAvg !== null ? result.countryAvg.toFixed(1) : 'n/a'}
                      </span>
                      {countryDelta !== null && (
                        <span
                          className={`ml-1.5 font-medium tabular-nums ${
                            countryDelta >= 0 ? 'text-good' : 'text-bad'
                          }`}
                        >
                          ({countryDelta >= 0 ? '+' : ''}
                          {countryDelta.toFixed(1)})
                        </span>
                      )}
                    </>
                  ) : (
                    'Come back tomorrow for a new prompt.'
                  )}
                </span>
                {result.latencyMs > 0 && (
                  <span className="font-mono text-xs tabular-nums">
                    Scored in {result.latencyMs}ms
                  </span>
                )}
              </div>

              {!result.countedOnLeaderboard && (
                <p className="rounded-lg bg-subtle px-3.5 py-2 text-xs text-muted">
                  Only you can see this score. It was not added to today's leaderboard.
                </p>
              )}
            </section>

            {/* Shareable essay + score card */}
            <section className="space-y-3">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Your X share card (essay saved only in your browser)</span>
                <span className="font-mono">1200x675 PNG</span>
              </div>

              <div className="rounded-2xl overflow-hidden border border-line bg-subtle shadow-xs">
                <canvas
                  ref={canvasRef}
                  className="block w-full h-auto"
                  aria-label="StillSharp shareable essay card"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyCard()}
                  className="inline-flex items-center justify-center rounded-xl bg-ink hover:bg-ink/90 px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  {copyState === 'copied'
                    ? 'Copied!'
                    : copyState === 'fallback'
                      ? 'Downloaded'
                      : 'Copy Card'}
                </button>
                <a
                  href={tweetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-xl border border-ink hover:bg-subtle bg-canvas px-5 py-2.5 text-sm font-semibold text-ink transition-colors"
                >
                  Post on X
                </a>
                <button
                  type="button"
                  onClick={() => void handleDownloadPng()}
                  disabled={downloading}
                  className="inline-flex items-center justify-center rounded-xl border border-line hover:border-line-strong bg-canvas px-4 py-2.5 text-sm font-medium text-ink transition-colors cursor-pointer disabled:opacity-50"
                >
                  {downloading ? 'Saving...' : 'Download PNG'}
                </button>
              </div>

              {shareHint && (
                <p className="rounded-lg bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-900">
                  {shareHint}
                </p>
              )}
            </section>
          </main>
        )}

        <div ref={leaderboardRef}>
          <Leaderboard
            stats={stats}
            loading={statsLoading}
            error={statsError}
            userCountry={result?.country}
            onRefresh={() => void fetchStats()}
          />
        </div>

        <footer className="mt-12 pt-5 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>StillSharp</span>
          <span>No accounts. No essays stored.</span>
        </footer>
      </div>
    </div>
  );
}
