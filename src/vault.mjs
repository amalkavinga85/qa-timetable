// Encrypted vault for the timetable site. Runs in the browser (inlined into index.html
// by scripts/build-page.mjs) and in Node 20+ (scripts/init-vault.mjs). Web Crypto only.
//
// vault.json layout (safe to publish; contains no readable data):
// {
//   v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iter }, keyId, updated,
//   data:  { iv, ct }                         timetable JSON, AES-256-GCM with the data key (DEK)
//   users: [{
//     uid,                                    SHA-256 of the lower-cased username (names aren't stored in clear)
//     role: "admin" | "user", status: "active" | "blocked",
//     salt, wrap: { iv, ct } | null,          {dek[, amk]} encrypted with a key derived from the user's password
//     meta: { iv, ct }                        {username, password, created, ...} encrypted with the admin key (AMK)
//   }]
// }
// Blocking, deleting or resetting a user rotates the DEK, so any copy of the old key stops working.

const Vault = (() => {
  const C = globalThis.crypto, S = C.subtle;
  const te = new TextEncoder(), td = new TextDecoder();
  const ITER = 310000;

  const toB64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const rand = n => C.getRandomValues(new Uint8Array(n));
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const norm = u => String(u || '').trim().toLowerCase();

  async function uidOf(username) { return hex(await S.digest('SHA-256', te.encode('tt-user:' + norm(username)))); }
  async function newKey() { return S.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); }
  async function exportKey(k) { return toB64(await S.exportKey('raw', k)); }
  async function importKey(b64) { return S.importKey('raw', fromB64(b64), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']); }
  async function passKey(username, password, saltB64, iter = ITER) {
    const base = await S.importKey('raw', te.encode(norm(username) + ':' + password), 'PBKDF2', false, ['deriveKey']);
    return S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations: iter },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(key, obj) {
    const iv = rand(12);
    const ct = await S.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)));
    return { iv: toB64(iv), ct: toB64(ct) };
  }
  async function open(key, box) {
    const pt = await S.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.ct));
    return JSON.parse(td.decode(pt));
  }

  // ---- Readable passwords that are easy to type and share ----
  const WORDS = ('amber anchor apple arrow aspen atlas autumn bamboo basil beacon birch blaze bloom bolt breeze brook cactus canyon cedar cherry cliff clover cobalt comet coral cosmos crane crystal daisy delta dune eagle echo ember falcon fern fjord flame forest frost galaxy garnet ginger glacier granite harbor hazel heron honey indigo iris island ivory jade jasmine kiwi lagoon lantern lemon lilac lotus lunar maple marble meadow mint misty nectar noble oasis ocean olive onyx opal orbit orchid otter panda pearl pebble pepper pine planet plum polar prism quartz raven reef ripple river robin ruby saffron sage sapphire shadow sierra silver solar sparrow spruce storm summit sunny thunder tiger topaz tulip velvet violet willow winter zephyr').split(' ');
  function generatePassword() {
    const r = n => { const x = new Uint32Array(1); C.getRandomValues(x); return x[0] % n; };
    const w = () => WORDS[r(WORDS.length)];
    return `${w()}-${w()}-${w()}-${String(r(90) + 10)}`;
  }

  // ---- Sign in: returns { uid, role, dek, amk|null, meta|null } or throws Error('blocked'|'invalid') ----
  async function signIn(vault, username, password) {
    const uid = await uidOf(username);
    const u = vault.users.find(x => x.uid === uid);
    if (!u) { await passKey(username, password, toB64(rand(16)), vault.kdf.iter); throw new Error('invalid'); } // same timing
    if (u.status === 'blocked' || !u.wrap) throw new Error('blocked');
    let payload;
    try { payload = await open(await passKey(username, password, u.salt, vault.kdf.iter), u.wrap); }
    catch { throw new Error('invalid'); }
    const dek = await importKey(payload.dek);
    const amk = payload.amk ? await importKey(payload.amk) : null;
    return { uid, role: u.role, dek, amk, dekB64: payload.dek, amkB64: payload.amk || null };
  }
  async function readData(vault, dek) { return open(dek, vault.data); }

  // ---- Admin operations (need the AMK + DEK). All return a NEW vault object. ----
  async function listUsers(vault, amk) {
    return Promise.all(vault.users.map(async u => ({ uid: u.uid, role: u.role, status: u.status, ...(await open(amk, u.meta)) })));
  }
  async function makeEntry({ username, password, role, created, extra }, dekB64, amk, amkB64) {
    const salt = toB64(rand(16));
    const payload = role === 'admin' ? { dek: dekB64, amk: amkB64 } : { dek: dekB64 };
    return {
      uid: await uidOf(username), role, status: 'active', salt,
      wrap: await seal(await passKey(username, password, salt), payload),
      meta: await seal(amk, { username: norm(username), password, created: created || new Date().toISOString(), ...(extra || {}) }),
    };
  }
  // Re-key everything: new DEK, data re-encrypted, every active user re-wrapped.
  async function rebuild(vault, { data, people, amk, amkB64 }) {
    const dek = await newKey(), dekB64 = await exportKey(dek);
    const users = [];
    for (const p of people) {
      if (p.status === 'blocked') {
        users.push({ uid: await uidOf(p.username), role: p.role, status: 'blocked', salt: null, wrap: null,
          meta: await seal(amk, { username: p.username, password: p.password, created: p.created, blockedAt: p.blockedAt || new Date().toISOString() }) });
      } else {
        users.push(await makeEntry({ username: p.username, password: p.password, role: p.role, created: p.created }, dekB64, amk, amkB64));
      }
    }
    const out = { v: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iter: ITER }, keyId: toB64(rand(9)),
      updated: new Date().toISOString(), data: await seal(dek, data), users };
    return { vault: out, dek, dekB64 };
  }
  // Swap timetable data only (no re-key).
  async function replaceData(vault, dek, data) {
    return { ...vault, updated: new Date().toISOString(), data: await seal(dek, data) };
  }
  // First-time setup
  async function create({ data, admin }) {
    const amk = await newKey(), amkB64 = await exportKey(amk);
    const res = await rebuild(null, { data, amk, amkB64,
      people: [{ username: norm(admin.username), password: admin.password, role: 'admin', status: 'active', created: new Date().toISOString() }] });
    return res.vault;
  }

  return { uidOf, signIn, readData, listUsers, rebuild, replaceData, create, generatePassword,
           importKey, exportKey, seal, open, norm, ITER };
})();

export default Vault;
