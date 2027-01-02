import { useCallback, useEffect, useRef, useState } from 'react';
import { catalog, COURSE_LABEL, COURSES, getDish } from '../engine/catalog';
import { formatMoney, formatRating, formatStars, remainingCents, RunState, scoreHundredths } from '../engine/engine';
import { loadBest, PersonalBest, recordBest } from '../engine/persist';
import { Table } from './Table';
import { StarIcon } from '../art/icons';
import { copyText, downloadBlob, nativeShare, shareImage, shareMessage, sharesLinkOnly, shareText } from '../share';
import { trackExtra, trackShare, trackShareTap } from '../telemetry';
import { bonusCents } from '../engine/bonus';
import { achievementFor } from '../engine/achievements';
import { creditGame, unlockedIds, wholeStars } from '../engine/progress';
import { AchievementBadge, StarProgress, UnlockBanner } from './Progress';
import { metaTrack } from '../metaPixel';

interface Props {
  run: RunState;
  restaurantName: string;
  onRestaurantName: (s: string) => void;
  onCookAgain: () => void;
  onOpenBoard: () => void;
}

function StarRow({ hundredths }: { hundredths: number }) {
  return (
    <span className="star-row" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, hundredths / 100 - i));
        return (
          <span className="star-cell" key={i}>
            <StarIcon className="star empty" />
            <span className="star-fill" style={{ width: `${fill * 100}%` }}>
              <StarIcon className="star full" />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function Results({ run, restaurantName, onRestaurantName, onCookAgain, onOpenBoard }: Props) {
  const hundredths = scoreHundredths(run.picks);
  const achievement = achievementFor(hundredths);
  const saved = remainingCents(run);
  const bonus = bonusCents(run.bonus);
  const overBudget = run.spentCents > catalog.config.budgetCents;
  const dishes = COURSES.map((c) => run.picks.map(getDish).find((d) => d.course === c)!);

  // Read the previous best once, before this run is recorded.
  const [prevBest] = useState<PersonalBest | null>(() => loadBest());
  const isSameRecord = prevBest?.dishIds.join() === run.picks.join() && prevBest?.hundredths === hundredths;
  const isBest =
    !prevBest ||
    isSameRecord ||
    hundredths > prevBest.hundredths ||
    (hundredths === prevBest.hundredths && saved > prevBest.savedCents);

  // Add this game to the player's total stars (once per game, even across refreshes).
  const [credit] = useState(() => creditGame(run.seed, hundredths));
  useEffect(() => {
    trackExtra('stars_total', wholeStars(credit.after));
    trackExtra('unlocked_count', unlockedIds(credit.after).length);
    trackExtra('achievement', achievement?.id ?? 'none');
    if (credit.newlyUnlocked.length) trackExtra('new_unlocks', credit.newlyUnlocked.map((d) => d.id));
  }, [run.seed]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    recordBest({ hundredths, savedCents: saved, dishIds: run.picks, date: new Date().toISOString().slice(0, 10) });
  }, [run.seed]); // eslint-disable-line react-hooks/exhaustive-deps

  const [shareStatus, setShareStatus] = useState<string>('');
  const [fallback, setFallback] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [cardUrl, setCardUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  // The picture card, drawn before it's needed: drawing it after the tap can take long enough on a
  // slow phone for the browser to refuse to open the share sheet. Redrawn when the name changes.
  const linkOnly = sharesLinkOnly();
  const card = useRef<{ name: string; image: Promise<Blob | null>; ready?: Blob | null } | null>(null);
  const drawCard = useCallback(() => {
    if (card.current?.name !== restaurantName) {
      const drawn: NonNullable<typeof card.current> = {
        name: restaurantName,
        image: shareImage(run.picks, restaurantName, run.budgetCents).catch(() => null),
      };
      card.current = drawn;
      void drawn.image.then((b) => (drawn.ready = b));
    }
    return card.current!;
  }, [run.picks, run.budgetCents, restaurantName]);
  useEffect(() => {
    if (linkOnly) return; // iPhones share the link, so they only need the picture for saving
    const t = setTimeout(drawCard, 500);
    return () => clearTimeout(t);
  }, [drawCard, linkOnly]);

  // On iPhones a page inside Facebook or Instagram can't save files, but a long press on a picture can.
  useEffect(() => {
    if (!fallback || !linkOnly) return;
    let url: string | null = null;
    let gone = false;
    const t = setTimeout(async () => {
      const image = await drawCard().image;
      if (gone || !image) return;
      url = URL.createObjectURL(image);
      setCardUrl(url);
    }, 300);
    return () => {
      gone = true;
      clearTimeout(t);
      if (url) URL.revokeObjectURL(url);
      setCardUrl(null);
    };
  }, [fallback, linkOnly, drawCard]);

  async function onShare() {
    trackShareTap();
    setBusy(true);
    setShareStatus('');
    const drawn = linkOnly ? null : drawCard();
    // Only wait if it isn't ready yet, so the share sheet normally opens straight from the tap.
    const image = drawn ? (drawn.ready !== undefined ? drawn.ready : await drawn.image) : null;
    const { outcome, sent, ms, error } = await nativeShare(shareMessage(run.picks, restaurantName), image);
    setBusy(false);
    trackShare(outcome);
    if (sent) trackExtra('share_sent', sent);
    trackExtra('share_ms', ms);
    if (error) trackExtra('share_error', error);
    if (outcome === 'shared') {
      metaTrack('AddToWishlist');
      setFallback(false);
      setShareStatus('Shared.');
      return;
    }
    // Closed without sharing, or no share sheet at all: always leave a way that works.
    setFallback(true);
    setShareStatus(outcome === 'cancelled' ? 'You can also copy it and paste it to a friend.' : 'Sharing isn’t available here, but you can copy it.');
  }

  async function onCopy() {
    const ok = await copyText(shareText(run.picks, restaurantName));
    if (ok) {
      trackShare('copied');
      metaTrack('AddToWishlist');
    }
    setCopyFailed(!ok);
    setShareStatus(ok ? 'Copied. Paste it in a message to a friend.' : 'Copy failed. Select the text below instead.');
  }

  async function onDownload() {
    const image = await drawCard().image;
    if (image) {
      downloadBlob(image, 'my-opening-night-menu.png');
      trackShare('downloaded');
      metaTrack('AddToWishlist');
      setShareStatus('Picture saved.');
    } else setShareStatus('Could not create the picture on this device.');
  }

  return (
    <section className="results" aria-labelledby="results-title">
      <h1 id="results-title" className="results-title" tabIndex={-1} ref={headingRef}>
        {restaurantName.trim() || 'Opening night'}
      </h1>

      <div className="score-block">
        <p className="score">
          <span className="score-num">{formatStars(hundredths)}</span>
          <span className="score-of"> / 5</span>
          <span className="sr-only"> stars</span>
        </p>
        <StarRow hundredths={hundredths} />
        {achievement && <AchievementBadge achievement={achievement} />}
        <p className="score-sub">
          Spent {formatMoney(run.spentCents)} · {formatMoney(saved)} saved ·{' '}
          <span className="best-line">
            {isBest ? <strong>Personal best!</strong> : <>Best: {formatStars(prevBest!.hundredths)}</>}
          </span>
        </p>
        {bonus > 0 && <p className="bonus-line">Includes {formatMoney(bonus)} from Quick Service</p>}
      </div>

      <UnlockBanner dishes={credit.newlyUnlocked} before={credit.before} />
      <StarProgress totalHundredths={credit.after} gained={credit.counted ? credit.after - credit.before : undefined} />

      {/* Actions right under the score, so Cook again is above the fold; menu details follow. */}
      <label className="name-field">
        <span>Name your restaurant (optional, for sharing)</span>
        <input
          type="text"
          maxLength={40}
          value={restaurantName}
          placeholder="e.g. The Linen Table"
          onChange={(e) => onRestaurantName(e.target.value)}
        />
      </label>

      <div className="results-actions">
        <button type="button" className="btn primary" onClick={onCookAgain}>
          Cook again
        </button>
        <button type="button" className="btn secondary" onClick={onShare} disabled={busy}>
          {busy ? 'Preparing…' : 'Share menu'}
        </button>
        <button type="button" className="btn secondary" onClick={onOpenBoard}>
          {overBudget ? 'See leaderboard' : 'Post to leaderboard'}
        </button>
      </div>

      <p className="share-status" role="status">
        {shareStatus}
      </p>
      {fallback && (
        <div className="share-fallback">
          <button type="button" className="btn secondary" onClick={onCopy}>
            Copy message and link
          </button>
          {!linkOnly && (
            <button type="button" className="btn secondary" onClick={onDownload}>
              Save picture
            </button>
          )}
          {copyFailed && <textarea readOnly rows={6} value={shareText(run.picks, restaurantName)} aria-label="Share text" />}
          {cardUrl && (
            <figure className="share-card">
              <img src={cardUrl} width={1080} height={1350} alt="Your menu card, with your score and five dishes" />
              <figcaption>Press and hold the picture to save it</figcaption>
            </figure>
          )}
        </div>
      )}
      <Table picks={run.picks} compact />

      <table className="menu-card">
        <caption>Your five-course menu</caption>
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">Dish</th>
            <th scope="col" className="num">Cost</th>
            <th scope="col" className="num">Stars</th>
          </tr>
        </thead>
        <tbody>
          {dishes.map((d) => (
            <tr key={d.id}>
              <th scope="row">{COURSE_LABEL[d.course]}</th>
              <td>
                {d.name}
                <span className="menu-cuisine"> · {d.cuisine}</span>
              </td>
              <td className="num">{formatMoney(d.costCents)}</td>
              <td className="num">{formatRating(d.ratingTenths)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td>Average of five courses</td>
            <td className="num">{formatMoney(run.spentCents)}</td>
            <td className="num">{formatStars(hundredths)}</td>
          </tr>
        </tfoot>
      </table>

    </section>
  );
}
