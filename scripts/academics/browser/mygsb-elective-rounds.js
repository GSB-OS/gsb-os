// Collects MyGSB's historical elective registration results. For each
// elective section that filled, it gives the lottery round it closed in.
//
// Run it on mygsb.stanford.edu, signed in with SUNet, on any MyGSB
// page (the Course Research page is a good one). Paste the whole file into the
// devtools console, or send it through the agent's javascript tool. A panel in
// the top-left corner shows the result and a save button the owner clicks.
//
// It saves mygsb-elective-rounds.csv, which import_browser_exports.py merges
// into data/academics/elective-rounds-closed-2025-26.csv (key: registration
// round + quarter + course code + section).
//
// It calls /o/admin-config/gsb/clce/get-all-allocation-results. It returns only
// the most recent year MyGSB has published ("Historical Elective Registration
// Results 2025-2026" in November 2026), so run it once a year after the new
// results are posted. The rows are course-level: the round a section filled.
// No student's own bids or allocations are read or stored.
//
// The response is kept in IndexedDB (database gsbos_mygsb_elective_rounds) so a
// reload doesn't fetch it again. Set RESET to true to fetch it again. The
// database is deleted once the save button has been clicked, or right away
// with the panel's Clear saved data button. Saved CSV cells that start with =,
// +, -, @, a tab or a carriage return get a leading apostrophe so a spreadsheet
// can't run them as formulas. The importer removes it.

(async () => {
  // ---------- Settings ----------
  // Warn if MyGSB returns a different year than expected (it only keeps the latest).
  const EXPECT_YEAR = '2025-2026';
  const RESET = false;

  // ---------- Helpers ----------
  const NAME = 'mygsb_elective_rounds';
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
  // The API sends the text "null" for missing values. Those become empty cells.
  // CSV cells are quoted when needed. A cell that starts with =, +, -, @, a tab or
  // a carriage return gets a leading apostrophe, so a spreadsheet shows it as
  // text instead of running it as a formula. import_browser_exports.py takes
  // the apostrophe off again.
  const esc = (v) => {
    v = v == null || v === 'null' ? '' : String(v);
    if (/^'*[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  const panel = (() => {
    const id = 'gsbos-panel-' + NAME;
    document.getElementById(id)?.remove();
    const box = document.createElement('div');
    box.id = id;
    box.style.cssText = 'position:fixed;top:12px;left:12px;z-index:2147483647;background:#fff;color:#2e2d29;' +
      'border:3px solid #8c1515;padding:12px;font:14px sans-serif;max-width:380px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    const title = document.createElement('b');
    title.textContent = 'GSB OS: elective rounds';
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
    panel.status('Not signed in. Sign in to MyGSB, then run this again.');
    return;
  }

  let data = RESET ? null : await kvGet('response');
  if (!data) {
    panel.status('Fetching results...');
    const r = await fetch('/o/admin-config/gsb/clce/get-all-allocation-results?p_auth=' + Liferay.authToken,
      { headers: { Accept: 'application/json' } });
    if (r.status === 403) { panel.status('MyGSB session expired. Reload the page and run this again.'); return; }
    if (!r.ok) { panel.status('MyGSB answered HTTP ' + r.status + '. Try again later.'); return; }
    data = await r.json();
    await kvPut('response', data);
  }

  // The response looks like { allAllocationMessage: "Historical Elective Registration Results 2025-2026",
  //          allocationResponse: { "<round name>": [ { quarter, subjectCode, catalogNumberCode,
  //            sectionNumber, title, primaryInstructor, roundsClosed, ... } ] } }
  const header = 'registration_round,quarter,course_code,section,title,primary_instructor,rounds_closed';
  const rows = [header];
  for (const [round, list] of Object.entries(data.allocationResponse || {})) {
    for (const r of list) {
      rows.push([round, r.quarter, r.subjectCode + ' ' + r.catalogNumberCode, r.sectionNumber, r.title,
        r.primaryInstructor, r.roundsClosed].map(esc).join(','));
    }
  }
  const message = data.allAllocationMessage || '';
  const warn = message.includes(EXPECT_YEAR) ? '' : ` Note: expected ${EXPECT_YEAR}, MyGSB says "${message}".`;
  panel.status(`${message}: ${rows.length - 1} sections.${warn} Click to save.`);
  panel.download('mygsb-elective-rounds.csv', rows.join('\n') + '\n', 'text/csv');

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
