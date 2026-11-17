// Collects the MyGSB course catalog. It lists every elective, core and
// Management Foundations section the Course Research Tool shows, one row per
// section.
//
// Run it on mygsb.stanford.edu, signed in with SUNet, on the Course
// Research page (/group/course-research/course-listing). Paste the whole file
// into the devtools console, or send it through the agent's javascript tool.
// It returns right away. A panel in the top-left corner shows progress and,
// at the end, a save button the owner clicks.
//
// It saves mygsb-catalog.csv, which import_browser_exports.py merges into
// data/academics/mygsb-catalog-2024-27.csv (key: academic year + quarter +
// course code + section).
//
// It calls get/course-listing (electives) and multi/filter/get-courses-response
// (core: CoreAutmn and CoreAndDistribution) for each year and role. MyGSB
// hides the Autumn core from MBA2 accounts, so those rows only come back when
// the signed-in student is an MBA1.
//
// Progress is kept in IndexedDB (database gsbos_mygsb_catalog).
// Run the file again after a reload to continue. Set RESET to true to start over.
// The database is deleted once every save button has been clicked, or right
// away with the panel's Clear saved data button. Saved CSV cells that start
// with =, +, -, @, a tab or a carriage return get a leading apostrophe so a
// spreadsheet can't run them as formulas. The importer removes it.

(async () => {
  // ---------- Settings ----------
  const YEARS = ['2026-2027', '2025-2026', '2024-2025'];
  const CORE_ROLES = ['MBA1', 'MBA2'];
  const CORE_LISTINGS = [['CoreAutmn', ['Autumn']], ['CoreAndDistribution', ['Winter', 'Spring']]];
  const PAUSE_MS = 400;
  const RESET = false;

  // ---------- Helpers ----------
  const NAME = 'mygsb_catalog';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const db = await new Promise((res, rej) => {
    const q = indexedDB.open('gsbos_' + NAME, 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  const kvGet = (k) => new Promise((res, rej) => {
    const r = db.transaction('kv').objectStore('kv').get(k);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const kvPut = (k, v) => new Promise((res, rej) => {
    const t = db.transaction('kv', 'readwrite');
    t.objectStore('kv').put(v, k);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
  // CSV cells are quoted when needed. A cell that starts with =, +, -, @, a tab or
  // a carriage return gets a leading apostrophe, so a spreadsheet shows it as
  // text instead of running it as a formula. import_browser_exports.py takes
  // the apostrophe off again.
  const esc = (v) => {
    v = v == null ? '' : String(v);
    if (/^'*[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  const toCsv = (header, rows) => [header.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n') + '\n';
  const panel = (() => {
    const id = 'gsbos-panel-' + NAME;
    document.getElementById(id)?.remove();
    const box = document.createElement('div');
    box.id = id;
    box.style.cssText = 'position:fixed;top:12px;left:12px;z-index:2147483647;background:#fff;color:#2e2d29;' +
      'border:3px solid #8c1515;padding:12px;font:14px sans-serif;max-width:380px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    const title = document.createElement('b');
    title.textContent = 'GSB OS: course catalog';
    const status = document.createElement('div');
    status.style.margin = '6px 0';
    box.append(title, status);
    document.body.appendChild(box);
    let pending = 0;
    let allSaved = null;
    return {
      status: (text) => { status.textContent = text; window.__gsbos_status = text; console.log('[gsbos]', text); },
      // A save link. Once every one has been clicked, the function given to
      // whenAllSaved runs.
      download: (name, text, type) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type }));
        a.download = name;
        a.textContent = 'Save ' + name + ' (' + Math.max(1, Math.round(text.length / 1024)) + ' KB)';
        a.style.cssText = 'display:block;margin:8px 0;padding:8px;background:#8c1515;color:#fff;text-decoration:none;border-radius:4px';
        pending += 1;
        a.addEventListener('click', () => {
          if (a.dataset.saved) return;
          a.dataset.saved = '1';
          pending -= 1;
          if (pending === 0 && allSaved) setTimeout(allSaved, 0);
        });
        box.appendChild(a);
      },
      whenAllSaved: (fn) => { allSaved = fn; },
      button: (label, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.style.cssText = 'display:block;margin:8px 0;padding:8px;background:#fff;color:#8c1515;border:1px solid #8c1515;border-radius:4px;font:inherit;cursor:pointer';
        b.onclick = fn;
        box.appendChild(b);
      },
    };
  })();

  if (typeof Liferay === 'undefined' || !Liferay.ThemeDisplay?.isSignedIn?.()) {
    panel.status('Not signed in. Sign in to MyGSB, open Course Research, then run this again.');
    return;
  }
  class SessionExpired extends Error {}
  async function post(path, body) {
    const r = await fetch(path + (path.includes('?') ? '&' : '?') + 'p_auth=' + Liferay.authToken, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (r.status === 403) throw new SessionExpired();
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  }

  // One step per year for electives, then core for each role and listing.
  const steps = [];
  for (const y of YEARS) {
    steps.push({ y, kind: 'Electives' });
    for (const role of CORE_ROLES) for (const [stype, quarters] of CORE_LISTINGS) steps.push({ y, kind: stype, role, quarters });
  }
  const signature = JSON.stringify({ YEARS, CORE_ROLES, CORE_LISTINGS });
  let st = RESET ? null : await kvGet('state');
  if (!st || st.signature !== signature) st = { signature, next: 0, rows: [], seen: [], errors: [] };
  const seen = new Set(st.seen);

  // Row layout matches data/academics/mygsb-catalog-2024-27.csv.
  const addCourse = (c, category, group, year) => {
    for (const s of c.sections || []) {
      const k = [year, c.quarter, c.subject_code, c.catalog_number_code, s.class_section].join('|');
      if (seen.has(k)) continue; // the MBA1 and MBA2 listings overlap
      seen.add(k);
      st.rows.push([year, c.quarter, category, group || '', c.mfLevelName || '', c.subject_code + ' ' + c.catalog_number_code,
        c.title, c.units ?? s.units ?? '', c.type || '', s.class_section, (s.instructorNames || []).join('; '),
        Object.entries(s.meetingDaysTime || {}).map(([k2, v]) => k2 + ' ' + v).join('; '),
        (s.section_start_date || '').slice(0, 10), (s.section_end_date || '').slice(0, 10),
        s.compressed_course || '', s.rating || '']);
    }
  };

  try {
    for (; st.next < steps.length; st.next++) {
      const s = steps[st.next];
      panel.status(`Listing ${s.kind} ${s.role || ''} ${s.y} (${st.next + 1} of ${steps.length}), ${st.rows.length} sections so far`);
      try {
        if (s.kind === 'Electives') {
          const j = await post('/o/mygsb/gsb/clce/get/course-listing?pageNumber=1&pageSize=500',
            { academicYears: [s.y], section_type: 'Electives', facultyRole: null, Quarters: ['Autumn', 'Winter', 'Spring'] });
          for (const c of j?.electiveCourses || []) addCourse(c, 'Elective', '', s.y);
        } else {
          const j = await post(`/o/mygsb/gsb/clce/multi/filter/get-courses-response?section_type=${s.kind}&sort=&role=${s.role}&search=null`, {
            unitsMinimum: null, unitsMaximum: null, startTime: null, endTime: null,
            daycodes: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], academicYear: [s.y],
            permissionRequired: false, csicertificate: false, instructors: null, Quarters: s.quarters,
          });
          // { "Core Requirements": { groups: { <group name>: { courses: { <quarter>: [course] } } } }, ... }
          for (const [category, sv] of Object.entries(j || {})) {
            if (!sv || typeof sv !== 'object' || !sv.groups) continue;
            for (const [group, g] of Object.entries(sv.groups)) {
              for (const [quarter, list] of Object.entries(g.courses || {})) {
                for (const c of list || []) addCourse({ ...c, quarter: c.quarter || quarter }, category, group, s.y);
              }
            }
          }
        }
      } catch (e) {
        if (e instanceof SessionExpired) throw e;
        st.errors.push(`${s.kind} ${s.role || ''} ${s.y}: ${e.message}`);
      }
      st.seen = [...seen];
      await kvPut('state', st);
      await sleep(PAUSE_MS);
    }
  } catch (e) {
    st.seen = [...seen];
    await kvPut('state', st);
    panel.status(e instanceof SessionExpired
      ? 'MyGSB session expired. Reload the page and run this file again to continue.'
      : 'Stopped: ' + e.message + '. Run the file again to continue.');
    return;
  }

  const HEADER = ['academic_year', 'quarter', 'category', 'requirement_group', 'level', 'course_code', 'title', 'units',
    'program_type', 'section', 'instructors', 'days_time', 'start_date', 'end_date', 'compressed', 'section_eval_rating'];
  const rows = st.rows.slice().sort((a, b) => (a[0] + a[1] + a[5] + a[9]).localeCompare(b[0] + b[1] + b[5] + b[9]));
  window.__gsbos_errors = st.errors;
  panel.status(`Done: ${rows.length} sections, ${new Set(rows.map((r) => r[5])).size} courses, ` +
    `${st.errors.length} listings failed (window.__gsbos_errors). Click to save.`);
  panel.download('mygsb-catalog.csv', toCsv(HEADER, rows), 'text/csv');

  // Deletes this collector's IndexedDB database, which holds everything it
  // collected. It runs once every save button has been clicked, or from the
  // Clear saved data button (SA-23). Before that, the database lets a run
  // continue after a reload.
  let cleared = false;
  const clearSaved = () => {
    if (cleared) return;
    cleared = true;
    db.close();
    const q = indexedDB.deleteDatabase('gsbos_' + NAME);
    q.onsuccess = () => panel.status('Saved data deleted from this browser. Your saved files are unchanged.');
    q.onerror = () => panel.status(`Couldn't delete the saved data. Run indexedDB.deleteDatabase('gsbos_${NAME}') in the console.`);
    q.onblocked = () => panel.status('Close the other tabs running this collector to finish deleting the saved data.');
  };
  panel.whenAllSaved(clearSaved);
  panel.button('Clear saved data', clearSaved);
})();
'started: watch the panel in the top-left corner';
