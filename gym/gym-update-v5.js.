'use strict';

(() => {

 let installed = false;

 const boot = new MutationObserver(start);

 boot.observe(document.body, {
  childList: true,
  subtree: true
 });

 start();

 function start() {

  if (
   installed ||
   typeof S === 'undefined' ||
   typeof render !== 'function' ||
   !document.querySelector('#app')
  ) return;

  installed = true;
  boot.disconnect();

  // STYLING

  const css = document.createElement('style');

  css.textContent = `
   .gw-week {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 13px 9px;
    margin: 0 0 12px;
   }

   .gw-week-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 4px 9px;
    gap: 8px;
   }

   .gw-week-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 3px;
   }

   .gw-day {
    text-align: center;
    border: 1px solid transparent;
    border-radius: 9px;
    padding: 7px 1px;
    min-width: 0;
   }

   .gw-day.gw-today {
    border-color: var(--accent);
    background: #ff762912;
   }

   .gw-date {
    font-size: 11px;
    color: var(--muted);
    display: block;
   }

   .gw-date b {
    display: block;
    color: var(--text);
    font-size: 16px;
   }

   .gw-day-name {
    display: block;
    font-size: 10px;
    line-height: 1.3;
    overflow-wrap: anywhere;
    margin-top: 7px;
    min-height: 26px;
    color: var(--muted);
   }

   .gw-done .gw-day-name {
    color: var(--accent);
    font-weight: 700;
   }

   .gw-session {
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--card);
    padding: 14px;
    margin: 10px 0;
   }

   .gw-session .gw-clock {
    font-size: 27px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
   }

   .gw-time {
    font-size: 12px;
    color: var(--muted);
    margin-top: 7px;
   }

   .gw-skip {
    border: 1px solid var(--border) !important;
    border-radius: 9px !important;
    padding: 7px 9px !important;
    white-space: nowrap;
    color: var(--muted) !important;
   }

   .gw-skip[data-skipped="true"] {
    color: var(--accent) !important;
    border-color: var(--accent) !important;
   }

   .gw-skipped {
    opacity: .65;
   }
  `;

  document.head.append(css);

  // TIME FORMATTING

  const clock = t =>
   new Date(t).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit'
   });

  const elapsed = ms => {

   const s = Math.max(
    0,
    Math.floor(ms / 1000)
   );

   return [
    Math.floor(s / 3600),
    Math.floor(s / 60) % 60,
    s % 60
   ].map(n => String(n).padStart(2, '0')).join(':');
  };

  const duration = ms => {

   const m = Math.max(
    0,
    Math.round(ms / 60000)
   );

   return (
    Math.floor(m / 60)
     ? Math.floor(m / 60) + 'h '
     : ''
   ) + m % 60 + 'm';
  };

  const session = () =>
   S.gymSession?.day === S.day &&
   Number.isFinite(S.gymSession.startedAt)
    ? S.gymSession
    : null;

  const timeText = h =>
   Number.isFinite(h.startedAt) &&
   Number.isFinite(h.endedAt)
    ? clock(h.startedAt) +
      ' – ' +
      clock(h.endedAt) +
      ' · ' +
      duration(h.endedAt - h.startedAt)
    : '';

  const node = (tag, cls, txt) => {

   const n = document.createElement(tag);

   if (cls) n.className = cls;

   if (txt != null) n.textContent = txt;

   return n;
  };

  // FIXED MONDAY TO FRIDAY CALENDAR

  function week() {

   if (document.querySelector('.gw-week'))
    return;

   const hero = document.querySelector(
    '#app .landing-hero'
   );

   if (!hero) return;

   const current = today();

   const monday = new Date(
    current + 'T00:00:00Z'
   );

   monday.setUTCDate(
    monday.getUTCDate() -
    (monday.getUTCDay() + 6) % 7
   );

   const section = node('section', 'gw-week');

   const head = node('div', 'gw-week-head');

   head.append(
    node('strong', '', 'This week'),
    node('small', 'sub', 'Mon – Fri')
   );

   const grid = node('div', 'gw-week-grid');

   for (let i = 0; i < 5; i++) {

    const date = new Date(monday);

    date.setUTCDate(date.getUTCDate() + i);

    const key = date.toISOString().slice(0, 10);

    const completed = S.history.filter(
     h => h.date === key
    );

    const names = [
     ...new Set(
      completed.map(h => DAYS[h.day]).filter(Boolean)
     )
    ];

    const running =
     key === current && session();

    const skipped = S.rest.includes(key);

    const label = names.length
     ? names.join(' / ')
     : running
      ? DAYS[S.day]
      : skipped || key < current
       ? 'Skip'
       : '—';

    const cell = node(
     'div',
     'gw-day' +
      (key === current ? ' gw-today' : '') +
      (names.length ? ' gw-done' : '')
    );

    const dateEl = node(
     'span',
     'gw-date',
     ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][i]
    );

    dateEl.append(
     node('b', '', String(date.getUTCDate()))
    );

    cell.append(
     dateEl,
     node('span', 'gw-day-name', label)
    );

    cell.title = key + (
     completed.length
      ? ': ' + completed.map(h =>
         DAYS[h.day] +
         (timeText(h) ? ' · ' + timeText(h) : '')
        ).join('; ')
      : ''
    );

    grid.append(cell);
   }

   section.append(head, grid);

   hero.before(section);
  }

  // START GYM SESSION

  function startSession() {

   if (!session()) {

    S.gymSession = {
     day: S.day,
     startedAt: Date.now()
    };

    save();
   }
  }

  // UPDATE INTERFACE

  function decorate() {

   if (tab === 'home') {

    week();

    const homeButton = document.querySelector(
     '.next-card .start'
    );

    if (homeButton) {

     homeButton.textContent = session()
      ? 'Continue workout →'
      : 'Start workout →';
    }
   }

   if (
    tab === 'workout' &&
    (previewDay === null || previewDay === S.day)
   ) {

    const head = document.querySelector(
     '#app .workhead'
    );

    if (
     head &&
     !document.querySelector('.gw-session')
    ) {

     const panel = node('section', 'gw-session');

     const s = session();

     if (s) {

      panel.append(
       node(
        'div',
        'eyebrow',
        'SESSION IN PROGRESS'
       ),

       node(
        'div',
        'gw-clock',
        elapsed(Date.now() - s.startedAt)
       ),

       node(
        'small',
        'gw-time',
        'Started at ' + clock(s.startedAt)
       )
      );

     } else {

      const b = node(
       'button',
       'primary wide',
       'Start workout'
      );

      b.type = 'button';

      b.addEventListener('click', () => {
       startSession();
       render();
      });

      panel.append(
       node(
        'div',
        'sub',
        'Track your actual gym time'
       ),
       b
      );
     }

     head.after(panel);
    }

    const end = document.querySelector(
     '#app [data-action="finish"]'
    );

    if (end)
     end.textContent = 'End workout →';

    // INDIVIDUAL EXERCISE SKIPPING

    document.querySelectorAll(
     '#app [data-action="skipex"]'
    ).forEach(b => {

     const e = S.draft?.[Number(b.dataset.i)];

     if (!e) return;

     b.classList.add('gw-skip');

     b.dataset.skipped = String(!!e.skip);

     b.textContent = e.skip
      ? 'Undo skip'
      : 'Skip exercise';

     b.closest('.exercise-card')
      ?.classList.toggle('gw-skipped', !!e.skip);

    });
   }

   // DISPLAY SESSION DURATION IN HISTORY

   if (tab === 'history') {

    document.querySelectorAll(
     '#app [data-action="log"]'
    ).forEach(b => {

     const h = S.history[Number(b.dataset.i)];

     const card = b.closest('article');

     if (
      !h ||
      !card ||
      card.querySelector('.gw-time')
     ) return;

     const label = timeText(h);

     if (label)
      card.append(node('p', 'gw-time', label));

    });
   }
  }

  // SKIP INSIDE EXERCISE DETAILS

  function modalSkip() {

   if (
    !modal.open ||
    tab !== 'workout' ||
    editingExercise < 0 ||
    (previewDay !== null && previewDay !== S.day)
   ) return;

   const e = S.draft?.[editingExercise];

   const host = document.querySelector('#modalbody');

   if (
    !host ||
    !e ||
    host.querySelector('[data-gw-modal-skip]')
   ) return;

   const b = node(
    'button',
    'wide ghost gw-skip',
    e.skip ? 'Undo skip' : 'Skip this exercise'
   );

   b.type = 'button';

   b.dataset.gwModalSkip = '1';

   b.dataset.skipped = String(!!e.skip);

   b.onclick = () => {

    e.skip = !e.skip;

    save();
    close();
    render();

   };

   host.append(b);
  }

  const originalRender = render;

  render = function() {

   originalRender();

   decorate();
  };

  // END WORKOUT AND SAVE ACTUAL TIME

  const originalFinish = finish;

  finish = function() {

   const d = draft();

   const eligible =
    d.every(e =>
     e.skip || e.sets.every(s => s.done)
    ) &&
    d.some(e =>
     e.sets.some(s => s.done)
    );

   if (!eligible)
    return originalFinish();

   const s = session();

   if (
    !s &&
    !confirm(
     'No start time was recorded. End workout without a duration?'
    )
   ) return;

   const end = Date.now();

   const before = S.history[0];

   originalFinish();

   const h = S.history[0];

   if (h && h !== before) {

    if (s) {

     h.startedAt = s.startedAt;

     h.endedAt = end;
    }

    S.gymSession = null;

    save();

    render();
   }
  };

  // HANDLE HOME START BUTTON AND REST DAYS

  document.addEventListener('click', ev => {

   const b = ev.target.closest?.('button');

   if (!b || b.disabled) return;

   if (b.matches('.next-card .start'))
    startSession();

   if (b.dataset.action === 'confirmrest')
    S.gymSession = null;

  }, true);

  const observer = new MutationObserver(
   modalSkip
  );

  const host = document.querySelector(
   '#modalbody'
  );

  if (host) {

   observer.observe(host, {
    childList: true,
    subtree: true
   });
  }

  // LIVE WORKOUT TIMER

  setInterval(() => {

   const s = session();

   const el = document.querySelector(
    '.gw-clock'
   );

   if (s && el) {

    el.textContent = elapsed(
     Date.now() - s.startedAt
    );
   }

  }, 1000);

  render();
 }

})();