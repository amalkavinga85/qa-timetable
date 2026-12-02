/*
 * Refresh timetable.json from the TermTime portal.
 *
 * HOW TO USE
 *   1. Sign in at https://ttportalqalive.com and open your schedule page.
 *   2. Open the browser DevTools console (F12 -> Console).
 *   3. Paste this whole file and press Enter.
 *   4. A fresh timetable.json downloads. Load it in the site's Update timetable dialog
 *      (admins only) and press Publish. Never upload the plain file to GitHub.
 *
 * It only runs inside your signed-in session and uses the same requests the
 * portal page itself makes. Other students' IDs and lecturer names are left out
 * (data minimisation); online classes keep their Engageli join link.
 */
(async () => {
  const COURSE = 'BSc (Hons) Computer Science';
  const GROUP = 'GRP A';
  const TERM_WEEK1_MONDAY = '2026-09-21'; // TermTime "week 1" for 2026/27

  // Reuse the exact schedule request the page made (it carries your student id).
  const entry = performance.getEntriesByType('resource')
    .map(e => e.name).find(u => u.includes('/php/ModuleOfferActJson.php'));
  if (!entry) { alert('Open your Schedule page first, then run this again.'); return; }

  const get = u => fetch(u, { credentials: 'include' }).then(r => r.json());
  const [j, rooms, mos] = await Promise.all([
    get(entry), get('/php/RoomsDenormal.php'), get('/php/ModuleOfferFullJson.php'),
  ]);

  const out = toTimetable(j, rooms.Rs, mos.MOs, { COURSE, GROUP, TERM_WEEK1_MONDAY });
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob), download: 'timetable.json',
  });
  document.body.appendChild(a); a.click(); a.remove();
  console.log(`timetable.json: ${out.sessions.length} sessions, last changed ${out.lastChanged}`);

  // Same logic as scripts/transform.mjs
  // Lecturer names are not kept (data minimisation). Before dropping them, flag one-off sessions
  // taught by someone other than the usual lecturer, so the site can still say "different lecturer".
  function dropLecturers(sessions) {
    const clean = n => String(n).replace(/\s*\(\d+\)\s*$/, '');
    const sig = s => (s.staff || []).map(clean).sort().join('|');
    const dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
    const byAct = {};
    sessions.forEach(s => (byAct[s.activityId] = byAct[s.activityId] || []).push(s));
    const groups = Object.values(byAct), regular = groups.filter(g => g.length > 2);
    groups.filter(g => g.length <= 2).flat().forEach(s => {
      if (!Array.isArray(s.staff)) return;
      const base = regular.find(g => g[0].moduleCode === s.moduleCode && g[0].type === s.type &&
        dow(g[0].date) === dow(s.date) && !g.some(x => x.date === s.date));
      if (base && Array.isArray(base[0].staff) && sig(base[0]) !== sig(s)) s.lecturerChanged = true;
    });
    sessions.forEach(s => { delete s.staff; });
    return sessions;
  }

  function toTimetable(j, R, M, cfg) {
    const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const pad = n => String(n).padStart(2, '0');
    const slot = s => `${pad(Math.floor(s / 4))}:${pad((s % 4) * 15)}`; // 15-min slots from midnight
    const mine = new Set(j.MOA_ST.map(x => x.id));
    const acts = new Map();
    // Classes only: assessments, exams and deadlines are never included.
    const isAssessment = m => /\b(exam|assess\w*|asmt|ae\d+|coursework|deadline|submission|viva)\b/i.test(m.n || '');
    for (const m of j.MOAs.filter(m => mine.has(m.id) && !isAssessment(m))) {
      const mo = M.find(x => x.id === m.moid) || {};
      const rid = ((j.ActRooms || []).find(x => x.a === m.id) || {}).r;
      const room = R.find(x => x.id === rid);
      acts.set(m.id, {
        moduleCode: mo.c, moduleName: mo.n, activity: m.n,
        type: m.sc === 1 ? 'Lecture' : m.sc === 3 ? 'Seminar' : 'Other',
        slots: m.d, online: !!m.v, platform: m.user1 || null,
        joinUrl: /^https:\/\//.test(m.user4 || '') ? m.user4 : (m.murl || null),
        room: room ? room.n : null, building: room ? room.bn : null,
        staff: j.MOA_ST.filter(x => x.id === m.id).map(x => x.sn), updated: m.upd,
      });
    }
    const base = new Date(cfg.TERM_WEEK1_MONDAY + 'T12:00:00Z');
    const sessions = j.Es.filter(e => acts.has(e.a)).map(e => {
      const a = acts.get(e.a);
      const dt = new Date(base); dt.setUTCDate(dt.getUTCDate() + (e.w - 1) * 7 + (e.d - 1));
      return {
        id: e.id ?? `${e.a}-${e.w}`, activityId: e.a, termWeek: e.w,
        date: dt.toISOString().slice(0, 10), day: DAYS[e.d],
        start: slot(e.h), end: slot(e.h + a.slots),
        moduleCode: a.moduleCode, moduleName: a.moduleName, type: a.type, activity: a.activity,
        mode: a.online ? 'Online' : 'On campus', platform: a.online ? a.platform : null,
        joinUrl: a.online ? (a.joinUrl || 'https://qahe.engageli.com/qahe/current/rooms/') : null,
        room: a.room, building: a.building, staff: a.staff,
      };
    }).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
    // Teaching weeks: the week of the first class is week 1, and break weeks (no classes) are not counted.
    // TermTime's own number is kept as termWeek.
    const monday = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x; };
    const firstMonday = sessions.length ? monday(sessions[0].date) : null;
    const cwOf = s => Math.round((monday(s.date) - firstMonday) / 6048e5);
    const counted = [...new Set(sessions.map(cwOf))].sort((a, b) => a - b);
    sessions.forEach(s => { s.week = counted.indexOf(cwOf(s)) + 1; });
    dropLecturers(sessions);
    const lastChanged = [...acts.values()].map(a => a.updated).sort().pop();
    return {
      course: cfg.COURSE, group: cfg.GROUP, source: 'TermTime',
      timezone: 'Europe/London', generatedAt: new Date().toISOString(), lastChanged,
      modules: [...new Map([...acts.values()].map(a => [a.moduleCode, { code: a.moduleCode, name: a.moduleName }])).values()],
      sessions,
    };
  }
})();
