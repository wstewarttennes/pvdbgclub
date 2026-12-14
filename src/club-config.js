// Everything on the home page that changes from month to month lives here.
// After each club night: point NEXT_EVENT at the next Luma event.

export const NEXT_EVENT = {
  title: 'December Backgammon Club',
  start: '2026-12-16T19:00:00-05:00',
  end: '2026-12-16T22:00:00-05:00',
  venue: 'Courtland Club',
  address: '51 Courtland St, Providence',
  rsvp: 'https://luma.com/ny2uob84',
  formats: ['1-point tournament', '3-point tournament for advanced players'],
};

// The tournament app (wstewarttennes/pvdbg-tournament), live on the dijondreams box.
// Powers the "live tonight" check-in + brackets. Override at build time, e.g. for a
// local copy:  VITE_BRACKET_URL=http://localhost:4100 npm run build
// (VITE_BRACKET_URL= with nothing after it hides the section.)
export const BRACKET_URL = (import.meta.env.VITE_BRACKET_URL ?? 'https://bracket.pvdbackgammon.club').replace(/\/+$/, '');

export const LINKS = {
  thirtySixRolls: 'https://thirtysixrolls.com/',
  oddsDemo: 'https://thirtysixrolls.com/#/odds',
  introDemo: 'https://thirtysixrolls.com/#/intro',
};
