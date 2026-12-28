'use strict';

(() => {

 const enc = new TextEncoder();
 const dec = new TextDecoder();
 const $ = s => document.querySelector(s);

 const from64 = s =>
  Uint8Array.from(atob(s), c => c.charCodeAt(0));

 function to64(bytes) {

  let result = '';

  const a = new Uint8Array(bytes);

  for (let i = 0; i < a.length; i += 8192)
   result += String.fromCharCode(
    ...a.subarray(i, i + 8192)
   );

  return btoa(result);
 }

 const form = $('#vault-form');
 const password = $('#vault-password');
 const msg = $('#vault-message');
 const submit = $('#vault-submit');

 // REMEMBER DEVICE OPTION

 const remember = document.createElement('input');

 remember.type = 'checkbox';
 remember.checked = true;

 remember.style.cssText =
  'width:auto;margin:0 9px 0 0;accent-color:#ff7629';

 const label = document.createElement('label');

 label.style.cssText =
  'display:flex;align-items:center;margin:14px 0;font-size:13px;cursor:pointer';

 label.append(
  remember,
  document.createTextNode('Remember this device')
 );

 submit.before(label);

 $('#vault-show').onclick = () => {

  const visible = password.type === 'password';

  password.type = visible ? 'text' : 'password';

  $('#vault-show').textContent =
   visible ? 'Hide' : 'Show';

 };

 // TRUSTED DEVICE STORAGE

 async function keyStore(action, id, value) {

  const db = await new Promise((resolve, reject) => {

   const req = indexedDB.open(
    'gymwork-trusted-device-v1',
    1
   );

   req.onupgradeneeded = () => {

    if (!req.result.objectStoreNames.contains('keys'))
     req.result.createObjectStore('keys');

   };

   req.onsuccess = () => resolve(req.result);

   req.onerror = () => reject(req.error);

   req.onblocked = () =>
    reject(Error('Device storage is blocked.'));

  });

  try {

   return await new Promise((resolve, reject) => {

    const tx = db.transaction(
     'keys',
     action === 'get' ? 'readonly' : 'readwrite'
    );

    const store = tx.objectStore('keys');

    const req = action === 'get'
     ? store.get(id)
     : action === 'put'
      ? store.put(value, id)
      : store.delete(id);

    tx.oncomplete = () => resolve(req.result);

    tx.onerror = () =>
     reject(tx.error || req.error);

    tx.onabort = () =>
     reject(tx.error || Error('Storage cancelled.'));

   });

  } finally {

   db.close();

  }
 }

 const deviceId = v => v.id + ':' + v.salt;

 let busy = false;
 let key = null;
 let vault = null;
 let queue = Promise.resolve();
 let saveFailed = false;

 // LOAD ENCRYPTED APPLICATION

 async function loadVault() {

  if (!globalThis.crypto?.subtle)
   throw Error('Open GymWork on its HTTPS website.');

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

  return v;
 }

 async function derive(v, passphrase) {

  const base = await crypto.subtle.importKey(
   'raw',
   enc.encode(passphrase),
   'PBKDF2',
   false,
   ['deriveKey']
  );

  return crypto.subtle.deriveKey(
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
 }

 // PRESERVE MANUAL WORKOUT DAY SWITCHING

 function applyDaySwitch(code) {

  const oldNotice = "'<div class=\"notice\">Your rotation stays on '+esc(DAYS[S.day])+'. Viewing this day does not change it.</div>'";

  const newNotice = "'<div class=\"notice\">Your next workout is '+esc(DAYS[S.day])+'. You can start this day instead.</div><button class=\"wide primary\" data-action=\"startday\" data-i=\"'+viewed+'\">Start '+esc(DAYS[viewed])+' →</button>'";

  const oldAction = "case'dayview':previewDay=i===S.day?null:i;render();break;";

  const newAction = oldAction + "case'startday':{if(!Number.isInteger(i)||i<0||i>=DAYS.length||i===S.day)break;if(S.draft?.some(e=>e.sets?.some(x=>x.done))&&!confirm('Switching will discard the unfinished workout. Continue?'))break;S.day=i;S.draft=null;S.mode='normal';S.timer=0;previewDay=null;S.gymSession=null;save();render();toast(DAYS[i]+' is your next workout');break}";

  if (
   code.includes("case'startday':") ||
   !code.includes(oldNotice) ||
   !code.includes(oldAction)
  ) return code;

  return code
   .replace(oldNotice, newNotice)
   .replace(oldAction, newAction);
 }

 // UNLOCK USING PASSWORD OR REMEMBERED KEY

 async function openWithKey(v, derived, mode) {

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
    'Saved workout data could not be unlocked. Do not clear browser data; restore a backup if necessary.'
   );

  }

  key = derived;
  vault = v;

  let trusted = mode === 'auto';

  let trustFailed = false;

  if (mode === 'remember') {

   try {

    await keyStore(
     'put',
     deviceId(v),
     key
    );

    trusted = true;

   } catch (e) {

    trustFailed = true;

   }

  } else if (mode === 'once') {

   try {

    await keyStore(
     'delete',
     deviceId(v)
    );

   } catch (e) {

    trustFailed = true;

   }
  }

  function status(text, error = false) {

   const n = document.getElementById(
    'vault-save-status'
   );

   if (n) {

    n.textContent = text;

    n.classList.toggle('error', error);
   }
  }

  // PRESERVE ENCRYPTED WORKOUT HISTORY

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

      status(
       'Save failed — export backup',
       true
      );

     }
    });

    return true;
   },

   async lock() {

    await queue;

    if (
     saveFailed &&
     !confirm(
      'Latest changes may not be saved. Lock anyway?'
     )
    ) return;

    try {

     await keyStore(
      'delete',
      deviceId(vault)
     );

    } catch (e) {

     alert(
      'Could not forget this device. Keep the app open and try again. Export a backup before clearing any browser data.'
     );

     return;
    }

    window.location.reload();
   }
  };

  // OPEN GYMWORK

  document.body.innerHTML = payload.html;

  const box = document.createElement('div');

  box.className = 'vault-owner-tools';

  box.innerHTML =
   '<small id="vault-save-status"></small>' +
   '<button class="ghost vault-lock" type="button" id="vault-lock">Lock &amp; forget</button>';

  document.querySelector(
   '.shell header'
  )?.append(box);

  document.getElementById(
   'vault-lock'
  ).addEventListener(
   'click',
   () => window.GymVault.lock()
  );

  status(
   trustFailed
    ? 'Device storage unavailable'
    : trusted
     ? 'Device remembered'
     : 'Unlocked',
   trustFailed
  );

  for (const code of payload.scripts) {

   const script = document.createElement('script');

   script.textContent = applyDaySwitch(code);

   document.body.append(script);

   script.remove();
  }

  delete window.GymVault.initialState;
 }

 // MANUAL LOGIN

 form.addEventListener('submit', async e => {

  e.preventDefault();

  if (busy) return;

  busy = true;

  submit.disabled = true;

  msg.textContent = 'Unlocking…';

  let input = password.value;

  password.value = '';

  try {

   const v = await loadVault();

   const derived = await derive(v, input);

   await openWithKey(
    v,
    derived,
    remember.checked ? 'remember' : 'once'
   );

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

 // AUTOMATIC LOGIN ON TRUSTED DEVICE

 async function automaticLogin() {

  busy = true;

  submit.disabled = true;

  msg.textContent = 'Checking remembered device…';

  try {

   const v = await loadVault();

   const remembered = await keyStore(
    'get',
    deviceId(v)
   );

   if (remembered) {

    await openWithKey(
     v,
     remembered,
     'auto'
    );

   } else {

    msg.textContent = '';

   }

  } catch (e) {

   msg.textContent =
    'Enter your passphrase to unlock GymWork.';

  } finally {

   busy = false;

   submit.disabled = false;

  }
 }

 automaticLogin();

})();