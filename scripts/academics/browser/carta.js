// Collects Carta data for across-the-street (ATS) courses. That's hours per
// week, the rating history by term and instructor, and the written reviews.
//
// Run it on carta-beta.stanford.edu, signed in with SUNet, on any
// Carta page. Paste the whole file into the devtools console, or send it
// through the agent's javascript tool. It returns right away. A panel in the
// top-left corner shows progress and, at the end, three save buttons the
// owner clicks.
//
// It saves three files for scripts/academics/import_browser_exports.py:
//   carta-ats-summary.csv          -> data/academics/ats-carta.csv
//   carta-ats-ratings-by-term.csv  -> data/academics/ats-carta-ratings-by-term.csv
//   carta-ats-reviews.csv          -> data/academics/ats-carta-reviews.csv
//
// The courses come from the CODES list below. Leave it empty and the panel shows a
// button to pick an ATS guide CSV (data/academics/ats-courses-*.csv), or
// print a ready-made list with `python3 scripts/academics/refresh.py carta-codes`.
//
// It calls /api/courses/codes/<CODE>/ and /api/reviews/?course_id=<id>, with
// the Authorization header Carta's own page sends ("Token " + the authToken
// cookie). The token is read from the cookie at run time and never saved or
// printed. Carta rate-limits hard (HTTP 429), so every request waits first
// and backs off (1.2 s, doubling up to 60 s, at most 7 tries). About 450
// courses take 20 minutes. Carta has no grade distributions, and nothing of
// the kind is read.
//
// Progress is kept in IndexedDB (database gsbos_carta). Run the
// file again after a reload to continue. Set RESET to true to start over.
// The database is deleted once every save button has been clicked, or right
// away with the panel's Clear saved data button. Saved CSV cells that start
// with =, +, -, @, a tab or a carriage return get a leading apostrophe so a
// spreadsheet can't run them as formulas. The importer removes it.

(async () => {
  // ---------- Settings ----------
  const CODES = []; // e.g. ['CS 106A', 'ENGR 245']. Empty: pick an ATS guide CSV.
  const FIRST_WAIT_MS = 1200;
  const MAX_WAIT_MS = 60000;
  const MAX_TRIES = 7;
  const RESET = false;

  // ---------- Helpers ----------
  const NAME = 'carta';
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
    title.textContent = 'GSB OS: Carta';
    const status = document.createElement('div');
    status.style.margin = '6px 0';
    box.append(title, status);
    document.body.appendChild(box);
    let pending = 0;
    let allSaved = null;
    return {
      box,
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

  const cookie = document.cookie.split('; ').find((c) => c.startsWith('authToken='));
  if (!cookie) {
    panel.status('Not signed in to Carta. Sign in with SUNet, then run this again.');
    return;
  }
  const headers = () => ({ Accept: 'application/json', Authorization: 'Token ' + decodeURIComponent(cookie.split('=')[1]) });

  // In Carta term ids, 1242 is Autumn 2023-2024 (last digit 2/4/6/8 = Autumn/Winter/Spring/Summer).
  const termLabel = (id) => {
    id = +id;
    if (!id) return '';
    const yy = Math.floor((id - 1000) / 10);
    const q = { 2: 'Autumn', 4: 'Winter', 6: 'Spring', 8: 'Summer' }[id % 10] || '?';
    return q + ' ' + (2000 + yy - 1) + '-' + (2000 + yy);
  };

  // GET with a wait before every request and exponential backoff on 429.
  async function get(url) {
    let wait = FIRST_WAIT_MS;
    for (let i = 0; i < MAX_TRIES; i++) {
      await sleep(wait);
      const r = await fetch(url, { headers: headers() });
      if (r.status === 429) { wait = Math.min(wait * 2, MAX_WAIT_MS); continue; }
      if (!r.ok) return { status: r.status };
      return { data: await r.json() };
    }
    return { status: 429 };
  }

  // ---------- Which courses ----------
  let st = RESET ? null : await kvGet('state');
  let codes = CODES.slice();
  if (!codes.length && st?.codes?.length) codes = st.codes;
  if (!codes.length) {
    // Ask for an ATS guide CSV (quarters,subject,number,...). Needs a click.
    panel.status('Pick the ATS guide CSV (data/academics/ats-courses-<year>.csv).');
    codes = await new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.csv,text/csv';
      input.style.display = 'block';
      input.onchange = async () => {
        const lines = (await input.files[0].text()).split(/\r?\n/).filter(Boolean);
        const head = lines.shift().split(',');
        const si = head.indexOf('subject');
        const ni = head.indexOf('number');
        // Subject and number never contain commas, so a plain split is enough here.
        resolve([...new Set(lines.map((l) => l.split(',')).map((f) => f[si] + ' ' + f[ni]))]);
        input.remove();
      };
      panel.box.appendChild(input);
    });
  }
  const signature = JSON.stringify(codes);
  if (!st || st.signature !== signature) {
    st = { signature, codes, next: 0, summary: [], ratings: [], reviews: [], missing: [], errors: [] };
  }
  const save = () => kvPut('state', st);

  // ---------- Collect ----------
  for (; st.next < codes.length; st.next++) {
    const code = codes[st.next];
    panel.status(`Carta: ${st.next + 1} of ${codes.length} (${st.ratings.length} ratings, ${st.reviews.length} reviews)`);
    const a = await get('/api/courses/codes/' + encodeURIComponent(code) + '/');
    if (!a.data) {
      if (a.status === 404) st.missing.push(code); else st.errors.push(code + ' ' + a.status);
    } else {
      const c = a.data.course || {};
      const R = c.ratings || [];
      for (const x of R) {
        const t = x.term || {};
        const label = t.stanford_term_id ? termLabel(t.stanford_term_id) : t.season + ' ' + t.start_year + '-' + t.end_year;
        st.ratings.push([code, label, x.instructor_name, x.average_rating, x.num_ratings]);
      }
      // One summary line with hours, response-weighted rating over all terms, and
      // the most recent rated term with its mean rating and instructors.
      let latest = 0;
      for (const x of R) latest = Math.max(latest, x.term?.stanford_term_id || 0);
      const L = R.filter((x) => (x.term?.stanford_term_id || 0) === latest);
      const n = R.reduce((s, x) => s + (x.num_ratings || 0), 0);
      const wavg = n ? R.reduce((s, x) => s + parseFloat(x.average_rating) * (x.num_ratings || 0), 0) / n : null;
      const hours = c.average_hours_spent ?? '';
      if (hours !== '' || wavg != null) {
        st.summary.push([code, hours, wavg == null ? '' : wavg.toFixed(2), n || '', L.length ? termLabel(latest) : '',
          L.length ? (L.reduce((s, x) => s + parseFloat(x.average_rating), 0) / L.length).toFixed(1) : '',
          [...new Set(L.map((x) => x.instructor_name))].join('; ')]);
      }
      if (c.id) {
        const b = await get('/api/reviews/?course_id=' + c.id);
        const arr = b.data ? (Array.isArray(b.data) ? b.data : b.data.results || []) : [];
        for (const v of arr) {
          const text = (v.value || '').trim().replace(/\s+/g, ' ');
          if (text) st.reviews.push([code, termLabel(v.term?.stanford_term_id), text]); // empty reviews are dropped
        }
        if (b.status) st.errors.push(code + ' reviews ' + b.status);
      }
    }
    if (st.next % 10 === 0) await save();
  }
  await save();

  // ---------- Files ----------
  const summary = st.summary.slice().sort((a, b) => a[0].localeCompare(b[0]));
  const ratings = st.ratings.slice().sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
  const reviews = st.reviews.slice().sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  window.__gsbos_missing = st.missing;
  window.__gsbos_errors = st.errors;
  panel.status(`Done: ${summary.length} courses with data, ${st.missing.length} not in Carta (window.__gsbos_missing), ` +
    `${st.errors.length} errors (window.__gsbos_errors). Click all three buttons to save.`);
  panel.download('carta-ats-summary.csv', toCsv(['course_code', 'avg_hours_per_week', 'avg_rating_all_terms',
    'num_ratings_all_terms', 'latest_rated_term', 'latest_term_rating', 'latest_term_instructors'], summary), 'text/csv');
  panel.download('carta-ats-ratings-by-term.csv', toCsv(['course_code', 'term', 'instructor', 'avg_rating', 'num_ratings'], ratings), 'text/csv');
  panel.download('carta-ats-reviews.csv', toCsv(['course_code', 'term', 'review'], reviews), 'text/csv');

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
