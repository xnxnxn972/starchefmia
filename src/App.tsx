import { useEffect, useReducer, useRef, useState } from 'react';
import { catalog, COURSE_SHORT, getDish } from './engine/catalog';
import {
  answerBonus,
  continueAfterBonus,
  finishReveal,
  finishServing,
  formatMoney,
  isLegal,
  newRun,
  purchase,
  remainingCents,
  RunState,
  skipBonus,
  startBonus,
  tickBonus,
  type Offer,
} from './engine/engine';
import { bonusCents, BONUS, correctCount, isBonusGame } from './engine/bonus';
import { loadPrefs, loadRun, mealsPlayed, Prefs, recordMeal, saveRun, savePrefs, loadBest, type PersonalBest } from './engine/persist';
import { freshSeed } from './engine/rng';
import { trackExtra, trackGameEnd, trackGameStart, trackPick } from './telemetry';
import { metaGameStart } from './metaPixel';
import { playRevealSound, unlockAudio } from './sound';
import { Table } from './components/Table';
import { Inspiration } from './components/Inspiration';
import { Offers } from './components/Offers';
import { QuickService } from './components/QuickService';
import { Results } from './components/Results';
import { HelpDialog, SettingsDialog } from './components/Dialogs';
import { LeaderboardScreen } from './components/LeaderboardScreen';
import { CHEF_NAME, TIMING } from './config';
import { inspirationAnnouncement, miaFor } from './copy';
import { formatStars, scoreHundredths } from './engine/engine';
import { loadStars, unlockedIds } from './engine/progress';
import { StarProgress } from './components/Progress';

interface State {
  run: RunState | null;
  selected: string | null;
  lastServed: string | null;
  announce: string;
  /** The turn just served. Its labels stay on screen while the food is placed; the next
   *  turn's offer is already drawn (and saved) but must not show until its reveal. */
  prevOffer: Offer | null;
}

type Action =
  | { type: 'start'; seed: number; unlocked: string[]; bonus: boolean }
  | { type: 'select'; id: string | null }
  | { type: 'commit'; id: string }
  | { type: 'servingDone' }
  | { type: 'bonusStart' }
  | { type: 'bonusAnswer'; order: number; id: string; msLeft: number }
  | { type: 'bonusTick'; msLeft: number }
  | { type: 'bonusSkip'; outcome: 'skipped' | 'unavailable' }
  | { type: 'bonusContinue' }
  | { type: 'revealDone'; turn: number }
  | { type: 'quit' };

/** Puts a bonus step into the state, announcing the result when it was the last one. */
function settled(state: State, run: RunState): State {
  if (run === state.run) return state;
  if (run.bonus?.status !== 'done') return { ...state, run };
  const paid = bonusCents(run.bonus);
  return { ...state, run, announce: `${correctCount(run.bonus)} of ${BONUS.orders} correct. ${formatMoney(paid)} added. ${formatMoney(remainingCents(run))} left.` };
}

/** Our own testing browsers (?dev=1) can add &bonus=1 to get Quick Service in every game. */
function bonusForced(): boolean {
  try {
    return localStorage.getItem('sc.dev') === '1' && new URLSearchParams(location.search).get('bonus') === '1';
  } catch {
    return false;
  }
}

function reducer(state: State, action: Action): State {
  const run = state.run;
  switch (action.type) {
    case 'start': {
      const r = newRun(action.seed, action.unlocked, action.bonus);
      return { run: r, selected: null, lastServed: null, announce: '', prevOffer: null };
    }
    case 'select':
      if (!run || run.phase !== 'choosing') return state;
      if (action.id && !run.offer?.dishIds.includes(action.id)) return state;
      return { ...state, selected: action.id };
    case 'commit': {
      if (!run || run.phase !== 'choosing') return state; // stale / double confirm
      const res = purchase(run, action.id);
      if (!res.ok) return state;
      const d = getDish(action.id);
      return {
        run: res.run,
        selected: null,
        lastServed: action.id,
        prevOffer: run.offer,
        announce: `Served ${d.name} as ${COURSE_SHORT[d.course]}. ${formatMoney(remainingCents(res.run))} left.`,
      };
    }
    case 'servingDone': {
      if (!run || run.phase !== 'serving') return state;
      const next = finishServing(run);
      return {
        ...state,
        run: next,
        announce:
          next.phase === 'results'
            ? `Menu complete. ${formatStars(scoreHundredths(next.picks))} out of 5 stars.`
            : next.phase === 'bonus'
              ? 'Quick Service! A chance to earn up to $5 for your meal.'
              : state.announce,
      };
    }
    case 'bonusStart':
      return run ? { ...state, run: startBonus(run), announce: '' } : state;
    case 'bonusAnswer':
      return run ? settled(state, answerBonus(run, action.order, action.id, action.msLeft)) : state;
    case 'bonusTick':
      return run ? settled(state, tickBonus(run, action.msLeft)) : state;
    case 'bonusSkip':
      return run ? { ...state, run: skipBonus(run, action.outcome) } : state;
    case 'bonusContinue':
      return run ? { ...state, run: continueAfterBonus(run) } : state;
    case 'revealDone': {
      if (!run || run.phase !== 'revealing' || run.offer?.turn !== action.turn) return state;
      const next = finishReveal(run);
      return { ...state, run: next, announce: inspirationAnnouncement(next) };
    }
    case 'quit':
      return { run: null, selected: null, lastServed: null, announce: '', prevOffer: null };
  }
}

function initState(): State & { restoreFailed: boolean } {
  const r = loadRun();
  if (r.kind === 'ok') {
    return { run: r.run, selected: null, lastServed: r.run.picks[r.run.picks.length - 1] ?? null, announce: '', prevOffer: null, restoreFailed: false };
  }
  return { run: null, selected: null, lastServed: null, announce: '', prevOffer: null, restoreFailed: r.kind === 'invalid' };
}

function useSystemReducedMotion() {
  const [v, setV] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const fn = () => setV(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return v;
}

export function App() {
  const [init] = useState(initState);
  const [state, dispatch] = useReducer(reducer, init);
  const [restoreFailed, setRestoreFailed] = useState(init.restoreFailed);
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [helpOpen, setHelpOpen] = useState(false);

  // The leaderboards are their own screen at #leaderboard, so the phone's back button closes them.
  const [boardOpen, setBoardOpen] = useState(() => typeof location !== 'undefined' && location.hash === '#leaderboard');
  const boardPushed = useRef(false);
  useEffect(() => {
    const sync = () => setBoardOpen(location.hash === '#leaderboard');
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  function openBoard() {
    boardPushed.current = true;
    location.hash = 'leaderboard';
  }
  function closeBoard() {
    if (boardPushed.current) {
      boardPushed.current = false;
      history.back(); // undo our own history entry, same as the phone's back button
    } else {
      // Arrived straight on #leaderboard: drop the hash without leaving the site.
      history.replaceState(null, '', location.pathname + location.search);
      setBoardOpen(false);
    }
  }
  const [settingsOpen, setSettingsOpen] = useState(false);
  const systemReduced = useSystemReducedMotion();
  const reduceMotion = systemReduced || prefs.reduceMotion;
  const { run, selected, lastServed } = state;

  // Persist every engine state change (offer is saved before its reveal animation plays).
  useEffect(() => {
    if (run) saveRun(run);
  }, [run]);

  useEffect(() => savePrefs(prefs), [prefs]);

  // Play log. Effects keyed on engine state, so the pure reducer stays pure and a
  // restored game updates its own row (the row id derives from the run's seed).
  const seed = run?.seed;
  useEffect(() => {
    if (!run) return;
    trackGameStart(run.seed, { resumed: true, picks: run.picks.length, spentCents: run.spentCents });
  }, [seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickCount = run?.picks.length ?? 0;
  useEffect(() => {
    if (!run || pickCount === 0) return;
    trackPick(pickCount, run.spentCents, run.picks, run.picks.map((id) => getDish(id).course));
  }, [seed, pickCount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (run?.phase === 'results') trackGameEnd(scoreHundredths(run.picks), run.spentCents);
  }, [seed, run?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // The bonus comes in the player's 2nd game and every 4th after it; games count from their third dish.
  useEffect(() => {
    if (run && pickCount >= BONUS.afterPick) recordMeal(run.seed);
  }, [seed, pickCount]); // eslint-disable-line react-hooks/exhaustive-deps
  const bonus = run?.bonus;
  const bonusStatus = bonus?.status;
  useEffect(() => {
    if (!bonus || bonus.status === 'due') return;
    if (bonus.status === 'done') {
      trackExtra('bonus', bonus.outcome);
      if (bonus.outcome === 'played') {
        trackExtra('bonus_correct', correctCount(bonus));
        trackExtra('bonus_cents', bonusCents(bonus));
        trackExtra('bonus_ms_left', Math.round(bonus.msLeft));
      }
    } else trackExtra('bonus', bonus.status);
  }, [seed, bonusStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  // The bonus screens start at the top of the page, and so does the meal after them.
  const inBonus = run?.phase === 'bonus';
  const wasInBonus = useRef(inBonus);
  useEffect(() => {
    if (inBonus || wasInBonus.current) window.scrollTo(0, 0);
    wasInBonus.current = inBonus;
  }, [inBonus, bonusStatus]);
  const named = prefs.restaurantName.trim().length > 0;
  useEffect(() => {
    if (run?.phase === 'results') trackExtra('named', named);
  }, [named, run?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Turn-transition timers. They only advance phases; offers are drawn in the reducer.
  const phase = run?.phase;
  const turn = run?.offer?.turn ?? 0;
  useEffect(() => {
    if (phase === 'serving') {
      const t = window.setTimeout(
        () => dispatch({ type: 'servingDone' }),
        reduceMotion ? TIMING.reducedMs : TIMING.serveMs + TIMING.servePauseMs,
      );
      return () => window.clearTimeout(t);
    }
    if (phase === 'revealing') {
      const t = window.setTimeout(() => dispatch({ type: 'revealDone', turn }), reduceMotion ? TIMING.reducedMs : TIMING.revealMs);
      return () => window.clearTimeout(t);
    }
  }, [phase, turn, reduceMotion]);

  // Reveal sound: only for reveals the player caused (Start cooking / Serve), never for a
  // game restored on load, and not with reduced motion (the labels don't roll then).
  const userActed = useRef(false);
  useEffect(() => {
    if (phase === 'revealing' && userActed.current && !prefs.muted && !reduceMotion) playRevealSound();
  }, [phase, turn]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleMute() {
    unlockAudio();
    setPrefs((p) => ({ ...p, muted: !p.muted }));
    trackExtra('sound_muted', !prefs.muted);
  }

  // Move focus to the offers once a reveal settles, so keyboard users land on the choices.
  const offersRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase === 'choosing') offersRef.current?.querySelector<HTMLButtonElement>('.offer:not(:disabled)')?.focus({ preventScroll: true });
  }, [phase, turn]);
  // Height of the dish list when Serve was tapped, held until the next list appears.
  const [holdHeight, setHoldHeight] = useState<number | null>(null);
  useEffect(() => {
    if (phase === 'choosing' || !phase) setHoldHeight(null);
  }, [phase, turn]);

  function start() {
    unlockAudio();
    userActed.current = true;
    setRestoreFailed(false);
    const s = freshSeed();
    trackGameStart(s);
    metaGameStart();
    const mealNumber = mealsPlayed() + 1;
    trackExtra('meal_no', mealNumber);
    dispatch({
      type: 'start',
      seed: s,
      unlocked: unlockedIds(loadStars().totalHundredths),
      bonus: isBonusGame(mealNumber) || bonusForced(),
    });
    window.scrollTo(0, 0);
  }

  const mia = miaFor(run, selected, lastServed);

  if (boardOpen) {
    return (
      <LeaderboardScreen
        onBack={closeBoard}
        refreshKey={run ? `${run.seed}-${run.phase}` : 'none'}
        entry={
          run?.phase === 'results' && run.spentCents <= catalog.config.budgetCents
            ? {
                score: scoreHundredths(run.picks),
                dishIds: run.picks,
                restaurantName: prefs.restaurantName,
                onRestaurantName: (s) => setPrefs((p) => ({ ...p, restaurantName: s })),
              }
            : undefined
        }
        overBudget={run?.phase === 'results' && run.spentCents > catalog.config.budgetCents}
      />
    );
  }

  if (!run) {
    return (
      <Intro
        onBoard={openBoard}
        onStart={start}
        restoreFailed={restoreFailed}
        miaLine={mia.line}
        onHelp={() => setHelpOpen(true)}
        helpOpen={helpOpen}
        onCloseHelp={() => setHelpOpen(false)}
      />
    );
  }

  const remaining = remainingCents(run);
  const selDish = selected ? getDish(selected) : null;
  const selLegal = selected ? isLegal(run, selected) : false;
  const pickNo = Math.min(run.picks.length + (run.phase === 'serving' ? 0 : 1), catalog.config.picks);
  const servedCourse = run.phase === 'serving' && lastServed ? getDish(lastServed).course : null;
  // While the food is placed, keep the turn just played on screen; the next offer waits for its reveal.
  const shownOffer = run.phase === 'serving' ? state.prevOffer : run.offer;

  return (
    <div className={`app${reduceMotion ? ' reduce-motion' : ''}${run.phase === 'results' ? ' at-results' : ''}${inBonus ? ' at-bonus' : ''}${bonusStatus === 'playing' ? ' is-playing' : ''}`}>
      <header className="topbar">
        <div className="pill budget" aria-label={`${formatMoney(remaining)} left`}>
          <WalletIcon /> <strong>{formatMoney(remaining)}</strong>
          <span className="pill-long">&nbsp;left</span>
        </div>
        <div className="pill progress" aria-label={run.phase === 'results' ? 'Menu complete' : `Pick ${pickNo} of 5`}>
          <ForkIcon />{' '}
          {run.phase === 'results' ? (
            <>
              <span className="pill-long">Complete</span>
              <span className="pill-short">5/5</span>
            </>
          ) : (
            <span>
              <span className="pill-long">Pick&nbsp;</span>
              {pickNo}
              <span className="pill-long">&nbsp;of 5</span>
              <span className="pill-short">/5</span>
            </span>
          )}
        </div>
        {/* No side doors while the clock may be running. */}
        {!inBonus && <div className="topbar-actions">
          <button type="button" className="icon-btn" onClick={openBoard} aria-label="Leaderboards" title="Leaderboards">
            <TrophyIcon />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleMute}
            aria-pressed={prefs.muted}
            aria-label={prefs.muted ? 'Turn sound on' : 'Mute sound'}
            title={prefs.muted ? 'Turn sound on' : 'Mute sound'}
          >
            {prefs.muted ? <SoundOffIcon /> : <SoundOnIcon />}
          </button>
          <button type="button" className="icon-btn" onClick={() => setHelpOpen(true)} aria-label="How to play">
            ?
          </button>
          <button type="button" className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <GearIcon />
          </button>
        </div>}
      </header>

      <main className="layout">
        <div className="scene">
          <SceneHead line={mia.line} mood={mia.mood} />
          <Table picks={run.picks} previewCourse={selDish?.course} servedCourse={servedCourse} />
        </div>

        <div className="play">
          {run.phase === 'results' ? (
            <Results
              run={run}
              restaurantName={prefs.restaurantName}
              onRestaurantName={(s) => setPrefs((p) => ({ ...p, restaurantName: s }))}
              onCookAgain={start}
              onOpenBoard={openBoard}
            />
          ) : run.phase === 'bonus' ? (
            <QuickService
              run={run}
              muted={prefs.muted}
              onStart={() => {
                unlockAudio();
                dispatch({ type: 'bonusStart' });
              }}
              onAnswer={(order, id, msLeft) => dispatch({ type: 'bonusAnswer', order, id, msLeft })}
              onTick={(msLeft) => dispatch({ type: 'bonusTick', msLeft })}
              onSkip={(outcome) => {
                userActed.current = true;
                dispatch({ type: 'bonusSkip', outcome });
              }}
            />
          ) : shownOffer ? (
            <>
              <Inspiration offer={shownOffer} revealing={run.phase === 'revealing'} reduceMotion={reduceMotion} />
              {/* Dishes only while choosing: gone the moment Serve is tapped, back once the labels stop.
                  The wrapper keeps its height meanwhile so the page doesn't jump. */}
              <div ref={offersRef} className="offers-wrap" style={holdHeight ? { minHeight: holdHeight } : undefined}>
                {run.phase === 'choosing' && (
                  <Offers
                    run={run}
                    selected={selected}
                    disabled={run.phase !== 'choosing'}
                    onSelect={(id) => dispatch({ type: 'select', id })}
                  />
                )}
              </div>
            </>
          ) : null}
        </div>
      </main>

      {inBonus && bonusStatus === 'done' && (
        <footer className="actionbar">
          <button
            type="button"
            className="btn primary serve"
            onClick={() => {
              unlockAudio();
              userActed.current = true;
              dispatch({ type: 'bonusContinue' });
            }}
          >
            Continue your meal
          </button>
        </footer>
      )}

      {run.phase !== 'results' && !inBonus && (
        <footer className="actionbar">
          <p className="after-note">
            {selDish && selLegal ? `${formatMoney(remaining - selDish.costCents)} left after serving` : `${formatMoney(remaining)} to spend`}
          </p>
          <button
            type="button"
            className="btn primary serve"
            disabled={!selDish || !selLegal || run.phase !== 'choosing'}
            onClick={() => {
              if (!selected) return;
              setHoldHeight(offersRef.current?.offsetHeight ?? null);
              unlockAudio();
              userActed.current = true;
              dispatch({ type: 'commit', id: selected });
            }}
          >
            {run.phase === 'revealing'
              ? 'Finding inspiration…'
              : run.phase === 'serving'
                ? 'Serving…'
                : selDish
                  ? `Serve ${COURSE_SHORT[selDish.course]} · ${formatMoney(selDish.costCents)}`
                  : 'Choose a dish'}
          </button>
        </footer>
      )}

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {state.announce}
      </div>

      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        reduceMotion={prefs.reduceMotion}
        systemReduced={systemReduced}
        onReduceMotion={(v) => setPrefs((p) => ({ ...p, reduceMotion: v }))}
        muted={prefs.muted}
        onToggleMute={toggleMute}
        onNewRun={() => {
          setSettingsOpen(false);
          start();
        }}
        onQuit={() => {
          setSettingsOpen(false);
          saveRun(null);
          dispatch({ type: 'quit' });
        }}
      />
    </div>
  );
}

export function Intro(props: {
  onStart: () => void;
  restoreFailed: boolean;
  miaLine: string;
  onHelp: () => void;
  onBoard: () => void;
  helpOpen: boolean;
  onCloseHelp: () => void;
}) {
  // Read after mount so the first render matches the pre-rendered HTML exactly (hydration).
  const [best, setBest] = useState<PersonalBest | null>(null);
  const [stars, setStars] = useState<number | null>(null);
  useEffect(() => {
    setBest(loadBest());
    setStars(loadStars().totalHundredths);
  }, []);
  const preview = ['in-main-02', 'fr-soup-02', 'it-appetizer-01', 'mx-salad-02', 'jp-dessert-02'];
  return (
    <main className="intro">
      <div className="scene intro-scene">
        <SceneHead line={props.miaLine} mood="welcome" />
        <div className="brand">
          <ToqueIcon />
          <h1>
            <span className="brand-name">
              Chef Mia’s <span className="nowrap">5-Star Restaurant</span>
            </span>
          </h1>
          <p className="brand-studio">by {catalog.studio}</p>
        </div>
        <div className="intro-table" aria-hidden="true">
          <Table picks={preview} compact />
        </div>
      </div>
      {/* Beside the scene on wide screens (so Start is above the fold), below it on phones. */}
      <div className="intro-pitch">
        <p className="tagline">Five picks. Fifty dollars. Your five-star dinner.</p>
        <p className="intro-explain">Build five courses within $50. Your choices become your restaurant’s rating.</p>
        {props.restoreFailed && (
          <p className="notice" role="status">
            Your previous table couldn’t be restored, so let’s start a fresh one.
          </p>
        )}
        <button type="button" className="btn primary big" onClick={props.onStart}>
          Start cooking
        </button>
        <div className="intro-links">
          <button type="button" className="link-btn" onClick={props.onHelp}>
            How to play
          </button>
          <button type="button" className="link-btn" onClick={props.onBoard}>
            Leaderboard
          </button>
        </div>
        {best && <p className="best-line">Personal best: {formatStars(best.hundredths)} / 5</p>}
        {stars !== null && <StarProgress totalHundredths={stars} />}
        <p className="fineprint">
          Prices and ratings are fictional game values. <a href="./privacy/">Privacy</a>
        </p>
      </div>
      <AboutGame />
      <HelpDialog open={props.helpOpen} onClose={props.onCloseHelp} />
    </main>
  );
}

/**
 * Real, crawlable text about the game, below the Start button. It is part of the
 * pre-rendered HTML (tools/prerender.mjs), so search engines read it without
 * running any JavaScript. Keep it true to the game: every fact here is checkable.
 */
/** Static pages built by tools/gen_cuisine_pages.mjs (public/cuisine/<slug>/). */
const CUISINE_PAGES = ['Italian', 'French', 'Japanese', 'Indian', 'Mexican', 'American'];
/** Article pages built by tools/gen_articles.mjs (public/<slug>/). */
const MENU_GUIDES: [string, string][] = [
  ['five-course-meal-menu', 'Five-course meal menu: the order of courses, with example menus'],
  ['french-meal-courses', 'The courses of a French meal, in order'],
  ['italian-meal-courses', 'Italian meal courses: antipasto, primo, secondo and dolce'],
  ['kaiseki-dinner', 'What is a kaiseki dinner? Japanese courses explained'],
  ['budget-dinner-party-menu', 'Dinner party menu on a budget: where to splurge and where to save'],
];

function AboutGame() {
  return (
    <section className="about" aria-labelledby="about-title">
      <h2 id="about-title">A free restaurant menu game you can play in your browser</h2>
      <p>
        You are opening a restaurant, and tonight is opening night. Chef Mia hands you a budget of $50 per guest. Your job is to
        build a five-course dinner (appetizer, soup, salad, main course and dessert) and see how many stars your menu earns.
      </p>
      <h3>How to play</h3>
      <ol>
        <li>Each turn, Chef Mia reveals today’s inspiration: a cuisine and an ingredient, such as Italian and lemon or Indian and mango.</li>
        <li>Pick one of the matching dishes. Every dish shows its course, its cost and its star rating.</li>
        <li>Serve it to fill that course. Courses can be filled in any order, but a served course is final.</li>
        <li>After five picks, your restaurant’s rating is the average of your five dishes, shown to two decimals.</li>
      </ol>
      <p>
        The game always keeps enough money aside to finish every course, so the strategy is choosing when to spend on a
        five-star dish and when to save. A perfect 5.00 menu exists, but you will need luck to be offered it.
      </p>
      <h3>What’s on the menu</h3>
      <p>
        90 illustrated dishes from six cuisines: Italian, French, Japanese, Indian, Mexican and American, built from 25
        ingredients, from butter chicken and beef bourguignon to tiramisu and strawberry daifuku. A game takes about a minute
        and a half, so it is easy to cook again and chase a better score.
      </p>
      <p className="cuisine-links">
        Browse every dish and the best $50 menu for each cuisine:{' '}
        {CUISINE_PAGES.map((c, i) => (
          <span key={c}>
            {i > 0 && ' · '}
            <a href={`./cuisine/${c.toLowerCase()}/`}>{c}</a>
          </span>
        ))}
      </p>
      <h3>Tips for a five-star menu</h3>
      <ul>
        <li>
          The best dish is not always the most expensive. Ten dishes are rated a perfect 5.0, and some of them are cheap:
          an Indian tomato shorba for $4, a Japanese spinach sesame salad for $7, a French chocolate mousse for $9.
        </li>
        <li>
          Spend where a few dollars buy a whole star. Upgrading a soup or salad often adds a full star for well under $10, while
          the priciest main courses add far less per dollar.
        </li>
        <li>
          Courses can be filled in any order. If a great dessert comes up on the first turn, take it, and keep the main
          course for later.
        </li>
        <li>
          With $50 and the regular dishes, there is only one perfect 5.00 menu, and it costs exactly $50: mushroom
          arancini, tomato shorba, spinach sesame salad, butter chicken and chocolate mousse. Getting it takes the right inspirations and a little luck.
        </li>
      </ul>
      <h3>Collect stars, unlock reward dishes</h3>
      <p>
        Every finished game adds its rating to your total stars, saved on your device. Reach 20, 50, 100, 200, 500 and
        1,000 stars to unlock six reward dishes, one from each cuisine, from guacamole to Chef Mia’s chicken biryani. Each
        one gives more stars per dollar than the regular menu, and it joins the dishes Chef Mia can offer you.
      </p>
      <h3>Leaderboards and sharing</h3>
      <p>
        After each game you can post your rating under any name you like and see where it ranks today, this week, this month
        and of all time. Posting is optional. Your personal best is kept on your device, and you can share your finished
        menu as a picture so friends can try to beat it.
      </p>
      <h3>Play anywhere</h3>
      <p>
        Chef Mia’s 5-Star Restaurant works on phones, tablets and computers with no download or sign-up. Add it to your home
        screen to play it like an app, even offline. There are no ads, no chat and nothing to buy, so it suits all ages. To
        find it again, or to tell a friend, the address is starchefmia.com.
      </p>
      <h3>Menu guides</h3>
      <p>Planning a real dinner? These guides explain how a multi-course meal works, with menus from the game.</p>
      <ul>
        {MENU_GUIDES.map(([slug, label]) => (
          <li key={slug}>
            <a href={`./${slug}/`}>{label}</a>
          </li>
        ))}
        <li>
          <a href="./free-cooking-game/">Questions about the game, answered</a>
        </li>
        <li>
          <a href="./chef-mia/">Meet Chef Mia, your host</a>
        </li>
      </ul>
      <p className="fineprint">Made by 5 Star Studios. Dish prices and ratings are fictional game values.</p>
    </section>
  );
}

/** Wall + Chef Mia come from the background image; only her speech bubble and name tag are live elements. */
function SceneHead({ line, mood }: { line: string; mood: string }) {
  return (
    <div className={`scene-head mood-${mood}`}>
      <p className="bubble" key={line} aria-hidden="true">
        {line}
      </p>
      <span className="mia-tag">{CHEF_NAME}</span>
    </div>
  );
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function SoundOnIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function SoundOffIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function WalletIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
      <path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V7zm0 0 11-3v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="16" cy="13.5" r="1.4" fill="currentColor" />
    </svg>
  );
}
function ForkIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
      <path d="M7 3v7m-2-7v5a2 2 0 0 0 4 0V3M7 10v11M16 3c-2 1.5-2.5 5-2.5 7.5H16V21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function ToqueIcon() {
  return (
    <svg viewBox="0 0 64 56" className="toque" aria-hidden="true">
      <path
        d="M16 40c-8-2-12-9-9-16 3-6 10-8 15-5 2-7 8-11 15-10 7 1 11 6 12 12 6-3 13 1 14 8 1 7-4 12-11 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path d="M16 40v8h36v-8" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" />
    </svg>
  );
}
