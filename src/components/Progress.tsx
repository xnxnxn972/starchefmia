import { DishArt } from '../art/FoodArt';
import { StarIcon } from '../art/icons';
import { Achievement } from '../engine/achievements';
import { Dish } from '../engine/catalog';
import { formatMoney, formatRating } from '../engine/engine';
import { goalProgress, nextUnlock, wholeStars } from '../engine/progress';

/** "Head Chef / Top 10% score", right under the stars. */
export function AchievementBadge({ achievement }: { achievement: Achievement }) {
  return (
    <p className={`achievement ${achievement.id}`}>
      <span className="achievement-emoji" aria-hidden="true">
        {achievement.emoji}
      </span>
      <strong>{achievement.title}</strong>
      <span className="achievement-line">{achievement.line}</span>
    </p>
  );
}

/** "Total stars 137 · 63 more to unlock Salmon Sushi Rolls", with a bar toward that milestone. */
export function StarProgress({ totalHundredths, gained }: { totalHundredths: number; gained?: number }) {
  const total = wholeStars(totalHundredths);
  const next = nextUnlock(totalHundredths);
  return (
    <div className="star-progress">
      <p className="star-total">
        <StarIcon /> <strong>{total.toLocaleString('en-US')}</strong> total stars
        {gained ? <span className="star-gained"> (+{(gained / 100).toFixed(2)})</span> : null}
      </p>
      <div className="star-bar" aria-hidden="true">
        <span style={{ width: `${goalProgress(totalHundredths) * 100}%` }} />
      </div>
      <p className="star-next">
        {next
          ? `${next.starsLeft.toLocaleString('en-US')} more to unlock ${next.dish.name} (at ${next.dish.unlockStars!.toLocaleString('en-US')} stars)`
          : 'Every reward dish unlocked. Chef Mia is impressed!'}
      </p>
    </div>
  );
}

/** "Congratulations on reaching 50 stars! You unlocked Lemon Tart", or "New reward dish!" for one added below a total the player already had. */
export function UnlockBanner({ dishes, before }: { dishes: Dish[]; before: number }) {
  if (!dishes.length) return null;
  return (
    <div className="unlock-banner" role="status">
      {dishes.map((d) => (
        <div className="unlock-item" key={d.id}>
          <span className="unlock-art">
            <DishArt dish={d} />
          </span>
          <p>
            <strong>
              {d.unlockStars! <= wholeStars(before)
                ? 'New reward dish! You already have the stars for it.'
                : `Congratulations on reaching ${d.unlockStars!.toLocaleString('en-US')} stars!`}
            </strong>
            <br />
            You unlocked <strong>{d.name}</strong>: {d.cuisine} {d.course === 'main' ? 'main course' : d.course}, {formatMoney(d.costCents)}, ★ {formatRating(d.ratingTenths)}.
            It can now come up when Chef Mia reveals {d.cuisine}.
          </p>
        </div>
      ))}
    </div>
  );
}
