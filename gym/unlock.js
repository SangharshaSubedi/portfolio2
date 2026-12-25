'use strict';

(() => {
 const enc = new TextEncoder(),
       dec = new TextDecoder(),
       $ = s => document.querySelector(s);

 const from64 = s =>
  Uint8Array.from(atob(s), c => c.charCodeAt(0));

 function to64(bytes) {
  let result = '';
  const a = new Uint8Array(bytes);

  for (let i = 0; i < a.length; i += 8192)
   result += String.fromCharCode(...a.subarray(i, i + 8192));

  return btoa(result);
 }

 const form = $('#vault-form'),
       password = $('#vault-password'),
       msg = $('#vault-message'),
       submit = $('#vault-submit');

 $('#vault-show').onclick = () => {
  const visible = password.type === 'password';
  password.type = visible ? 'text' : 'password';
  $('#vault-show').textContent = visible ? 'Hide' : 'Show';
 };

 let busy = false,
     key = null,
     vault = null,
     queue = Promise.resolve(),
     saveFailed = false;

 // Allow manual workout switching.
 function applyDaySwitch(code) {

  const oldNotice = "'<div class=\"notice\">Your rotation stays on '+esc(DAYS[S.day])+'. Viewing this day does not change it.</div>'";

  const newNotice = "'<div class=\"notice\">Your next workout is '+esc(DAYS[S.day])+'. You can start this day instead.</div><button class=\"wide primary\" data-action=\"startday\" data-i=\"'+viewed+'\">Start '+esc(DAYS[viewed])+' →</button>'";

  const oldAction = "case'dayview':previewDay=i===S.day?null:i;render();break;";

  const newAction = oldAction + "case'startday':{if(!Number.isInteger(i)||i<0||i>=DAYS.length||i===S.day)break;if(S.draft?.some(e=>e.sets?.some(x=>x.done))&&!confirm('Switching will discard the unfinished workout and its recorded sets. Continue?'))break;S.day=i;S.draft=null;S.mode='normal';S.timer=0;previewDay=null;save();render();toast(DAYS[i]+' is your next workout');break}";

  if (
   code.includes("case'startday':") ||
   !code.includes(oldNotice) ||
   !code.includes(oldAction)
  ) return code;

  return code
   .replace(oldNotice, newNotice)
   .replace(oldAction, newAction);
 }

 async function unlock(passwordText) {

  if (!globalThis.crypto?.subtle)
   throw Error(
    'Open your GitHub Pages HTTPS address in a modern browser.'
   );

  const r = await fetch('./vault.json', {
   cache: 'no-store'
  });

  if (!r.ok)
   throw Error('The encrypted vault file is missing.');

  const v = await r.json();

  if (
   v.version !== 1 ||
   v.iterations !== 600000 ||
   typeof v.id !== 'string'
  ) throw Error('Invalid vault file.');

  const base = await crypto.subtle.importKey(
   'raw',
   enc.encode(passwordText),
   'PBKDF2',
   false,
   ['deriveKey']
  );

  const derived = await crypto.subtle.deriveKey(
   {
    name: 'PBKDF2',
    salt: from64(v.salt),
    iterations: v.iterations,
    hash: 'SHA-256'
   },
   base,
   {
    name: 'AES-GCM',
    length: 256
   },
   false,
   ['encrypt', 'decrypt']
  );

  let plain;

  try {

   plain = await crypto.subtle.decrypt(
    {
     name: 'AES-GCM',
     iv: from64(v.iv),
     additionalData: enc.encode(
      'GymWork/Vault/1/' + v.id
     )
    },
    derived,
    from64(v.body)
   );

  } catch (e) {
   throw Error('Incorrect passphrase or damaged vault.');
  }

  const payload = JSON.parse(dec.decode(plain));

  let saved = null;

  const storageKey =
   'gymwork-encrypted-state-v1:' + v.id;

  try {

   const raw = localStorage.getItem(storageKey);

   if (raw) {

    const encrypted = JSON.parse(raw);

    const bytes = await crypto.subtle.decrypt(
     {
      name: 'AES-GCM',
      iv: from64(encrypted.iv),
      additionalData: enc.encode(
       'GymWork/State/1/' + v.id
      )
     },
     derived,
     from64(encrypted.body)
    );

    saved = JSON.parse(dec.decode(bytes));
   }

  } catch (e) {

   throw Error(
    'Saved workout data could not be unlocked. Do not clear your browser data; restore a backup if necessary.'
   );

  }

  // ==========================================
  // ROTATION UPDATE: START WITH ARMS + ABS
  //
  // 0 = Chest
  // 1 = Back
  // 2 = Legs
  // 3 = Arms + Abs
  // 4 = Shoulders
  //
  // Applied only once per device.
  // ==========================================

  let rotationChanged = false;

  if (!saved?.armsStart20261225) {

   const completedSets = saved?.draft?.some(
    e => e.sets?.some(x => x.done)
   );

   if (
    saved?.day === 3 ||
    !completedSets ||
    confirm(
     'Switch to Arms + Abs and discard the unfinished workout?'
    )
   ) {

    saved = {
     ...(saved || {}),
     armsStart20261225: true
    };

    if (saved.day !== 3) {

     saved.day = 3;
     saved.draft = null;
     saved.mode = 'normal';
     saved.timer = 0;

    }

    rotationChanged = true;
   }
  }

  key = derived;
  vault = v;

  function status(text, error = false) {

   const node =
    document.getElementById('vault-save-status');

   if (node) {
    node.textContent = text;
    node.classList.toggle('error', error);
   }
  }

  window.GymVault = {

   initialState: saved,

   save(state) {

    const snapshot = JSON.stringify(state);

    status('Saving…');

    queue = queue.then(async () => {

     try {

      const iv = crypto.getRandomValues(
       new Uint8Array(12)
      );

      const body = await crypto.subtle.encrypt(
       {
        name: 'AES-GCM',
        iv,
        additionalData: enc.encode(
         'GymWork/State/1/' + vault.id
        )
       },
       key,
       enc.encode(snapshot)
      );

      localStorage.setItem(
       storageKey,
       JSON.stringify({
        iv: to64(iv),
        body: to64(body)
       })
      );

      saveFailed = false;

      status('Saved privately');

     } catch (e) {

      saveFailed = true;

      status('Save failed — export backup', true);

     }

    });

    return true;
   },

   async lock() {

    await queue;

    if (
     saveFailed &&
     !confirm(
      'Your latest changes may not be saved. Lock anyway?'
     )
    ) return;

    window.location.reload();
   }
  };

  // Permanently save the one-time rotation update.
  if (rotationChanged)
   window.GymVault.save(saved);

  // Load the private application.
  document.body.innerHTML = payload.html;

  const header =
   document.querySelector('.shell header');

  const box = document.createElement('div');

  box.className = 'vault-owner-tools';

  box.innerHTML =
   '<small id="vault-save-status">Unlocked</small>' +
   '<button class="ghost vault-lock" type="button" id="vault-lock">Lock</button>';

  header?.append(box);

  document
   .getElementById('vault-lock')
   .addEventListener(
    'click',
    () => window.GymVault.lock()
   );

  for (const code of payload.scripts) {

   const script = document.createElement('script');

   script.textContent = applyDaySwitch(code);

   document.body.append(script);

   script.remove();
  }

  delete window.GymVault.initialState;
 }

 form.addEventListener('submit', async e => {

  e.preventDefault();

  if (busy) return;

  busy = true;
  submit.disabled = true;
  msg.textContent = 'Unlocking…';

  let input = password.value;

  password.value = '';

  try {

   await unlock(input);

  } catch (e) {

   msg.textContent =
    e.message || 'Could not unlock GymWork.';

   password.focus();

  } finally {

   input = '';
   busy = false;
   submit.disabled = false;

  }

 });

})();
