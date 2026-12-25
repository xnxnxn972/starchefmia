import { DishArt } from '../art/FoodArt';
import { StarIcon } from '../art/icons';
import { Dish, UNLOCKABLES } from '../engine/catalog';
import { formatMoney, formatRating } from '../engine/engine';
import { nextUnlock, wholeStars } from '../engine/progress';

/** "Total stars 137 · 63 more to unlock Salmon Sushi Rolls", with a bar toward that milestone. */
export function StarProgress({ totalHundredths, gained }: { totalHundredths: number; gained?: number }) {
  const total = wholeStars(totalHundredths);
  const next = nextUnlock(totalHundredths);
  const prevMilestone = next ? [...UNLOCKABLES].reverse().find((d) => d.unlockStars! <= total)?.unlockStars ?? 0 : 0;
  const span = next ? next.dish.unlockStars! - prevMilestone : 1;
  const fill = next ? Math.min(1, Math.max(0, (totalHundredths / 100 - prevMilestone) / span)) : 1;
  return (
    <div className="star-progress">
      <p className="star-total">
        <StarIcon /> <strong>{total.toLocaleString('en-US')}</strong> total stars
        {gained ? <span className="star-gained"> (+{(gained / 100).toFixed(2)})</span> : null}
      </p>
      <div className="star-bar" aria-hidden="true">
        <span style={{ width: `${fill * 100}%` }} />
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
