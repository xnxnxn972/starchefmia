/**
 * What a finished score is worth, next to everyone else's: shown on the results screen, on the
 * share card and in the share text.
 *
 * The cut-offs are fixed, not live, and generous on purpose. Checked on 31 Dec 2026 against 4,099
 * finished games by 383 players, counting every player equally, so a few people with hundreds of
 * games don't set the bar. Share of scores at or above each cut-off, all games / games since
 * Quick Service (25 Dec):
 *   4.48  42% / 46%       4.60  9.1% / 15%       4.70  2.6% / 5.7%
 *   4.80  0.2% / 1.3%     4.90  0.04% / 0.5%     5.00  never reached yet (best: 4.96)
 * They all hold on all games, but newer scores run higher: check again when there is more data.
 *
 * A perfect 5.00 is possible: with the regular dishes exactly one menu gets there, for exactly $50.
 * Only that badge has "star" in its title, because 5 stars is the name of the game.
 */
export interface Achievement {
  /** Goes in the play log (meta.achievement). */
  id: 'top50' | 'top10' | 'top5' | 'top1' | 'top01' | 'perfect';
  title: string;
  line: string;
  emoji: string;
}

/** Best first. In hundredths of a star. */
const LADDER: { from: number; achievement: Achievement }[] = [
  { from: 500, achievement: { id: 'perfect', title: '5-Star Chef', line: 'Perfect score', emoji: '🌟' } },
  { from: 490, achievement: { id: 'top01', title: 'Legendary Chef', line: 'Top 0.1% score', emoji: '👑' } },
  { from: 480, achievement: { id: 'top1', title: 'Grand Chef', line: 'Top 1% score', emoji: '🏆' } },
  { from: 470, achievement: { id: 'top5', title: 'Executive Chef', line: 'Top 5% score', emoji: '🥇' } },
  { from: 460, achievement: { id: 'top10', title: 'Head Chef', line: 'Top 10% score', emoji: '🏅' } },
  { from: 448, achievement: { id: 'top50', title: 'Sous Chef', line: 'Better than 50% of players', emoji: '🍳' } },
];

export const ACHIEVEMENTS: Achievement[] = LADDER.map((l) => l.achievement);

/** The highest achievement this score earns, or null below the first one. */
export function achievementFor(hundredths: number): Achievement | null {
  return LADDER.find((l) => hundredths >= l.from)?.achievement ?? null;
}
