/**
 * Menu-guide articles: public/<slug>/index.html, one per entry in ARTICLES below, plus
 * their entries in public/sitemap.xml. Runs after gen_cuisine_pages.mjs (which writes the
 * sitemap from scratch) and before `vite build` (which copies public/ into docs/).
 *
 * These pages answer real questions people search for (how a five-course meal is ordered,
 * what the courses of a French or Italian dinner are, what kaiseki is, how to plan a
 * dinner party on a budget). The game is the illustration and the call to action, not the
 * subject. Real-world food facts are kept general and checkable; game numbers come from
 * src/data/chef-catalog.json so they can never disagree with the game.
 *
 * Links into the game carry ?s=guide_<key> so the dashboard credits each article.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SITE = 'https://starchefmia.com';
const PUBLISHED = '2026-12-16';
const catalog = JSON.parse(readFileSync('src/data/chef-catalog.json', 'utf8'));
const BUDGET = catalog.config.budgetCents;
const COURSES = ['appetizer', 'soup', 'salad', 'main', 'dessert'];
const COURSE_LABEL = { appetizer: 'Appetizer', soup: 'Soup', salad: 'Salad', main: 'Main course', dessert: 'Dessert' };

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (cents) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const stars = (tenths) => (tenths / 10).toFixed(1);
const dish = (id) => {
  const d = catalog.dishes.find((x) => x.id === id);
  if (!d) throw new Error(`unknown dish ${id}`);
  return d;
};
const menuScore = (ds) => (ds.reduce((s, d) => s + d.ratingTenths, 0) / 10 / ds.length).toFixed(2);

/** The highest-rated one-dish-per-course menu of one cuisine within the budget (ties: cheaper wins). */
function bestMenu(cuisine) {
  const byCourse = COURSES.map((c) => catalog.dishes.filter((d) => d.cuisine === cuisine && d.course === c));
  let best = null;
  const walk = (i, picked, cost, rating) => {
    if (cost > BUDGET) return;
    if (i === COURSES.length) {
      if (!best || rating > best.rating || (rating === best.rating && cost < best.cost)) best = { picked: [...picked], cost, rating };
      return;
    }
    for (const d of byCourse[i]) walk(i + 1, [...picked, d], cost + d.costCents, rating + d.ratingTenths);
  };
  walk(0, [], 0, 0);
  return best.picked;
}

/** A five-course menu as a table with dish art, from the game's catalog. */
function menuTable(dishes, caption) {
  const total = dishes.reduce((s, d) => s + d.costCents, 0);
  return `<div class="card">
        <p class="cap">${caption}</p>
        <table>
          <thead><tr><th>Course</th><th>Dish</th><th class="num">Price</th><th class="num">Rating</th></tr></thead>
          <tbody>
            ${dishes
              .map((d) => {
                const sm = d.imageSrc ? `/${d.imageSrc.replace('dishes/', 'dishes/sm/')}` : null;
                const img = sm ? `<img src="${sm}" alt="${esc(d.imageAlt.replace(', with a transparent background', ''))}" width="128" height="128" loading="lazy" decoding="async" />` : '';
                return `<tr><td>${COURSE_LABEL[d.course]}</td><td class="dishcell">${img}<span>${esc(d.name)}<span class="sub">${esc(d.description.replace(/; .*$/, '.'))}</span></span></td><td class="num">${money(d.costCents)}</td><td class="num">★ ${stars(d.ratingTenths)}</td></tr>`;
              })
              .join('\n            ')}
          </tbody>
          <tfoot><tr><td colspan="2">Total</td><td class="num">${money(total)}</td><td class="num">★ ${menuScore(dishes)}</td></tr></tfoot>
        </table>
      </div>`;
}

const PERFECT = ['it-appetizer-03', 'in-soup-01', 'jp-salad-02', 'in-main-02', 'fr-dessert-02'].map(dish);

/** The five guides. `body` is HTML; `faq` also becomes FAQPage structured data. */
const ARTICLES = [
  {
    slug: 'five-course-meal-menu',
    key: 'fivecourse',
    title: '5 Course Meal Menu: The Order of Courses, With Example Menus',
    short: 'Five-course meal menu',
    description:
      'What a five-course meal is, the order the courses come in, how big each one should be, and complete example menus from six cuisines you can copy for a dinner party.',
    h1: 'Five-course meal menu: the order, the portions and six example menus',
    body: () => `
      <p>A five-course meal sounds grand, but it is mostly a matter of order and portion size. Serve five small plates in the right sequence, light to rich and back to light, and an ordinary dinner turns into an occasion. This guide covers the classic order of courses, what belongs in each one, and complete example menus you can borrow.</p>

      <h2>The order of a five-course meal</h2>
      <p>In the most common modern version, the courses arrive in this order:</p>
      <ol>
        <li><strong>Appetizer</strong> (also called the hors d'oeuvre or starter). A few bites to wake up the appetite: something crisp, salty or tangy, such as bruschetta, a small tartare or stuffed mushrooms.</li>
        <li><strong>Soup.</strong> A small bowl or cup, either a clear broth or a smooth, creamy soup. Keep it modest: the soup is a bridge, not a meal.</li>
        <li><strong>Salad.</strong> Fresh and acidic, to reset the palate before the main event. Many European dinners serve the salad <em>after</em> the main course instead; both orders are correct.</li>
        <li><strong>Main course</strong> (called the entrée in the United States). The centrepiece: meat, fish or a substantial vegetarian dish with its sides. This is where most of the effort and budget usually go.</li>
        <li><strong>Dessert.</strong> Something sweet to close, ideally lighter than the main: a mousse, a sorbet, a panna cotta or fruit.</li>
      </ol>
      <p>Coffee or tea, sometimes with small chocolates, follows dessert but is not counted as a course.</p>

      <h2>How a five-course meal compares to other formats</h2>
      <ul>
        <li><strong>Three courses:</strong> starter, main course and dessert. The everyday restaurant format.</li>
        <li><strong>Four courses:</strong> usually adds a soup or a salad to the three.</li>
        <li><strong>Five courses:</strong> appetizer, soup, salad, main course and dessert.</li>
        <li><strong>Six or seven courses:</strong> often add a fish course before the main, a palate cleanser such as a small scoop of sorbet, and a cheese course before dessert.</li>
        <li><strong>Tasting menus</strong> at fine-dining restaurants can run to ten or more tiny courses, chosen by the chef.</li>
      </ul>

      <h2>How big should each course be?</h2>
      <p>The most common mistake is serving five full-size plates. Guests are full by the main course and dessert goes to waste. Think in bites rather than plates:</p>
      <ul>
        <li><strong>Appetizer:</strong> two or three bites per person.</li>
        <li><strong>Soup:</strong> a small cup or half a bowl.</li>
        <li><strong>Salad:</strong> a small handful of leaves with a few toppings.</li>
        <li><strong>Main course:</strong> close to a normal portion, but with lighter sides.</li>
        <li><strong>Dessert:</strong> small and rich, or larger and light.</li>
      </ul>

      <h2>How to plan the menu</h2>
      <h3>Pick one cuisine, or one thread</h3>
      <p>Menus feel deliberate when the courses share something: one cuisine, one season or one ingredient that reappears in different forms. An Italian dinner might move from tomato bruschetta to porcini soup to braised beef; an autumn menu might use squash in the soup and apples in the dessert.</p>
      <h3>Alternate rich and light</h3>
      <p>Follow a creamy soup with a sharp salad, and a heavy main with a light dessert. Two rich courses in a row is what makes a long dinner feel heavy.</p>
      <h3>Choose where to splurge</h3>
      <p>You don't need five showstoppers. Most hosts put their money and effort into one or two courses, usually the main or the appetizer, and keep the others simple. A humble dish made well (a good tomato soup, a perfect chocolate mousse) often impresses more than an expensive ingredient.</p>
      <h3>Cook ahead</h3>
      <p>Only one course should need last-minute cooking. Soups reheat well, salads can be prepared and dressed at the last moment, and most desserts (mousse, panna cotta, rice pudding) are better made the day before.</p>

      <h2>Example five-course menus</h2>
      <p>These menus come from <a href="/">Chef Mia’s 5-Star Restaurant</a>, a free game where you plan exactly this kind of dinner: one appetizer, soup, salad, main course and dessert, with $50 per guest. Each dish has a fictional price and star rating, so each menu below is the highest-rated dinner its cuisine can make within the budget.</p>
      ${['Italian', 'French', 'Japanese', 'Indian', 'Mexican', 'American']
        .map((c) => {
          const m = bestMenu(c);
          return `<h3>A five-course ${c} menu</h3>
      ${menuTable(m, `The best ${c} dinner in the game: ${money(m.reduce((s, d) => s + d.costCents, 0))}, ★ ${menuScore(m)}. <a href="/cuisine/${c.toLowerCase()}/">All 15 ${c} dishes</a>`)}`;
        })
        .join('\n      ')}

      <h3>The perfect menu: one course from each kitchen</h3>
      <p>Mixing cuisines is allowed too. In the game, the only combination of five perfect 5.0 dishes that fits the $50 budget borrows from four kitchens:</p>
      ${menuTable(PERFECT, 'The only five-star menu within $50.')}
      <p>Notice the pattern: the soup and salad are cheap but excellent, which frees money for the appetizer and main. That is the same trade-off every host makes at home.</p>

      <h2>Try planning one</h2>
      <p>Want to practise? In Chef Mia’s 5-Star Restaurant, Chef Mia reveals a cuisine and an ingredient each turn, and you choose which dish to serve for which course. A game takes about two minutes and is free in your browser, with no download.</p>
      <p><a class="cta" href="{PLAY}">Plan a five-course dinner – play free</a></p>`,
    faq: [
      ['What are the 5 courses of a meal in order?', 'Appetizer (hors d\'oeuvre), soup, salad, main course (the entrée in the US) and dessert. In many European dinners the salad comes after the main course instead.'],
      ['How much food should each course be?', 'Small. Plan two or three bites for the appetizer, a small cup of soup, a handful of salad, a near-normal main course and a modest dessert, so guests still have room at the end.'],
      ['What is the difference between a 5-course and a 7-course meal?', 'A seven-course meal usually adds a fish course before the main and either a palate cleanser such as sorbet or a cheese course before dessert.'],
      ['Is the salad served before or after the main course?', 'Both are correct. American menus usually serve it before the main; French and Italian dinners often serve it after, to refresh the palate before cheese or dessert.'],
    ],
  },

  {
    slug: 'french-meal-courses',
    key: 'french',
    title: 'Courses of a French Meal in Order: From Apéritif to Digestif',
    short: 'French meal courses',
    description:
      'The courses of a traditional French meal in order: apéritif, entrée, plat principal, salade, fromage, dessert, café and digestif. What each one is, and a French menu to try.',
    h1: 'The courses of a French meal, in order',
    body: () => `
      <p>A French dinner is less about quantity than about rhythm. Each course is small, each one has its place, and the meal is meant to last. In 2010 UNESCO added the "gastronomic meal of the French" to its list of intangible cultural heritage, describing exactly this structure. Here is the order, course by course.</p>

      <h2>The French meal at a glance</h2>
      <div class="card">
        <table>
          <thead><tr><th>Course</th><th>French name</th><th>What it is</th></tr></thead>
          <tbody>
            <tr><td>1</td><td>Apéritif</td><td>A drink with small bites before sitting down</td></tr>
            <tr><td>2</td><td>Entrée</td><td>The starter (not the main course)</td></tr>
            <tr><td>3</td><td>Plat principal</td><td>The main course, with its garnish</td></tr>
            <tr><td>4</td><td>Salade</td><td>A simple green salad</td></tr>
            <tr><td>5</td><td>Fromage</td><td>A cheese board</td></tr>
            <tr><td>6</td><td>Dessert</td><td>Something sweet</td></tr>
            <tr><td>7</td><td>Café</td><td>A small, strong coffee</td></tr>
            <tr><td>8</td><td>Digestif</td><td>An after-dinner spirit</td></tr>
          </tbody>
        </table>
      </div>
      <p>Few French families serve all eight at an ordinary dinner. A weekday meal might be entrée, plat and a yogurt or fruit. The full sequence belongs to Sunday lunches, holidays and dinner parties.</p>

      <h2>1. Apéritif</h2>
      <p>The meal starts before anyone sits down. The apéritif is a drink (a glass of wine, Champagne, a kir or a pastis) served with small bites: olives, nuts, slices of saucisson, radishes with butter or warm gougères, little cheese puffs. At a restaurant, the kitchen may send out an <em>amuse-bouche</em>, a single bite offered by the chef.</p>

      <h2>2. Entrée: the starter</h2>
      <p>The biggest source of confusion for English speakers: in France, the <em>entrée</em> is the <strong>starter</strong>, the course that "enters" the meal. (In the United States, "entrée" came to mean the main course.) Classic French starters include soups such as onion soup or a velouté, terrines and pâtés, oeufs mayonnaise, leeks vinaigrette, a goat cheese toast or a small fish tartare.</p>

      <h2>3. Plat principal: the main course</h2>
      <p>The centrepiece: a meat, poultry or fish dish with its <em>garniture</em>, the vegetables or potatoes served with it. Think beef bourguignon, coq au vin, chicken fricassée, a roast with gratin dauphinois, or fish with beurre blanc. It is usually the only course with real cooking at the last minute.</p>

      <h2>4. Salade</h2>
      <p>In a traditional French meal, the green salad comes <em>after</em> the main course. It is simple, usually just lettuce with a mustardy vinaigrette, and its job is to refresh the palate before the cheese. (Composed salads like a niçoise are lunch dishes or starters, not this course.)</p>

      <h2>5. Fromage: the cheese course</h2>
      <p>France takes its cheese seriously, and the cheese course comes <strong>before</strong> dessert, not after. A good board has three to five cheeses of different kinds, for example a soft cheese such as Camembert, a hard one such as Comté, a goat's cheese and a blue such as Roquefort, served with bread rather than crackers. Cut each cheese so everyone gets a share of both the centre and the rind.</p>

      <h2>6. Dessert</h2>
      <p>French desserts at home are often simple: a fruit tart, a chocolate mousse, a crème brûlée, a crème caramel or île flottante. On holidays, a pastry-shop cake or a bûche de Noël at Christmas.</p>

      <h2>7. Café</h2>
      <p>Coffee comes after dessert, never with it: a small, strong espresso, usually without milk. It may come with a square of chocolate.</p>

      <h2>8. Digestif</h2>
      <p>Finally, a small glass of something strong to "help digestion": cognac, armagnac, calvados or a fruit eau-de-vie. In Normandy, a shot of calvados is sometimes taken in the <em>middle</em> of a long meal to make room for more food. It is called the <em>trou normand</em>, the "Norman hole".</p>

      <h2>How to serve a French dinner at home</h2>
      <ul>
        <li><strong>Keep the portions small.</strong> With five or more courses, nobody should finish the main course full.</li>
        <li><strong>Make the entrée and dessert ahead.</strong> Soups, terrines and mousses all improve overnight.</li>
        <li><strong>Buy the cheese, don't make it.</strong> A good cheese board costs you no cooking time and is one of the most French things you can serve.</li>
        <li><strong>Bread stays on the table</strong> from the entrée until the cheese is finished.</li>
        <li><strong>Take your time.</strong> A French dinner party commonly lasts three hours or more.</li>
      </ul>

      <h2>A French five-course menu to try</h2>
      <p>In <a href="/">Chef Mia’s 5-Star Restaurant</a>, a free browser game about planning a five-course dinner for $50 per guest, the French kitchen has 15 dishes. This is the highest-rated French menu that fits the budget. (The game uses the American course order, with soup and salad before the main.)</p>
      ${menuTable(bestMenu('French'), `The best French dinner in the game. <a href="/cuisine/french/">See all 15 French dishes</a>`)}
      <p>The chocolate mousse is the star: a perfect five-star dessert that costs less than the crème brûlée. Can you build a better French dinner when Chef Mia chooses the ingredients?</p>
      <p><a class="cta" href="{PLAY}">Cook a French dinner – play free</a></p>`,
    faq: [
      ['What are the courses of a French meal in order?', 'Apéritif, entrée (starter), plat principal (main course), salade, fromage (cheese), dessert, café and digestif. Everyday meals use only a few of these; the full sequence is for holidays and dinner parties.'],
      ['Does entrée mean the main course in France?', 'No. In France the entrée is the starter. Only in American English does entrée mean the main course.'],
      ['Is cheese served before or after dessert in France?', 'Before. The cheese course comes after the salad and before dessert.'],
      ['Why is the salad served after the main course in France?', 'A simple green salad with vinaigrette refreshes the palate after the main dish and before the cheese.'],
    ],
  },

  {
    slug: 'italian-meal-courses',
    key: 'italian',
    title: 'Italian Meal Courses in Order: Antipasto, Primo, Secondo and Dolce',
    short: 'Italian meal courses',
    description:
      'The courses of a traditional Italian meal in order: aperitivo, antipasto, primo, secondo with contorno, insalata, formaggi e frutta, dolce, caffè and digestivo.',
    h1: 'Italian meal courses in order: antipasto to digestivo',
    body: () => `
      <p>A traditional Italian dinner is built in courses that each have a clear job. Pasta is its own course, not a side dish. Meat arrives on its own plate, with vegetables on another. And the coffee comes at the very end. Here is the full structure and what belongs in each part.</p>

      <h2>The Italian meal at a glance</h2>
      <div class="card">
        <table>
          <thead><tr><th>Course</th><th>Italian name</th><th>Typical dishes</th></tr></thead>
          <tbody>
            <tr><td>Pre-dinner drink</td><td>Aperitivo</td><td>Spritz, prosecco, olives, crisps</td></tr>
            <tr><td>Starter</td><td>Antipasto</td><td>Cured meats, bruschetta, carpaccio, arancini</td></tr>
            <tr><td>First course</td><td>Primo</td><td>Pasta, risotto, gnocchi or soup</td></tr>
            <tr><td>Second course</td><td>Secondo</td><td>Meat or fish</td></tr>
            <tr><td>Side dish</td><td>Contorno</td><td>Vegetables, served alongside the secondo</td></tr>
            <tr><td>Salad</td><td>Insalata</td><td>Simple leaves, often after the secondo</td></tr>
            <tr><td>Cheese and fruit</td><td>Formaggi e frutta</td><td>Local cheeses, seasonal fruit</td></tr>
            <tr><td>Dessert</td><td>Dolce</td><td>Tiramisu, panna cotta, cannoli</td></tr>
            <tr><td>Coffee</td><td>Caffè</td><td>A short espresso</td></tr>
            <tr><td>After-dinner drink</td><td>Digestivo</td><td>Limoncello, amaro, grappa</td></tr>
          </tbody>
        </table>
      </div>
      <p>Very few Italians eat all of this every day. A normal weeknight is often just a primo or a secondo with a contorno. The full sequence is for Sundays, holidays, weddings and restaurant dinners with friends.</p>

      <h2>Aperitivo</h2>
      <p>The aperitivo opens the appetite before the meal, often standing up or at a bar: a spritz, a glass of prosecco or a bitter such as Campari, with olives, crisps or small snacks. In cities like Milan, aperitivo hour can include generous free buffets.</p>

      <h2>Antipasto</h2>
      <p>Literally "before the meal". Antipasti are usually served cold or at room temperature and shared: platters of prosciutto and salami, marinated vegetables, bruschetta, caprese, beef carpaccio or fried bites such as Sicilian arancini.</p>

      <h2>Primo: the first course</h2>
      <p>The primo is the starch course: pasta, risotto, gnocchi, polenta or a soup such as minestrone. Portions are moderate, because a second course follows. It is served on its own, never on the same plate as meat.</p>

      <h2>Secondo and contorno</h2>
      <p>The secondo is the protein: a roast, braised beef, lemon chicken, veal, sausages or grilled fish. It is often surprisingly plain, because it comes with a <em>contorno</em>, a vegetable side served on a separate plate: roasted potatoes, sautéed greens, grilled vegetables or beans.</p>

      <h2>Insalata</h2>
      <p>A simple salad of leaves dressed with olive oil, vinegar or lemon and salt. In many Italian homes it comes after the secondo to freshen the palate, rather than before the meal as in the United States.</p>

      <h2>Formaggi e frutta</h2>
      <p>At bigger meals, a plate of local cheeses and seasonal fruit follows: pecorino with pears, Parmigiano with grapes, or simply a bowl of fruit for the table.</p>

      <h2>Dolce</h2>
      <p>Dessert. Famous Italian dolci include tiramisu, panna cotta, cannoli, torta della nonna and gelato. At home it is often a cake from the local pasticceria.</p>

      <h2>Caffè and digestivo</h2>
      <p>The meal closes with a short espresso, after dessert rather than with it. A cappuccino after dinner is something most Italians would not order: milky coffee is a morning drink. Last comes the digestivo: limoncello, an herbal amaro or a grappa.</p>

      <h2>Hosting an Italian dinner at home</h2>
      <ul>
        <li><strong>Serve the antipasto as a shared platter.</strong> It's the easiest course: assemble it, don't cook it.</li>
        <li><strong>Make the primo the hero if you're on a budget.</strong> A great pasta or risotto costs little and fills the table.</li>
        <li><strong>Choose a secondo that cooks itself,</strong> such as a slow braise or a roast chicken, so you can sit with your guests.</li>
        <li><strong>Make dessert the day before.</strong> Tiramisu and panna cotta both need hours in the fridge anyway.</li>
      </ul>

      <h2>An Italian five-course menu to try</h2>
      <p>In <a href="/">Chef Mia’s 5-Star Restaurant</a>, a free game where you plan a five-course dinner (appetizer, soup, salad, main course and dessert) for $50 per guest, the Italian kitchen has 15 dishes. This is the highest-rated Italian menu within the budget:</p>
      ${menuTable(bestMenu('Italian'), `The best Italian dinner in the game. <a href="/cuisine/italian/">See all 15 Italian dishes</a>`)}
      <p>Just like a real Italian host on a budget, the best menu saves on the main (a simple spaghetti pomodoro) and spends on the antipasto: mushroom arancini, a perfect five-star dish.</p>
      <p><a class="cta" href="{PLAY}">Cook an Italian dinner – play free</a></p>`,
    faq: [
      ['What are the courses of an Italian meal in order?', 'Aperitivo, antipasto, primo (pasta, risotto or soup), secondo (meat or fish) with a contorno (vegetable side), insalata, formaggi e frutta, dolce, caffè and digestivo.'],
      ['What is the difference between primo and secondo?', 'The primo is the first course, usually pasta, risotto or soup. The secondo is the second course, the meat or fish, served with vegetables on a separate plate.'],
      ['Do Italians eat all the courses every day?', 'No. A weekday meal is usually one or two courses. The full sequence is for Sundays, holidays and special dinners.'],
      ['When do Italians drink coffee during a meal?', 'At the very end, after dessert: a short espresso, followed by a digestivo such as limoncello or amaro.'],
    ],
  },

  {
    slug: 'kaiseki-dinner',
    key: 'kaiseki',
    title: 'What Is a Kaiseki Dinner? The Courses of Japanese Kaiseki Explained',
    short: 'Kaiseki dinner',
    description:
      'Kaiseki is Japan\'s multi-course haute cuisine. Its origins in the tea ceremony, the courses in order (sakizuke, hassun, mukōzuke, yakimono and more), and what to expect.',
    h1: 'What is a kaiseki dinner? Japanese kaiseki courses explained',
    body: () => `
      <p>Kaiseki is Japan's most refined way to eat: a long sequence of small, seasonal courses, each served on carefully chosen tableware. It is part meal, part art form, and it is the ancestor of the tasting menus served in fine-dining restaurants around the world. Here is where kaiseki comes from, the courses you can expect, and how to enjoy it.</p>

      <h2>Where kaiseki comes from</h2>
      <p>Two different words are both pronounced <em>kaiseki</em>. The older, <strong>懐石</strong>, literally "breast-pocket stone", comes from the story of Zen monks who held warm stones against their stomachs to ease hunger. It names the light meal served before a formal tea ceremony, now called <em>cha-kaiseki</em>. The other, <strong>会席</strong>, means "gathering seat" and refers to banquet cuisine served with sake. Today's restaurant and inn kaiseki blends the two: the tea ceremony's seasonal simplicity with a banquet's generosity.</p>

      <h2>The guiding idea: the season</h2>
      <p>Kaiseki is built around <em>shun</em>, the moment when an ingredient is at its peak. Bamboo shoots in spring, sweetfish (ayu) in summer, matsutake mushrooms in autumn, crab and yellowtail in winter. Leaves, flowers and the choice of bowls on the plate echo the season too, so the same restaurant serves a different meal every month.</p>

      <h2>The courses of a kaiseki meal</h2>
      <p>No two kaiseki menus are identical, and the number of courses varies from restaurant to restaurant. Most follow a sequence like this one:</p>
      <ol>
        <li><strong>Sakizuke</strong>: a small appetizer, the opening bite, often served with sake.</li>
        <li><strong>Hassun</strong>: a seasonal platter that sets the theme, typically one kind of seafood and one from the mountains.</li>
        <li><strong>Mukōzuke</strong>: sashimi, sliced raw fish from the season.</li>
        <li><strong>Futamono</strong>: a lidded dish, often a clear soup (suimono) to reveal when you lift the lid.</li>
        <li><strong>Yakimono</strong>: a grilled course, often fish.</li>
        <li><strong>Takiawase or nimono</strong>: vegetables, tofu or fish simmered separately in a delicate broth.</li>
        <li><strong>Su-zakana or sunomono</strong>: a small vinegared dish to refresh the palate.</li>
        <li><strong>Shiizakana</strong>: a more substantial course, sometimes a small hot pot.</li>
        <li><strong>Gohan, kō no mono and tome-wan</strong>: rice, pickles and miso soup, which traditionally close the savoury part of the meal.</li>
        <li><strong>Mizumono</strong>: dessert, often seasonal fruit or a delicate wagashi sweet, sometimes with matcha.</li>
      </ol>
      <p>Some restaurants also serve a fried course (agemono, such as tempura) or a steamed one (mushimono, such as chawanmushi egg custard).</p>

      <h2>Where to eat kaiseki</h2>
      <p>Kyoto is the heart of kaiseki, but specialist restaurants (<em>ryōtei</em>) exist all over Japan. Many traditional inns (<em>ryokan</em>) include a kaiseki dinner in the price of a stay, served in your room or a private dining room. Kaiseki is usually a splurge, and the top restaurants book up well in advance. Many offer a lighter, cheaper kaiseki lunch.</p>

      <h2>Kaiseki etiquette</h2>
      <ul>
        <li><strong>Eat each course when it arrives.</strong> Courses are timed so hot food is hot and chilled food is cold.</li>
        <li><strong>Lift small bowls</strong> toward your mouth, and sip soup directly from the bowl.</li>
        <li><strong>Put lids back</strong> on lidded bowls when you finish.</li>
        <li><strong>Look before you eat.</strong> The arrangement, the bowls and the garnishes are part of the meal, and noticing them is a compliment to the chef.</li>
        <li><strong>Mention allergies when booking,</strong> since menus are planned in advance around the day's market.</li>
      </ul>

      <h2>Kaiseki vs omakase</h2>
      <p>Both are chef-chosen menus, but they are different things. <em>Omakase</em> ("I leave it to you") is most associated with sushi counters, where the chef serves piece after piece. Kaiseki is a whole seasonal meal across many cooking techniques: raw, grilled, simmered, steamed and fried.</p>

      <h2>A simpler Japanese dinner at home</h2>
      <p>You don't need ten courses to borrow the kaiseki spirit: small portions, one seasonal ingredient, a mix of cooking methods and care in how each plate looks. In <a href="/">Chef Mia’s 5-Star Restaurant</a>, a free game about planning a five-course dinner for $50 per guest, the Japanese kitchen offers a casual Western-style five-course version. It is not kaiseki, but it follows the same idea of small courses with contrast:</p>
      ${menuTable(bestMenu('Japanese'), `The best Japanese dinner in the game. <a href="/cuisine/japanese/">See all 15 Japanese dishes</a>`)}
      <p>The spinach sesame salad, a perfect five stars for $7, is one of the best-value dishes in the whole game.</p>
      <p><a class="cta" href="{PLAY}">Plan a Japanese dinner – play free</a></p>`,
    faq: [
      ['What is a kaiseki dinner?', 'A traditional Japanese multi-course meal of small, seasonal dishes using many cooking techniques, served with great care for presentation. It grew out of the meal served before the tea ceremony.'],
      ['How many courses are in a kaiseki meal?', 'It varies by restaurant. Many kaiseki dinners have somewhere between seven and a dozen or more small courses, closing with rice, pickles and miso soup, then dessert.'],
      ['What is the difference between kaiseki and omakase?', 'Omakase means leaving the choice to the chef and is most associated with sushi. Kaiseki is a full seasonal meal across raw, grilled, simmered, steamed and fried courses.'],
      ['What is the first course of kaiseki?', 'Usually sakizuke, a small appetizer, followed by hassun, a seasonal platter that sets the theme of the meal.'],
    ],
  },

  {
    slug: 'budget-dinner-party-menu',
    key: 'budget',
    title: 'Dinner Party Menu on a Budget: How to Plan Five Courses Without Overspending',
    short: 'Budget dinner party menu',
    description:
      'How to plan an impressive dinner party menu on a budget: where to splurge, where to save, cheap courses that taste expensive, and sample five-course menus.',
    h1: 'Dinner party menu on a budget: where to splurge and where to save',
    body: () => `
      <p>A dinner party that feels generous doesn't have to cost a fortune. The trick is not to cut every course a little, but to decide where the money matters. One or two well-chosen splurges, surrounded by cheap courses made with care, reads as abundance. Here is how to plan it.</p>

      <h2>1. Set a budget per guest, then work backwards</h2>
      <p>Decide what you can spend per person before you pick a single recipe. Multiply by the number of guests, subtract drinks and bread, and what's left is your food budget. Writing it per guest makes it easy to see when one dish is eating too much of the plan.</p>

      <h2>2. Pick your one splurge</h2>
      <p>Most of a dinner party's "wow" comes from one course. Choose it first, usually the main course or the starter, and give it the biggest slice of the budget. Everything else is there to support it. A common mistake is spending evenly and ending up with five courses that are all just fine.</p>

      <h2>3. Fill the rest with courses that taste more expensive than they are</h2>
      <p>Some dishes give far more pleasure per dollar than others. These are the courses to build around:</p>
      <ul>
        <li><strong>Soups.</strong> Tomato, lentil, onion, potato and leek or squash soups cost little, can be made a day ahead and taste luxurious with a swirl of cream or good olive oil.</li>
        <li><strong>Simple salads with one sharp idea.</strong> Cucumber with dill, shaved fennel with lemon, or spinach with toasted sesame.</li>
        <li><strong>Pasta, rice and beans.</strong> A well-made risotto, a pot of beans or a pasta course feeds a crowd for little.</li>
        <li><strong>Slow-cooked cheaper cuts.</strong> Chicken thighs, beef chuck or pork shoulder become a showpiece after a long braise.</li>
        <li><strong>Chocolate and dairy desserts.</strong> Chocolate mousse, panna cotta and rice pudding are cheap, made ahead and always welcome.</li>
      </ul>

      <h2>4. Cook one cuisine</h2>
      <p>Sticking to one cuisine means sharing ingredients across courses: the lemon in the salad dressing also flavours the dessert, the herbs from the soup garnish the main. You buy less, waste less and the menu feels planned.</p>

      <h2>5. Shop the season</h2>
      <p>Seasonal produce is both the cheapest and the tastiest. Plan the menu around what is abundant at the market that week rather than around a recipe that needs out-of-season ingredients.</p>

      <h2>6. Keep portions small</h2>
      <p>With five courses, each one should be small. That saves money on every course and leaves guests satisfied rather than stuffed. Bread on the table covers any appetite gaps cheaply.</p>

      <h2>7. Make most of it ahead</h2>
      <p>Cheap courses are often the ones that improve overnight: soups, braises and chilled desserts. Cooking ahead also saves money in a less obvious way. Without last-minute panic, there's no emergency shopping trip.</p>

      <h2>The game version: five courses, $50 a head</h2>
      <p><a href="/">Chef Mia’s 5-Star Restaurant</a> is a free browser game built around exactly this problem. You have $50 per guest to serve five courses, every dish has a price and a star rating, and your restaurant's rating is the average of the five. The prices are fictional, but the lesson is real. Here's what the best players learn:</p>
      <ul class="tips">
        <li><strong>The best dish is often not the most expensive.</strong> A $4 tomato shorba is rated a perfect 5.0, while some $10 soups rate 4.7.</li>
        <li><strong>Upgrades are not equal.</strong> Swapping a 3.9 cucumber salad for a 5.0 spinach sesame salad costs $3. Swapping a 4.7 main for a 5.0 main can cost $9.</li>
        <li><strong>Leave money for every course.</strong> The game always keeps back enough to finish the menu, just as a real host must.</li>
      </ul>
      <p>The only perfect five-star menu in the game spends almost nothing on the soup and salad, so it can afford the appetizer and main course:</p>
      ${menuTable(PERFECT, 'Five perfect dishes for exactly $50.')}
      <p>And here is the highest-rated Indian menu, the best single-cuisine dinner in the game, with two dollars to spare:</p>
      ${menuTable(bestMenu('Indian'), `The best Indian dinner in the game. <a href="/cuisine/indian/">See all 15 Indian dishes</a>`)}
      <p>Can you plan a five-star dinner when you don't choose the ingredients? Chef Mia reveals a cuisine and an ingredient each turn, and you decide where to spend.</p>
      <p><a class="cta" href="{PLAY}">Plan a $50 dinner – play free</a></p>`,
    faq: [
      ['How do you host a dinner party on a budget?', 'Set a budget per guest, choose one course to splurge on, and fill the rest with inexpensive dishes that can be made ahead, such as soups, simple salads, pasta or rice and chilled desserts. Cook one cuisine and shop for what is in season.'],
      ['Which courses are cheapest to make?', 'Soups, simple salads, pasta, rice and bean dishes, and dairy or chocolate desserts like chocolate mousse, panna cotta and rice pudding.'],
      ['Where should you spend the most on a dinner party menu?', 'On one standout course, usually the main course or the starter. Spending evenly across every course tends to make every course ordinary.'],
      ['How can I make a cheap dinner feel special?', 'Serve it in courses with small portions, make one dish the showpiece, garnish carefully and set the table well. Structure and presentation make a meal feel generous.'],
    ],
  },
];

const ALL_LINKS = ARTICLES.map((a) => ({ href: `/${a.slug}/`, label: a.short }));

function page(a) {
  const url = `${SITE}/${a.slug}/`;
  const play = `/?s=guide_${a.key}`;
  const body = a.body().replaceAll('{PLAY}', play);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${url}#article`,
        headline: a.title,
        description: a.description,
        url,
        datePublished: PUBLISHED,
        dateModified: PUBLISHED,
        image: `${SITE}/og-image.jpg`,
        author: { '@type': 'Organization', name: '5 Star Studios', url: `${SITE}/` },
        publisher: { '@type': 'Organization', name: '5 Star Studios', url: `${SITE}/` },
        mainEntityOfPage: url,
        isPartOf: { '@type': 'WebSite', name: 'Chef Mia’s 5-Star Restaurant', url: `${SITE}/` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Chef Mia’s 5-Star Restaurant', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: a.short, item: url },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: a.faq.map(([q, ans]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ans } })),
      },
    ],
  };
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(a.title)}</title>
    <meta name="description" content="${esc(a.description)}" />
    <link rel="canonical" href="${url}" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="theme-color" content="#5a2343" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Chef Mia’s 5-Star Restaurant" />
    <meta property="og:title" content="${esc(a.title)}" />
    <meta property="og:description" content="${esc(a.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${SITE}/og-image.jpg" />
    <meta property="article:published_time" content="${PUBLISHED}" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
    <style>
      :root { --bg: #efdfd2; --card: #fffdf9; --ink: #2b1a22; --ink2: #6d5a62; --accent: #5a2343; --cta: #b5223a; --line: #e4d3c6; }
      @media (prefers-color-scheme: dark) { :root { --bg: #1d1519; --card: #2a1f25; --ink: #f3e9ee; --ink2: #c3b0b9; --accent: #e3a6c4; --cta: #d8455d; --line: #3d2f36; } }
      * { box-sizing: border-box; }
      body { margin: 0; background: var(--bg); color: var(--ink); font: 17px/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; }
      main { max-width: 760px; margin: 0 auto; padding: 24px max(16px, env(safe-area-inset-left)) 48px; }
      nav.crumbs { font-size: 0.9rem; color: var(--ink2); }
      nav.crumbs a { color: var(--ink2); }
      h1, h2, h3 { font-family: Georgia, serif; color: var(--accent); line-height: 1.25; }
      h1 { font-size: clamp(1.6rem, 4.5vw, 2.2rem); margin: 12px 0 8px; }
      h2 { font-size: 1.35rem; margin: 36px 0 8px; }
      h3 { font-size: 1.1rem; margin: 26px 0 8px; }
      p, li { max-width: 68ch; }
      li { margin: 6px 0; }
      a { color: var(--accent); }
      .byline { color: var(--ink2); font-size: 0.9rem; margin: 0 0 16px; }
      .cta { display: inline-block; background: var(--cta); color: #fff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 999px; margin: 8px 0; }
      .playbox { display: flex; gap: 12px; align-items: center; justify-content: space-between; flex-wrap: wrap; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 12px 16px; margin: 20px 0; }
      .playbox p { margin: 0; font-size: 0.95rem; }
      .card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px; overflow-x: auto; margin: 12px 0; }
      .card .cap { margin: 0 0 8px; font-weight: 600; }
      table { border-collapse: collapse; width: 100%; font-size: 0.95rem; }
      th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); vertical-align: middle; }
      td.num, th.num { text-align: right; white-space: nowrap; }
      tfoot td { font-weight: 700; border-bottom: none; }
      td.dishcell { display: flex; gap: 10px; align-items: center; min-width: 200px; }
      td.dishcell img { width: 56px; height: 56px; object-fit: contain; flex: none; }
      .sub { display: block; color: var(--ink2); font-size: 0.85rem; }
      .faq h3 { margin-top: 18px; }
      @media (max-width: 560px) { td.dishcell { min-width: 0; } td.dishcell .sub { display: none; } td.dishcell img { width: 40px; height: 40px; } th, td { padding: 6px 4px; } .card { padding: 12px 10px; } }
      .fineprint { color: var(--ink2); font-size: 0.85rem; margin-top: 36px; }
    </style>
  </head>
  <body>
    <main>
      <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Chef Mia’s 5-Star Restaurant</a> › ${esc(a.short)}</nav>
      <article>
      <h1>${esc(a.h1)}</h1>
      <p class="byline">By 5 Star Studios · ${new Date(PUBLISHED).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</p>
      <div class="playbox"><p>Plan your own five-course dinner for $50 in a free two-minute game.</p><a class="cta" href="${play}">Play free</a></div>
      ${body}

      <section class="faq">
      <h2>Frequently asked questions</h2>
      ${a.faq.map(([q, ans]) => `<h3>${esc(q)}</h3>\n      <p>${esc(ans)}</p>`).join('\n      ')}
      </section>
      </article>

      <h2>More menu guides</h2>
      <ul>
        ${ALL_LINKS.filter((l) => l.href !== `/${a.slug}/`).map((l) => `<li><a href="${l.href}">${esc(l.label)}</a></li>`).join('\n        ')}
        <li><a href="/free-cooking-game/">About the free cooking game</a></li>
      </ul>

      <p class="fineprint">Chef Mia’s 5-Star Restaurant by 5 Star Studios. Dish prices and ratings in the example menus are fictional game values. <a href="/privacy/">Privacy</a></p>
    </main>
  </body>
</html>
`;
}

for (const a of ARTICLES) {
  mkdirSync(`public/${a.slug}`, { recursive: true });
  writeFileSync(`public/${a.slug}/index.html`, page(a));
}

// Append the articles to the sitemap gen_cuisine_pages.mjs just wrote.
const today = new Date().toISOString().slice(0, 10);
const sm = 'public/sitemap.xml';
const entries = ARTICLES.map((a) => `  <url>\n    <loc>${SITE}/${a.slug}/</loc>\n    <lastmod>${today}</lastmod>\n  </url>`).join('\n');
const xml = readFileSync(sm, 'utf8');
if (xml.includes(`${SITE}/${ARTICLES[0].slug}/`)) throw new Error('sitemap already has the articles: run gen_cuisine_pages.mjs first');
writeFileSync(sm, xml.replace('</urlset>', `${entries}\n</urlset>`));
console.log(`wrote ${ARTICLES.length} menu guides and added them to sitemap.xml`);
