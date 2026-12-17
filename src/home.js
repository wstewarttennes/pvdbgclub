// The parts of the home page that change: the next-event card, the recent
// champions strip, and the live bracket while a tournament is running.
import { NEXT_EVENT, BRACKET_URL } from './club-config.js';
import { createCheckin, createLanding, tonightView } from './checkin.js';

const TZ = 'America/New_York';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text; // names are typed at the kiosk: text, never HTML
  return node;
}

const fmt = (iso, opts) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, ...opts });

/* ---------- next event ---------- */

// "in 2 days" / "tomorrow" / "tonight" / "happening now", counted in Providence days.
function countdown(now, start, end) {
  if (now >= end) return null;
  if (now >= start) return 'Happening now';
  const day = (d) => fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const days = Math.round((new Date(day(start)) - new Date(day(now))) / 86400000);
  if (days <= 0) return 'Tonight';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

function initNextEvent(now = new Date()) {
  const card = document.getElementById('next-event');
  if (!card) return;
  const start = new Date(NEXT_EVENT.start);
  const end = new Date(NEXT_EVENT.end);

  // Once the night is over, the card would be advertising the past: drop it
  // and send people to the calendar until NEXT_EVENT is updated.
  if (now >= end) {
    card.hidden = true;
    const rsvp = document.getElementById('rsvp-button');
    if (rsvp) {
      rsvp.textContent = 'See Upcoming Events';
      rsvp.href = '#events';
      rsvp.removeAttribute('target');
    }
    return;
  }

  card.querySelector('.next-event-month').textContent = fmt(start, { month: 'short' });
  card.querySelector('.next-event-day').textContent = fmt(start, { day: 'numeric' });
  card.querySelector('.next-event-dow').textContent = fmt(start, { weekday: 'short' });
  card.querySelector('.next-event-title').textContent = NEXT_EVENT.title;
  const time = (d) => fmt(d, { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', '').toLowerCase();
  card.querySelector('.next-event-meta').textContent =
    `${time(start).replace(/(am|pm)$/, '')}–${time(end)} · ${NEXT_EVENT.venue}, ${NEXT_EVENT.address.split(',')[0]}`;
  card.querySelector('.next-event-formats').replaceChildren(...NEXT_EVENT.formats.map((f) => el('li', '', f)));
  document.getElementById('rsvp-button').href = NEXT_EVENT.rsvp;

  const label = countdown(now, start, end);
  const badge = document.getElementById('next-event-countdown');
  badge.textContent = label || '';
  badge.classList.toggle('is-now', label === 'Happening now' || label === 'Tonight');
}

/* ---------- recent champions ---------- */

async function initChampions() {
  const section = document.getElementById('champions');
  const strip = document.getElementById('champions-strip');
  if (!section || !strip) return;
  try {
    const res = await fetch('/data/club.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const club = await res.json();
    const recent = (club.tournaments || []).filter((t) => t.champion).slice(0, 4);
    if (!recent.length) return;

    strip.replaceChildren(
      ...recent.map((t, i) => {
        const item = el('li', `champion-card${i === 0 ? ' is-latest' : ''}`);
        item.append(
          el('span', 'champion-trophy', i === 0 ? '🏆' : '♛'),
          el('span', 'champion-name', t.champion),
          el(
            'span',
            'champion-meta',
            `${fmt(t.date, { month: 'short', day: 'numeric', year: 'numeric' })} · ${t.label || `${t.matchLength}-point`} · ${t.entrants} players`
          )
        );
        return item;
      })
    );
    section.hidden = false;
  } catch {
    /* no records yet: the strip just stays hidden */
  }
}

/* ---------- live tonight ---------- */

const roundName = (round, total) => {
  const fromEnd = total - round;
  if (fromEnd === 1) return 'Final';
  if (fromEnd === 2) return 'Semis';
  if (fromEnd === 3) return 'Quarters';
  return `Round ${round + 1}`;
};

function bracketCard(t) {
  const card = el('article', 'tonight-card');
  const head = el('header', 'tonight-card-head');
  head.append(el('h3', '', t.label), el('span', 'tonight-chip', `${t.matchLength}-point matches`));
  card.append(head);

  if (t.championName) {
    const champ = el('p', 'tonight-champion');
    champ.append(el('span', 'tonight-champion-label', 'Champion'), el('span', '', `🏆 ${t.championName}`));
    card.append(champ);
  }

  if (t.status === 'setup') {
    card.append(el('p', 'tonight-note', `Not started yet · ${t.players.length} checked in`));
    if (t.players.length) {
      const who = el('ul', 'tonight-roster');
      for (const p of t.players) who.append(el('li', '', p.name));
      card.append(who);
    }
    return card;
  }

  if (t.onDeck.length) {
    card.append(el('h4', '', 'Playing now'));
    const list = el('ul', 'tonight-matches');
    for (const m of t.onDeck) {
      const li = el('li', 'tonight-match');
      li.append(el('span', '', m.aName), el('span', 'vs', 'vs'), el('span', '', m.bName), el('span', 'round', roundName(m.round, t.roundCount)));
      list.append(li);
    }
    card.append(list);
  }

  const done = t.matches
    .filter((m) => m.winner && m.a && m.b)
    .sort((x, y) => y.round - x.round || y.slot - x.slot)
    .slice(0, 5);
  if (done.length) {
    card.append(el('h4', '', 'Latest results'));
    const list = el('ul', 'tonight-matches results');
    for (const m of done) {
      const li = el('li', 'tonight-match');
      const loser = m.winner === m.a ? m.bName : m.aName;
      li.append(el('span', 'winner', m.winnerName), el('span', 'vs', 'def.'), el('span', '', loser), el('span', 'round', m.score || roundName(m.round, t.roundCount)));
      list.append(li);
    }
    card.append(list);
  }
  return card;
}

function initLive() {
  const section = document.getElementById('tonight');
  const navLive = document.querySelector('.nav-live');
  if (!BRACKET_URL || !section) return;
  document.getElementById('tonight-full').href = BRACKET_URL;

  let lastRev = null;
  const checkin = createCheckin({
    root: document.getElementById('checkin'),
    bracketUrl: BRACKET_URL,
    onJoined: (state) => render(state),
  });

  const status = document.getElementById('checkin-status');
  const form = document.getElementById('checkin');
  const landing = createLanding({
    win: window,
    nav: document.querySelector('.nav'),
    target: () => [status, form].find((node) => !node.hidden),
  });
  let loaded = null; // the last state that arrived
  let asked = false;

  function render(state, failed = false) {
    loaded = state;
    const { show, live, running, message } = tonightView({ state, failed, asked });
    section.hidden = !show;
    if (navLive) navLive.hidden = !live;
    document.getElementById('tonight-live').hidden = !live;
    document.getElementById('tonight-title').textContent = running ? 'The Brackets' : 'Check In';
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
    if (state) checkin.update(state);
    const rev = live ? state.rev : null;
    if (rev !== lastRev) {
      lastRev = rev;
      document.getElementById('tonight-grid').replaceChildren(...(live ? state.tournaments.map(bracketCard) : []));
    }
    landing.land();
    // Once there is a real answer on a loaded page, nothing moves it any more.
    if (state && document.readyState === 'complete') landing.stop();
    return live;
  }

  // Opening #tonight, including scanning the QR again with the page already open.
  function open() {
    if (location.hash !== '#tonight') return;
    asked = true;
    landing.start();
    render(loaded);
  }

  async function poll() {
    try {
      const res = await fetch(`${BRACKET_URL}/api/state`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(res.statusText);
      const live = render(await res.json());
      document.getElementById('tonight-updated').textContent = live
        ? `Updated ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
        : '';
    } catch {
      // Off between club nights, or no signal: only people who came to sign up are told.
      if (!loaded) render(null, true);
    }
  }
  open();
  addEventListener('hashchange', open);
  addEventListener('load', () => {
    landing.land(); // images above may have pushed it down
    if (loaded) landing.stop();
  });
  poll();
  setInterval(poll, 8000);
}

/* ---------- reveal on scroll ---------- */

function initReveal() {
  const targets = document.querySelectorAll('.section .container > *, .learn-card');
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px' }
  );
  for (const node of targets) {
    node.classList.add('reveal');
    io.observe(node);
  }
}

// The nav is fixed and its height changes with the viewport; the hero needs it.
function initNavHeight() {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const set = () => document.documentElement.style.setProperty('--nav-h', `${nav.offsetHeight}px`);
  set();
  addEventListener('resize', set);
}

export function initHome() {
  initNavHeight();
  initNextEvent();
  initChampions();
  initLive();
  initReveal();
}

export { countdown };
