'use strict';

(() => {

 // ==========================================
 // GYMWORK FINAL WORKOUT UPDATE
 // ==========================================

 function upgradeWorkout() {

  if (S.gymworkUpdate4) return;

  // Arms + Abs was already completed.
  // Shoulders is the next workout.

  const shouldersFinished = S.history.some(
   h => h.day === 4 && h.date >= '2026-12-25'
  );

  if (S.day !== 4 && !shouldersFinished) {

   if (
    S.draft?.some(e => e.sets?.some(x => x.done)) &&
    !confirm(
     'Move to Shoulders and discard the unfinished log?'
    )
   ) return;

   S.day = 4;
   S.draft = null;
   S.mode = 'normal';
   S.timer = 0;
   previewDay = null;
  }

  // Biceps and hammer curls use dumbbells.

  function fixCurl(e) {

   if (!['e13', 'e14'].includes(e.id))
    return;

   if (e.m !== 'db10') {

    e.m = 'db10';

    e.sets = Array.from(
     { length: 4 },
     () => ({
      w: 5,
      r: 10,
      done: false
     })
    );
   }

   e.name = e.id === 'e13'
    ? 'Dumbbell Biceps Curl'
    : 'Dumbbell Hammer Curl';

   e.note = e.id === 'e13'
    ? 'Weight per hand; 6 kg alternative.'
    : 'Weight per hand.';
  }

  // Every exercise requires four sets.
  // Keep existing weights and rep targets.

  function fourSets(sets, keepDone = false) {

   if (
    keepDone &&
    sets.slice(4).some(x => x.done)
   ) return sets;

   const result = sets.slice(0, 4).map(s => ({
    ...s,
    done: keepDone && !!s.done
   }));

   while (result.length < 4) {

    result.push({
     ...(result.at(-1) || {
      w: null,
      r: 10
     }),
     done: false
    });
   }

   return result;
  }

  S.routine[3].forEach(fixCurl);

  S.routine.forEach(day => {

   day.forEach(e => {
    e.sets = fourSets(e.sets);
   });

  });

  Object.keys(S.last).forEach(k => {
   S.last[k] = fourSets(S.last[k]);
  });

  if (S.draft) {

   S.draft.forEach(e => {

    if (
     S.day === 3 &&
     !e.sets.some(x => x.done)
    ) fixCurl(e);

    e.sets = fourSets(e.sets, true);

   });
  }

  S.gymworkUpdate3 = true;
  S.gymworkUpdate4 = true;

  save();
  render();
 }

 // ==========================================
 // YOUTUBE EXERCISE VIDEOS
 // ==========================================

 const videos = {

  // CHEST

  'chest press': [
   ['lRo9zZ7EwpM', 'Machine Chest Press']
  ],

  'incline chest press': [
   ['WxrKIPbeQP8', 'Incline Chest Press']
  ],

  'pec deck / cable fly': [
   ['hZ0CGRaKwbQ', 'Pec Deck'],
   ['uJV_PE1V_PI', 'Cable Fly']
  ],

  'dumbbell bench press': [
   ['AduT4Eq-iP0', 'Dumbbell Bench Press']
  ],

  // BACK

  'lat pulldown': [
   ['LyFckLyoWDw', 'Lat Pulldown']
  ],

  'row': [
   ['BeTZjAneZpk', 'Plate-loaded Row']
  ],

  'seated row': [
   ['CsROhQ1onAg', 'Seated Cable Row']
  ],

  'face pull': [
   ['0Po47vvj9g4', 'Cable Face Pull']
  ],

  // LEGS

  'leg press': [
   ['p5dCqF7wWUw', 'Leg Press']
  ],

  'hack squat (calf)': [
   ['6LGmIoadgq8', 'Hack Squat Calf Raise']
  ],

  'seated leg curl': [
   ['_2Kd0d-JEUM', 'Seated Leg Curl'],
   ['xd9m2S_Rw4s', 'Leg Extension Alternative']
  ],

  'leg extension': [
   ['xd9m2S_Rw4s', 'Leg Extension']
  ],

  'dumbbell calf raise': [
   ['wxwY7GXxL4k', 'Dumbbell Calf Raise']
  ],

  // ARMS + ABS

  'dumbbell biceps curl': [
   ['d_TfENBv38s', 'Dumbbell Biceps Curl']
  ],

  'dumbbell hammer curl': [
   ['CFBZ4jN1CMI', 'Dumbbell Hammer Curl']
  ],

  'triceps pushdown': [
   ['2-LAMcpzODU', 'Cable Triceps Pushdown']
  ],

  'triceps extension': [
   [
    '1u18yJELsh0',
    'Overhead Cable Extension (if this is your variation)'
   ]
  ],

  'abdominal crunch': [
   ['m_TnNDJAUF8', 'Abdominal Crunch Machine']
  ],

  'rotary torso': [
   ['97boSjZ0erk', 'Rotary Torso']
  ],

  // SHOULDERS

  'shoulder press': [
   ['Gkk-6q7Rq-s', 'Machine Shoulder Press']
  ],

  'lateral raise': [
   ['JlT2xB92lY8', 'Cable Lateral Raise'],
   ['PzsMitRdI_8', 'Dumbbell Lateral Raise']
  ],

  'pec deck reverse fly': [
   ['dC7jhEk-29A', 'Reverse Pec Deck']
  ],

  'cable exercise (confirm name)': [
   [
    'WNz7O59GORA',
    'Possible match: Cable Upright Row — confirm first'
   ]
  ]

 };

 // ==========================================
 // VIDEO PLAYER INTERFACE
 // ==========================================

 function videoPopup(name) {

  const list = videos[name.toLowerCase().trim()];

  const dialog = document.createElement('dialog');

  dialog.style.cssText = `
   width: min(94vw, 560px);
   max-height: 85vh;
   overflow: auto;
   background: #1d1a18;
   color: #f8eedb;
   border: 1px solid #39312e;
   border-radius: 18px;
   padding: 18px;
  `;

  const title = document.createElement('h2');

  title.textContent = name;

  dialog.append(title);

  const close = document.createElement('button');

  close.textContent = 'Close ×';

  close.style.cssText = `
   float: right;
   margin-bottom: 12px;
  `;

  close.onclick = () => dialog.close();

  dialog.prepend(close);

  function link(url, label) {

   const a = document.createElement('a');

   a.href = url;
   a.target = '_blank';
   a.rel = 'noopener noreferrer';
   a.textContent = label;

   a.style.cssText = `
    display: block;
    color: #ff7629;
    margin: 10px 0;
   `;

   dialog.append(a);
  }

  if (list) {

   for (const [id, label] of list) {

    const p = document.createElement('p');

    p.textContent = label;

    dialog.append(p);

    const video = document.createElement('iframe');

    video.src =
     'https://www.youtube-nocookie.com/embed/' + id;

    video.title = label;

    video.loading = 'lazy';

    video.referrerPolicy =
     'strict-origin-when-cross-origin';

    video.allow =
     'accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen';

    video.allowFullscreen = true;

    video.style.cssText = `
     width: 100%;
     aspect-ratio: 16 / 9;
     border: 0;
     border-radius: 10px;
    `;

    dialog.append(video);

    link(
     'https://www.youtube.com/watch?v=' + id,
     'Open in YouTube ↗'
    );
   }

  } else {

   // Search option for additional machines.

   link(
    'https://www.youtube.com/results?search_query=' +
     encodeURIComponent(name + ' exercise tutorial'),
    'Find a tutorial on YouTube ↗'
   );
  }

  document.body.append(dialog);

  dialog.addEventListener(
   'close',
   () => dialog.remove(),
   { once: true }
  );

  dialog.showModal();
 }

 // ==========================================
 // ADD VIDEO BUTTONS TO EXERCISE CARDS
 // ==========================================

 function attachVideoButtons() {

  const cards = document.querySelectorAll(
   '.exercise-card, .card.machine'
  );

  for (const card of cards) {

   const name = card.querySelector('h3')?.textContent;

   const tools = card.querySelector(
    '.exercise-tools, .machine-actions'
   );

   if (
    !name ||
    !tools ||
    tools.querySelector('[data-gym-video]')
   ) continue;

   const button = document.createElement('button');

   button.type = 'button';

   button.className = 'textbtn';

   button.dataset.gymVideo = '1';

   button.textContent = '▶ Video';

   button.onclick = () => videoPopup(name);

   tools.append(button);
  }
 }

 function installVideos() {

  attachVideoButtons();

  const observer = new MutationObserver(
   attachVideoButtons
  );

  for (const selector of ['#app', '#modalbody']) {

   const node = document.querySelector(selector);

   if (node) {

    observer.observe(node, {
     childList: true,
     subtree: true
    });

   }
  }
 }

 // ==========================================
 // WAIT UNTIL GYMWORK IS UNLOCKED
 // ==========================================

 let installed = false;

 const boot = new MutationObserver(start);

 function start() {

  if (
   installed ||
   typeof S === 'undefined' ||
   typeof save !== 'function' ||
   !document.querySelector('#app')
  ) return;

  installed = true;

  boot.disconnect();

  upgradeWorkout();

  installVideos();
 }

 boot.observe(document.body, {
  childList: true,
  subtree: true
 });

 start();

})();
