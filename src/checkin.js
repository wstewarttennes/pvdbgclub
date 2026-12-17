// Self check-in on club night: players open the site on their phone, pick a
// bracket, and add their name. Only works while the organizer has check-in
// open in the tournament app. Returning players pick their name from the club
// records so their rating carries over; no accounts.

const STORE = 'pvdbg-checkin';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text; // names are user-typed: text, never HTML
  return node;
}

// What the #tonight section says. `asked` = they opened #tonight (the sign-up QR),
// so it always answers them; everyone else only sees it on club night.
export function tonightView({ state, failed, asked }) {
  if (!state) {
    const message = failed
      ? "Couldn't load sign-up. Check your signal; this page keeps trying. Or find the organizer."
      : 'Loading sign-up…';
    return { show: asked, live: false, running: false, message };
  }
  const tournaments = state.tournaments || [];
  const running = tournaments.some((t) => t.status === 'running');
  const live = running || Boolean(state.checkinOpen);
  const open = state.checkinOpen && tournaments.some((t) => t.status === 'setup');
  const message = open ? '' : 'Sign-up is closed right now. Already signed up? You’re set. If not, ask the organizer.';
  return { show: live || asked, live, running, message };
}

// The section fills in after the page loads, so the browser's own jump to #tonight
// lands in the wrong place. This repeats the jump as it fills in, and gives up for
// good the moment the visitor scrolls, taps or types.
export function createLanding({ win, nav, target }) {
  let active = false;
  const stop = () => {
    active = false;
  };
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) win.addEventListener(type, stop, { passive: true });
  return {
    start() {
      active = true;
    },
    stop,
    land() {
      const node = active && target();
      if (!node) return;
      const top = node.getBoundingClientRect().top + win.scrollY - nav.offsetHeight - 16;
      win.scrollTo({ top, behavior: 'instant' });
    },
  };
}

export function createCheckin({ root, bracketUrl, onJoined }) {
  let members = [];
  let chosen = null; // tournament id
  let tournaments = [];
  let built = false;
  let busy = false;

  const mine = () => {
    try {
      return JSON.parse(localStorage.getItem(STORE) || 'null');
    } catch {
      return null;
    }
  };

  fetch(`${bracketUrl}/api/members`)
    .then((r) => (r.ok ? r.json() : []))
    .then((names) => {
      members = names;
      // The datalist below exists from the start (the fetch resolves after this
      // function returns), even before it is attached to the page.
      datalist.replaceChildren(...members.map((n) => Object.assign(document.createElement('option'), { value: n })));
    })
    .catch(() => {});

  const heading = el('h3', 'checkin-title', 'Check in for tonight');
  const sub = el('p', 'checkin-sub', 'Pick one tournament, then find your name. New? Just type it.');
  const choices = el('div', 'checkin-choices');
  const form = el('form', 'checkin-form');
  const input = Object.assign(el('input', 'checkin-input'), {
    type: 'text',
    name: 'name',
    placeholder: 'Your name',
    autocomplete: 'off',
    autocapitalize: 'words',
    enterKeyHint: 'go',
    maxLength: 40,
    required: true,
  });
  input.setAttribute('list', 'checkin-members');
  input.setAttribute('aria-label', 'Your name');
  const datalist = Object.assign(document.createElement('datalist'), { id: 'checkin-members' });
  const submit = Object.assign(el('button', 'btn btn-primary checkin-submit', 'Check in'), { type: 'submit' });
  const message = el('div', 'checkin-message');
  message.setAttribute('role', 'status');
  form.append(input, datalist, submit);

  function setMessage(text, kind = '') {
    message.className = `checkin-message ${kind}`;
    message.replaceChildren(el('p', '', text));
  }

  async function join(name, confirmNew = false) {
    if (busy) return;
    if (!chosen) return setMessage('Pick the 1-point or 3-point tournament first.', 'warn');
    busy = true;
    submit.disabled = true;
    try {
      const res = await fetch(`${bracketUrl}/api/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: chosen, name, confirmNew }),
      });
      const data = await res.json();
      if (res.ok) {
        localStorage.setItem(STORE, JSON.stringify({ name: data.name, tournament: data.tournament, at: Date.now() }));
        input.value = '';
        renderDone();
        onJoined?.(data.state);
        return;
      }
      if (data.suggestions?.length) {
        // Looks like someone already in the club records: let them pick it.
        message.className = 'checkin-message warn';
        message.replaceChildren(
          el('p', '', 'Is one of these you?'),
          ...data.suggestions.map((s) => {
            const b = el('button', 'checkin-pick', s);
            b.type = 'button';
            b.onclick = () => join(s);
            return b;
          }),
          Object.assign(el('button', 'checkin-pick new', `No — I'm new, add "${name}"`), {
            type: 'button',
            onclick: () => join(name, true),
          })
        );
        return;
      }
      setMessage(data.error || 'Something went wrong — find the organizer.', 'error');
    } catch {
      setMessage("Couldn't reach the tournament — check your signal and try again.", 'error');
    } finally {
      busy = false;
      submit.disabled = false;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (name) join(name);
  });

  function renderChoices() {
    const open = tournaments.filter((t) => t.status === 'setup');
    if (chosen && !open.some((t) => t.id === chosen)) chosen = null;
    if (!chosen && open.length === 1) chosen = open[0].id;
    choices.replaceChildren(
      ...open.map((t) => {
        const b = el('button', `checkin-choice${t.id === chosen ? ' is-chosen' : ''}`);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(t.id === chosen));
        b.append(el('span', 'checkin-choice-label', t.label), el('span', 'checkin-choice-meta', `${t.players.length} checked in`));
        b.onclick = () => {
          chosen = t.id;
          renderChoices();
          input.focus();
        };
        return b;
      })
    );
  }

  function renderDone() {
    const me = mine();
    const done = el('div', 'checkin-done');
    root.replaceChildren(done);
    done.append(
      el('span', 'checkin-done-mark', '✓'),
      el('h3', 'checkin-title', `You're in, ${me.name}`),
      el('p', 'checkin-sub', `${me.tournament} tournament. Brackets go up when the organizer starts it — keep this page open.`)
    );
    const again = el('button', 'checkin-again', 'Check in someone else');
    again.type = 'button';
    again.onclick = () => {
      localStorage.removeItem(STORE);
      built = false;
      build();
    };
    done.append(again);
  }

  function build() {
    built = true;
    message.replaceChildren();
    root.replaceChildren(heading, sub, choices, form, message);
    renderChoices();
  }

  return {
    update(state) {
      tournaments = state.tournaments || [];
      const open = state.checkinOpen && tournaments.some((t) => t.status === 'setup');
      root.hidden = !open;
      if (!open) {
        built = false;
        return;
      }
      const me = mine();
      // Remember a check-in for this night only (12 hours).
      if (me && Date.now() - me.at < 12 * 3600 * 1000) {
        if (!root.querySelector('.checkin-done')) renderDone();
        return;
      }
      if (!built) build();
      else renderChoices();
    },
  };
}
