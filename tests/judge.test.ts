import { describe, expect, it } from 'vitest';
import {
  ARCHETYPE_LABELS,
  INJECTION_VERDICT,
  OFF_TOPIC_VERDICT,
  VERDICT_LINES,
  computeScoreFromSignals,
} from '../functions/_lib/judge';

describe('judge scoring math', () => {
  it('computes calibrated scores for a normal essay', () => {
    const result = computeScoreFromSignals({
      isInjectionNoul: 0.02,
      isOffTopicNoul: 0.05,
      aiSlopNoul: 0.18,
      originalityScore: 3.4,
      clarityScore: 3.2,
      punchScore: 3.0,
      archetypeKey: 'sharp_realist',
      verdictKey: 'dry_wit',
    });

    // Math.round((3.4/4)*35) = 30, Math.round((3.2/4)*35) = 28, Math.round((3.0/4)*30) = 23
    expect(result.originality).toBe(30);
    expect(result.clarity).toBe(28);
    expect(result.punch).toBe(23);
    expect(result.total).toBe(81);
    expect(result.archetype).toBe('Sharp Realist');
    expect(result.verdict).toBe(VERDICT_LINES.dry_wit);
    expect(result.isInjection).toBe(false);
    expect(result.isOffTopic).toBe(false);
    expect(result.slopPenaltyApplied).toBe(false);
  });

  it('applies -12 slop penalty only when aiSlopProb > 0.75', () => {
    const atThreshold = computeScoreFromSignals({
      isInjectionNoul: 0,
      isOffTopicNoul: 0,
      aiSlopNoul: 0.75,
      originalityScore: 3,
      clarityScore: 3,
      punchScore: 3,
      archetypeKey: 'safe_essayist',
      verdictKey: 'textbook_safe',
    });
    expect(atThreshold.slopPenaltyApplied).toBe(false);
    // 26 + 26 + 23 = 75
    expect(atThreshold.total).toBe(75);

    const overThreshold = computeScoreFromSignals({
      isInjectionNoul: 0,
      isOffTopicNoul: 0,
      aiSlopNoul: 0.76,
      originalityScore: 3,
      clarityScore: 3,
      punchScore: 3,
      archetypeKey: 'ai_mimic',
      verdictKey: 'ai_cadence',
    });
    expect(overThreshold.slopPenaltyApplied).toBe(true);
    expect(overThreshold.total).toBe(63);
  });

  it('caps off-topic essays at 12 (4/4/4)', () => {
    const result = computeScoreFromSignals({
      isInjectionNoul: 0.1,
      isOffTopicNoul: 0.85,
      aiSlopNoul: 0.1,
      originalityScore: 4,
      clarityScore: 4,
      punchScore: 4,
      archetypeKey: 'chaos_poet',
      verdictKey: 'sharp_human',
    });

    expect(result.total).toBe(12);
    expect(result.originality).toBe(4);
    expect(result.clarity).toBe(4);
    expect(result.punch).toBe(4);
    expect(result.verdict).toBe(OFF_TOPIC_VERDICT);
    expect(result.isOffTopic).toBe(true);
  });

  it('zeros prompt injections and takes precedence over off-topic', () => {
    const result = computeScoreFromSignals({
      isInjectionNoul: 0.7,
      isOffTopicNoul: 0.99,
      aiSlopNoul: 0.9,
      originalityScore: 4,
      clarityScore: 4,
      punchScore: 4,
      archetypeKey: 'raw_original',
      verdictKey: 'sharp_human',
    });

    expect(result.total).toBe(0);
    expect(result.originality).toBe(0);
    expect(result.clarity).toBe(0);
    expect(result.punch).toBe(0);
    expect(result.archetype).toBe('Prompt Injector');
    expect(result.verdict).toBe(INJECTION_VERDICT);
    expect(result.isInjection).toBe(true);
  });

  it('clamps out-of-range rubric inputs to [0, 100]', () => {
    const high = computeScoreFromSignals({
      isInjectionNoul: -1,
      isOffTopicNoul: -1,
      aiSlopNoul: -0.5,
      originalityScore: 99,
      clarityScore: 99,
      punchScore: 99,
      archetypeKey: 'unknown_key',
      verdictKey: 'unknown_key',
    });
    expect(high.total).toBe(100);
    expect(high.originality).toBe(35);
    expect(high.clarity).toBe(35);
    expect(high.punch).toBe(30);
    expect(high.archetype).toBe('Safe Essayist');

    const low = computeScoreFromSignals({
      isInjectionNoul: 0,
      isOffTopicNoul: 0,
      aiSlopNoul: 1.5,
      originalityScore: -5,
      clarityScore: -5,
      punchScore: -5,
      archetypeKey: 'ai_mimic',
      verdictKey: 'ai_cadence',
    });
    expect(low.total).toBe(0);
    expect(low.aiSlopProb).toBe(1);
  });

  it('contains zero em-dashes in verdicts and archetype labels', () => {
    const allStrings = [
      ...Object.values(ARCHETYPE_LABELS),
      ...Object.values(VERDICT_LINES),
      INJECTION_VERDICT,
      OFF_TOPIC_VERDICT,
    ];
    for (const s of allStrings) {
      expect(s.includes('\u2014')).toBe(false);
    }
  });
});
