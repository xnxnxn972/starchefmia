import { useEffect, useRef, useState } from 'react';
import { BONUS, bonusCents, BonusOrder, correctCount } from '../engine/bonus';
import { catalog, COURSE_LABEL, getDish } from '../engine/catalog';
import { formatMoney, openCourses, remainingCents, RunState } from '../engine/engine';
import { listJoin } from '../copy';
import { playServeSound } from '../sound';

const BASE = import.meta.env.BASE_URL;
const smallArt = (id: string) => BASE + getDish(id).imageSrc!.replace('dishes/', 'dishes/sm/');

/** How often the time left is saved, so a refresh resumes about where it stopped. */
const SAVE_EVERY_MS = 500;
/** A double tap on "Serve now" must not answer an order that appears under the finger. */
const TAP_GUARD_MS = 300;
/** Give up on the pictures after this long and let the player carry on. */
const LOAD_TIMEOUT_MS = 12_000;

interface Props {
  run: RunState;
  muted: boolean;
  onStart: () => void;
  onAnswer: (order: number, dishId: string, msLeft: number) => void;
  onTick: (msLeft: number) => void;
  onSkip: (outcome: 'skipped' | 'unavailable') => void;
}

/** Loads the pictures before the clock may start (they are fetched while the player reads the offer). */
function usePictures(orders: BonusOrder[]): 'loading' | 'ready' | 'failed' {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const key = orders.map((o) => o.choices.join()).join();
  const kept = useRef<HTMLImageElement[]>([]);
  useEffect(() => {
    let live = true;
    const settle = (s: 'ready' | 'failed') => live && setState((old) => (old === 'loading' ? s : old));
    const load = (src: string) =>
      new Promise<void>((resolve, reject) => {
        const img = new Image();
        kept.current.push(img);
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(src));
        img.src = src;
      });
    Promise.all(orders.flatMap((o) => o.choices).map((id) => load(smallArt(id)))).then(
      () => settle('ready'),
      () => settle('failed'),
    );
    const timer = window.setTimeout(() => settle('failed'), LOAD_TIMEOUT_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

/** Quick Service: three dish names on screen together, each with three pictures to pick from; one tap each, ten seconds in all. */
export function QuickService({ run, muted, onStart, onAnswer, onTick, onSkip }: Props) {
  const bonus = run.bonus!;
  const pictures = usePictures(bonus.orders);
  const playing = bonus.status === 'playing' && pictures === 'ready';

  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden');
  useEffect(() => {
    const sync = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  // The clock. It runs only while the orders are visible, and hands back the time left when it stops.
  const [left, setLeft] = useState(bonus.msLeft);
  const leftRef = useRef(bonus.msLeft);
  const [open, setOpen] = useState(false); // taps count
  const tick = useRef(onTick);
  tick.current = onTick;
  const running = playing && !hidden;
  useEffect(() => {
    if (!running) return;
    const from = leftRef.current;
    let began = 0;
    let saved = from;
    let timer = 0;
    const guard = window.setTimeout(() => {
      began = performance.now();
      setOpen(true);
      timer = window.setInterval(() => {
        const now = Math.max(0, from - (performance.now() - began));
        leftRef.current = now;
        setLeft(now);
        if (now === 0 || saved - now >= SAVE_EVERY_MS) {
          saved = now;
          tick.current(now);
        }
      }, 50);
    }, TAP_GUARD_MS);
    return () => {
      window.clearTimeout(guard);
      window.clearInterval(timer);
      setOpen(false);
      if (began) tick.current(leftRef.current);
    };
  }, [running]);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (playing) firstChoice.current?.focus({ preventScroll: true });
    else headingRef.current?.focus({ preventScroll: true });
  }, [bonus.status, playing]);

  function answer(order: number, id: string) {
    if (!open || bonus.answers[order] !== null) return;
    if (!muted) playServeSound(id === bonus.orders[order].target);
    onAnswer(order, id, leftRef.current);
  }

  if (bonus.status === 'offered' || (bonus.status === 'playing' && pictures !== 'ready')) {
    const waiting = bonus.status === 'playing' && pictures === 'loading';
    const failed = pictures === 'failed';
    return (
      <section className="qs qs-invite" aria-labelledby="qs-title">
        <h2 id="qs-title" ref={headingRef} tabIndex={-1}>
          Quick Service!
        </h2>
        {failed ? (
          <>
            <p>The orders couldn’t load this time. Your meal is safe, so let’s carry on.</p>
            <button type="button" className="btn primary" onClick={() => onSkip('unavailable')}>
              Continue your meal
            </button>
          </>
        ) : (
          <>
            <p>
              Three orders, <strong>{BONUS.totalMs / 1000} seconds</strong>. Read each dish’s name and tap its picture to earn up to{' '}
              {formatMoney(Math.max(...BONUS.rewardCents))} for your meal!
            </p>
            <ul className="qs-ladder" aria-label="Rewards">
              {BONUS.rewardCents.slice(1).map((cents, i) => (
                <li key={cents}>
                  <span>{i + 1} correct</span>
                  <strong>+{formatMoney(cents)}</strong>
                </li>
              ))}
            </ul>
            <p className="qs-rule">You can’t change a choice once you tap it. Misses cost nothing.</p>
            <div className="qs-actions">
              <button type="button" className="btn primary" onClick={onStart} disabled={waiting}>
                {waiting ? 'Getting the orders…' : 'Serve now'}
              </button>
              <button type="button" className="btn secondary" onClick={() => onSkip('skipped')}>
                Skip
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  const done = bonus.status === 'done';
  const right = correctCount(bonus);
  const paid = bonusCents(bonus);
  const rest = openCourses(run).map((c) => COURSE_LABEL[c].toLowerCase());

  return (
    <section className={`qs qs-board${done ? ' done' : ''}`} aria-labelledby="qs-title">
      {done ? (
        <div className="qs-result">
          <h2 id="qs-title" ref={headingRef} tabIndex={-1}>
            {right} of {BONUS.orders} correct
            <span className={`qs-paid${paid ? '' : ' none'}`}>+{formatMoney(paid)}</span>
          </h2>
          <p>
            You have <strong>{formatMoney(remainingCents(run))}</strong> for your {listJoin(rest)}.
          </p>
        </div>
      ) : (
        <div className="qs-clock">
          <h2 id="qs-title" ref={headingRef} tabIndex={-1}>
            Quick Service
          </h2>
          <span className="qs-seconds" role="timer">
            {Math.ceil(left / 1000)}s
          </span>
          <div className={`qs-bar${left <= 2000 ? ' low' : ''}`} aria-hidden="true">
            <span style={{ transform: `scaleX(${left / BONUS.totalMs})` }} />
          </div>
        </div>
      )}

      <ol className="qs-orders">
        {bonus.orders.map((o, row) => {
          const target = getDish(o.target);
          const chosen = bonus.answers[row];
          const settled = done || chosen !== null;
          const ok = chosen === o.target;
          return (
            <li key={o.target} className={`qs-order${settled ? (ok ? ' ok' : ' miss') : ''}`}>
              <p className="qs-name">
                <span>{target.name}</span>
                {/* Only the mark while the clock runs: the words could wrap a long name and move the orders below. */}
                {settled && (
                  <span className="qs-verdict">
                    {ok ? '✓' : '✕'}
                    <span className={done ? undefined : 'sr-only'}>{ok ? ' Served' : chosen === null ? ' Too late' : ' Wrong dish'}</span>
                  </span>
                )}
              </p>
              <div className="qs-choices" role="group" aria-label={`Choices for order ${row + 1}, ${target.name}`}>
                {o.choices.map((id, i) => {
                  const mark = !settled ? '' : id === o.target ? ' right' : id === chosen ? ' wrong' : ' faded';
                  return (
                    <button
                      key={id}
                      ref={row === 0 && i === 0 ? firstChoice : undefined}
                      type="button"
                      className={`qs-choice${mark}`}
                      aria-label={getDish(id).name}
                      aria-pressed={chosen === id}
                      disabled={settled}
                      onClick={() => answer(row, id)}
                    >
                      <img src={smallArt(id)} alt="" width={256} height={256} draggable={false} />
                      {(mark === ' right' || mark === ' wrong') && (
                        <span className="qs-mark" aria-hidden="true">
                          {mark === ' right' ? '✓' : '✕'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
      {done && paid > 0 && (
        <p className="qs-note">
          Leaderboards are for {formatMoney(catalog.config.budgetCents)} menus, so a menu that costs more won’t be ranked.
        </p>
      )}
    </section>
  );
}
