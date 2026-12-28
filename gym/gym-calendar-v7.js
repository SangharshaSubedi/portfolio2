'use strict';

(() => {

 let offset = 0;
 let appNode = null;
 let observer = null;
 let lastDay = '';

 const style = document.createElement('style');

 style.textContent = `
  .gw-calendar-v7 {
   margin: 14px 0;
   padding: 12px 9px;
   border: 1px solid var(--border);
   background: var(--card);
   border-radius: 16px;
  }

  .gw7-head {
   display: flex;
   align-items: center;
   justify-content: space-between;
   gap: 6px;
   margin: 0 2px 12px;
  }

  .gw7-heading {
   min-width: 0;
   flex: 1;
   text-align: center;
  }

  .gw7-heading strong {
   display: block;
   font-size: 16px;
  }

  .gw7-heading small {
   color: var(--muted);
   font-size: 11px;
  }

  .gw7-arrow {
   padding: 5px 10px;
   font-size: 20px;
   line-height: 1;
   border: 1px solid var(--border);
   border-radius: 9px;
  }

  .gw7-grid {
   display: grid;
   grid-template-columns: repeat(7, minmax(0, 1fr));
   gap: 3px;
  }

  .gw7-cell {
   text-align: center;
   padding: 8px 1px;
   min-width: 0;
   background: #ffffff05;
   border: 1px solid transparent;
   border-radius: 9px;
  }

  .gw7-cell.current {
   border-color: var(--accent);
   background: #ff762912;
  }

  .gw7-weekday {
   font-size: 10px;
   color: var(--muted);
  }

  .gw7-date {
   font-weight: 800;
   font-size: 17px;
   display: block;
   color: var(--text);
  }

  .gw7-workout {
   font-size: 10px;
   display: block;
   overflow-wrap: anywhere;
   min-height: 25px;
   margin-top: 7px;
   line-height: 1.25;
   color: var(--muted);
  }

  .gw7-cell.completed .gw7-workout {
   color: var(--accent);
   font-weight: 750;
  }

  .gw7-cell.editable {
   cursor: pointer;
  }

  .gw7-cell.editable:focus-visible {
   outline: 2px solid var(--accent);
   outline-offset: 1px;
  }

  .gw7-manual {
   display: block;
   font-size: 9px;
   color: var(--muted);
   margin-top: 3px;
  }
 `;

 document.head.append(style);

 // JAPAN DATE AND FIXED WEEK

 const day = () =>
  new Date().toLocaleDateString('sv-SE', {
   timeZone: 'Asia/Tokyo'
  });

 const iso = d =>
  d.toISOString().slice(0, 10);

 function mondayOf(key) {

  const d = new Date(key + 'T00:00:00Z');

  d.setUTCDate(
   d.getUTCDate() -
   (d.getUTCDay() + 6) % 7
  );

  return d;
 }

 const add = (d, n) => {

  const a = new Date(d);

  a.setUTCDate(a.getUTCDate() + n);

  return a;

 };

 const fmt = d =>
  d.toLocaleDateString('en-US', {
   timeZone: 'UTC',
   month: 'short',
   day: 'numeric'
  });

 function make(tag, cls, txt) {

  const el = document.createElement(tag);

  if (cls) el.className = cls;

  if (txt !== undefined)
   el.textContent = txt;

  return el;
 }

 // MANUALLY EDIT ANY PAST OR CURRENT DATE

 function editDate(d) {

  const old = S.calendarNotes?.[d.key];

  const answer = prompt(

   'Workout on ' + d.key +
   '?\n\nEnter Chest, Back, Legs, Arms + Abs, Shoulders, Skip, or your own text.\n\nLeave empty to restore the automatic entry.',

   old ?? (d.name === '—' ? '' : d.name)

  );

  if (answer === null) return;

  let value = answer.trim().slice(0, 60);

  if (/^(skip|rest|rest day)$/i.test(value))
   value = 'Skip';

  S.calendarNotes = S.calendarNotes || {};

  if (value) {

   S.calendarNotes[d.key] = value;

  } else {

   delete S.calendarNotes[d.key];

  }

  save();

  draw();
 }

 // DRAW WEEKLY CALENDAR

 function draw() {

  if (
   typeof S === 'undefined' ||
   typeof DAYS === 'undefined'
  ) return;

  const next = document.querySelector(
   '#app .next-card'
  );

  if (!next) return;

  // Remove the older V5 calendar.

  const old = document.querySelector(
   '#app .gw-week'
  );

  if (old) old.remove();

  const now = day();

  const mon = add(
   mondayOf(now),
   offset * 7
  );

  const days = Array.from(

   { length: 7 },

   (_, i) => {

    const date = add(mon, i);

    const key = iso(date);

    const names = [

     ...new Set(

      (S.history || [])
       .filter(h => h.date === key)
       .map(h => DAYS[h.day])
       .filter(Boolean)

     )
    ];

    const active =
     key === now &&
     S.gymSession?.day === S.day &&
     Number.isFinite(S.gymSession?.startedAt);

    const skip =
     (S.rest || []).includes(key) ||
     key < now;

    return {

     key,

     date: date.getUTCDate(),

     name: names.length
      ? names.join(' / ')
      : active
       ? DAYS[S.day]
       : skip
        ? 'Skip'
        : '—',

     completed: names.length > 0

    };
   }
  );

  // Apply manually edited calendar entries.

  days.forEach(d => {

   const manual = S.calendarNotes?.[d.key];

   if (
    typeof manual === 'string' &&
    manual.trim()
   ) {

    d.name = manual;

    d.completed =
     manual.toLowerCase() !== 'skip';

    d.manual = true;
   }

  });

  const signature = JSON.stringify([
   now,
   offset,
   days
  ]);

  let panel = document.querySelector(
   '#app .gw-calendar-v7'
  );

  if (panel?.dataset.signature === signature)
   return;

  if (!panel) {

   panel = make(
    'section',
    'gw-calendar-v7'
   );

   // Place calendar above Your Rotation.

   next.before(panel);
  }

  panel.dataset.signature = signature;

  const head = make(
   'div',
   'gw7-head'
  );

  const heading = make(
   'div',
   'gw7-heading'
  );

  heading.append(

   make(
    'strong',
    '',
    offset === 0
     ? 'This week'
     : 'Previous week'
   ),

   make(
    'small',
    '',
    fmt(mon) + ' – ' + fmt(add(mon, 6))
   )

  );

  // PREVIOUS AND NEXT WEEK BUTTONS

  function arrow(text, label, change, disabled) {

   const b = make(
    'button',
    'gw7-arrow',
    text
   );

   b.type = 'button';

   b.disabled = disabled;

   b.setAttribute('aria-label', label);

   b.onclick = () => {

    offset = Math.min(
     0,
     offset + change
    );

    draw();

   };

   return b;
  }

  head.append(

   arrow('‹', 'Previous week', -1, false),

   heading,

   arrow('›', 'Next week', 1, offset === 0)

  );

  const grid = make(
   'div',
   'gw7-grid'
  );

  days.forEach((d, i) => {

   const cell = make(

    'div',

    'gw7-cell' +

    (d.key === now ? ' current' : '') +

    (d.completed ? ' completed' : '')

   );

   cell.title = d.key + ' · ' + d.name;

   cell.append(

    make(
     'span',
     'gw7-weekday',
     ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]
    ),

    make(
     'b',
     'gw7-date',
     String(d.date)
    ),

    make(
     'span',
     'gw7-workout',
     d.name
    )

   );

   // Identify manually edited entries.

   if (d.manual) {

    cell.append(
     make('small', 'gw7-manual', 'Edited')
    );

   }

   // Tap today or a past date to edit.

   if (d.key <= now) {

    cell.classList.add('editable');

    cell.setAttribute(
     'role',
     'button'
    );

    cell.setAttribute(
     'aria-label',
     'Edit workout for ' + d.key +
     ': ' + d.name
    );

    cell.tabIndex = 0;

    cell.onclick = () => editDate(d);

    cell.onkeydown = e => {

     if (
      e.key === 'Enter' ||
      e.key === ' '
     ) {

      e.preventDefault();

      editDate(d);
     }
    };
   }

   grid.append(cell);

  });

  panel.replaceChildren(
   head,
   grid
  );
 }

 // WAIT UNTIL GYMWORK IS UNLOCKED

 function boot() {

  const app = document.querySelector('#app');

  if (
   !app ||
   typeof S === 'undefined'
  ) return;

  if (appNode !== app) {

   observer?.disconnect();

   appNode = app;

   observer = new MutationObserver(draw);

   observer.observe(app, {
    childList: true,
    subtree: true
   });

  }

  draw();
 }

 const waiting = new MutationObserver(() => {

  if (
   typeof S === 'undefined' ||
   !document.querySelector('#app')
  ) return;

  waiting.disconnect();

  boot();

 });

 waiting.observe(document.body, {
  childList: true,
  subtree: true
 });

 if (
  typeof S !== 'undefined' &&
  document.querySelector('#app')
 ) {

  waiting.disconnect();

  boot();
 }

 // AUTOMATIC UPDATE AFTER MIDNIGHT

 function updateDate() {

  const current = day();

  if (current !== lastDay) {

   lastDay = current;

   boot();
  }
 }

 setInterval(updateDate, 1000);

 window.addEventListener(
  'focus',
  updateDate
 );

 document.addEventListener(
  'visibilitychange',
  () => {

   if (!document.hidden)
    updateDate();

  }
 );

})();
