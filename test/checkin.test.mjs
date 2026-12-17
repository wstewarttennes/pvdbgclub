// The #tonight section (the sign-up QR): what it says, and where it lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLanding, tonightView } from '../src/checkin.js';

const state = (checkinOpen, ...statuses) => ({ checkinOpen, tournaments: statuses.map((status) => ({ status })) });

test('someone who opened #tonight always gets an answer', () => {
  const view = (extra) => tonightView({ state: null, failed: false, asked: true, ...extra });
  assert.match(view().message, /Loading/);
  assert.match(view({ failed: true }).message, /Couldn't load/);
  assert.match(view({ state: state(false, 'setup') }).message, /closed/);
  assert.match(view({ state: state(true, 'running') }).message, /closed/, 'open, but every bracket has started');
  assert.equal(view({ state: state(true, 'running', 'setup') }).message, '', 'the name box speaks for itself');
  for (const v of [view(), view({ failed: true }), view({ state: state(false, 'setup') })]) assert.equal(v.show, true);
});

test('everyone else only sees the section on club night', () => {
  const shown = (s, failed = false) => tonightView({ state: s, failed, asked: false }).show;
  assert.equal(shown(null), false);
  assert.equal(shown(null, true), false);
  assert.equal(shown(state(false, 'setup')), false);
  assert.equal(shown(state(true, 'setup')), true);
  assert.equal(shown(state(false, 'running')), true);
});

test('landing follows the box as the page fills in, until the visitor scrolls', () => {
  const win = Object.assign(new EventTarget(), { scrollY: 0, scrollTo({ top }) { this.scrollY = top; } });
  let boxAt = 1000;
  const box = { getBoundingClientRect: () => ({ top: boxAt - win.scrollY }) };
  const landing = createLanding({ win, nav: { offsetHeight: 100 }, target: () => box });

  landing.land();
  assert.equal(win.scrollY, 0, 'does nothing unless they came for sign-up');
  landing.start();
  landing.land();
  assert.equal(win.scrollY, 884);
  boxAt = 1200;
  landing.land();
  assert.equal(win.scrollY, 1084);

  win.dispatchEvent(new Event('touchmove'));
  win.scrollY = 50;
  landing.land();
  assert.equal(win.scrollY, 50, 'never pulls back someone who scrolled');
});
