// Collects MyGSB course evaluations. That's the scores per course +
// instructor + term, and the anonymous written comments.
//
// Run it on mygsb.stanford.edu, signed in with SUNet, on the Course
// Research page (/group/course-research/course-listing). Paste the whole file
// into the devtools console, or send it through the agent's javascript tool.
// It returns right away and keeps working in the background. A small panel in
// the top-left corner shows progress, and the save buttons appear there when
// it finishes. The owner clicks the buttons to save the files.
//
// It saves two files for scripts/academics/import_browser_exports.py:
//   mygsb-course-evaluations.csv         -> data/academics/course-evaluations-2024-26.csv
//   mygsb-evaluation-comments.csv        -> data/academics/evaluation-comments-2024-26.csv
//
// It makes the same calls the Course Research page makes.
//   1. List courses: get/course-listing (electives) for each year in
//      LISTING_YEARS, plus multi/filter/get-courses-response (core and
//      Management Foundations) for each role in CORE_ROLES.
//   2. For one section of each course, get-course-details/section-information
//      returns courseEvaluationResponse.teachTimeBySection: every instructor and
//      term MyGSB keeps evaluations for.
//   3. For each instructor + term, get-course-evaluation/instructor/
//      teaching-time-information returns the scores and comments.
// Comment IDs, like counts and "liked" flags are never read. Nothing about
// the signed-in student is stored. The session token is read from the page
// (Liferay.authToken) at request time and never saved.
//
// Progress is kept in IndexedDB (database gsbos_mygsb_evaluations).
// If the page reloads or the session expires, sign in again, open the Course
// Research page and run the file again. It continues where it stopped. Set
// RESET to true to throw the saved progress away and start over.
// The database is deleted once every save button has been clicked, or right
// away with the panel's Clear saved data button. Saved CSV cells that start
// with =, +, -, @, a tab or a carriage return get a leading apostrophe so a
// spreadsheet can't run them as formulas. The importer removes it.

(async () => {
  // ---------- Settings ----------
  // Academic years whose course listings are used to find courses. Newest
  // first: each course uses its most recent section to look up its history.
  const LISTING_YEARS = ['2026-2027', '2025-2026', '2024-2025'];
  // Only keep evaluations for these terms, e.g. ['Autumn 2026-2027'].
  // Leave empty to collect every term MyGSB still shows (about two years).
  const ONLY_TERMS = [];
  // Core and Management Foundations listings. MyGSB hides the Autumn core
  // from MBA2 accounts, so Autumn core only comes back for MBA1 accounts.
  const CORE_ROLES = ['MBA1', 'MBA2'];
  const CORE_LISTINGS = [['CoreAutmn', ['Autumn']], ['CoreAndDistribution', ['Winter', 'Spring']]];
  const PAUSE_MS = 150; // between requests, to stay gentle on MyGSB
  const RESET = false;

  // ---------- Helpers ----------
  const NAME = 'mygsb_evaluations';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const openDb = () => new Promise((res, rej) => {
    const q = indexedDB.open('gsbos_' + NAME, 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  const db = await openDb();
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

  // Status and save panel. Buttons are plain links with a download name, so
  // the browser saves the file only when someone clicks one.
  const panel = (() => {
    const id = 'gsbos-panel-' + NAME;
    document.getElementById(id)?.remove();
    const box = document.createElement('div');
    box.id = id;
    box.style.cssText = 'position:fixed;top:12px;left:12px;z-index:2147483647;background:#fff;color:#2e2d29;' +
      'border:3px solid #8c1515;padding:12px;font:14px sans-serif;max-width:380px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    const title = document.createElement('b');
    title.textContent = 'GSB OS: course evaluations';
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
  // MyGSB answers 403 {"message":null} once the page's session token is stale.
  class SessionExpired extends Error {}
  async function api(path, body) {
    const url = path + (path.includes('?') ? '&' : '?') + 'p_auth=' + Liferay.authToken;
    const init = body
      ? { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { Accept: 'application/json' } };
    const r = await fetch(url, init);
    if (r.status === 403) throw new SessionExpired();
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const text = await r.text();
    return text ? JSON.parse(text) : null; // some evaluations come back empty
  }
  const coreBody = (year, quarters) => ({
    unitsMinimum: null, unitsMaximum: null, startTime: null, endTime: null,
    daycodes: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], academicYear: [year],
    permissionRequired: false, csicertificate: false, instructors: null, Quarters: quarters,
  });

  // ---------- Saved progress ----------
  const signature = JSON.stringify({ LISTING_YEARS, ONLY_TERMS, CORE_ROLES, CORE_LISTINGS });
  let st = RESET ? null : await kvGet('state');
  if (!st || st.signature !== signature) {
    st = { signature, phase: 'listing', courses: [], pairs: [], next: 0, evals: [], comments: [], errors: [] };
  }
  const save = () => kvPut('state', st);

  try {
    // ---------- 1. Courses ----------
    if (st.phase === 'listing') {
      panel.status('Listing courses...');
      const courses = new Map();
      const add = (c, year) => {
        const code = c.subject_code + ' ' + c.catalog_number_code;
        if (!courses.has(code) && c.sections?.length) {
          courses.set(code, { code, year, class_id: c.class_id, section_id: c.sections[0].section_id, title: c.title });
        }
      };
      for (const y of LISTING_YEARS) {
        const j = await api('/o/mygsb/gsb/clce/get/course-listing?pageNumber=1&pageSize=600',
          { academicYears: [y], section_type: 'Electives', facultyRole: null, Quarters: ['Autumn', 'Winter', 'Spring'] });
        for (const c of j?.electiveCourses || []) add(c, y);
        await sleep(300);
      }
      for (const y of LISTING_YEARS) {
        for (const role of CORE_ROLES) {
          for (const [stype, quarters] of CORE_LISTINGS) {
            const j = await api(`/o/mygsb/gsb/clce/multi/filter/get-courses-response?section_type=${stype}&sort=&role=${role}&search=null`,
              coreBody(y, quarters));
            // The response looks like { "Core Requirements": { groups: { <group>: { courses: { <quarter>: [course] } } } }, ... }
            for (const sv of Object.values(j || {})) {
              if (!sv || typeof sv !== 'object' || !sv.groups) continue;
              for (const g of Object.values(sv.groups)) {
                for (const list of Object.values(g.courses || {})) for (const c of list || []) add(c, y);
              }
            }
            await sleep(300);
          }
        }
      }
      st.courses = [...courses.values()];
      st.phase = 'history';
      st.next = 0;
      await save();
    }

    // ---------- 2. Instructor + term pairs per course ----------
    if (st.phase === 'history') {
      for (; st.next < st.courses.length; st.next++) {
        const c = st.courses[st.next];
        panel.status(`Finding evaluation terms: ${st.next + 1} of ${st.courses.length} courses`);
        try {
          const j = await api(`/o/mygsb/gsb/clce/get-course-details/section-information?academic_year=${c.year}` +
            `&class_id=${c.class_id}&section_id=${c.section_id}&pageNumber=1&pageSize=1`);
          const byInstr = j?.courseEvaluationResponse?.teachTimeBySection || {};
          const seen = new Set();
          for (const [k, terms] of Object.entries(byInstr)) {
            const instr = k.split('#')[0];
            for (const term of terms) {
              if (ONLY_TERMS.length && !ONLY_TERMS.includes(term)) continue;
              if (seen.has(instr + '|' + term)) continue;
              seen.add(instr + '|' + term);
              st.pairs.push({ ...c, instr, term });
            }
          }
        } catch (e) {
          if (e instanceof SessionExpired) throw e;
          st.errors.push('history ' + c.code + ': ' + e.message);
        }
        if (st.next % 20 === 0) await save();
        await sleep(PAUSE_MS);
      }
      st.phase = 'evals';
      st.next = 0;
      await save();
    }

    // ---------- 3. Scores and comments ----------
    if (st.phase === 'evals') {
      for (; st.next < st.pairs.length; st.next++) {
        const p = st.pairs[st.next];
        panel.status(`Evaluations: ${st.next + 1} of ${st.pairs.length} (${st.evals.length} scores, ${st.comments.length} comments)`);
        try {
          let page = 1;
          for (;;) {
            const q = new URLSearchParams({
              academic_year: p.year, class_id: p.class_id, section_id: p.section_id, instructor_name: p.instr,
              time_frame: p.term, filter_type: '', star_filter: '', pageNumber: page, pageSize: 500,
            });
            const j = await api('/o/mygsb/gsb/clce/get-course-evaluation/instructor/teaching-time-information?' + q);
            if (!j) { st.errors.push(`empty ${p.code} ${p.instr} ${p.term}`); break; }
            let more = false;
            for (const ev of j.courseEvaluationList || []) {
              const instructor = ev.instructorName || p.instr;
              const term = ev.teachingTIme || p.term; // sic: the API spells it teachingTIme
              const details = ev.evaluationCommentDetails || [];
              const total = ev.courseEvaluationCommentPagination?.totalItems ?? details.length;
              if (page === 1) {
                const by = {};
                for (const r of ev.ratings || []) by[r.category] = r;
                const row = [p.code, p.title, instructor, term, total];
                for (const k of ['Content', 'Teaching', 'Learning']) {
                  row.push(by[k]?.rating == null ? '' : Math.round(by[k].rating * 100) / 100);
                }
                for (const k of ['Content', 'Teaching', 'Learning']) {
                  for (const n of ['1', '2', '3', '4', '5']) {
                    row.push(by[k]?.ratingFrames?.[n] == null ? '' : Math.round(by[k].ratingFrames[n] * 10) / 10);
                  }
                }
                st.evals.push(row);
              }
              for (const c of details) {
                // Only these fields. The comment ID and like counts are left out on purpose.
                st.comments.push([p.code, instructor, term, c.content_overall ?? '', c.teaching_overall ?? '',
                  c.learning_overall ?? '', c.background_in_subject ?? '', c.relation_to_career ?? '',
                  (c.course_unofficial_comments || '').trim(), (c.response_submit_date || '').slice(0, 7)]);
              }
              // The original run used one page of 500. No course has come close
              // (the most was 105), but ask for the next page just in case.
              if (details.length && total > page * 500) more = true;
            }
            if (!more) break;
            page++;
            await sleep(PAUSE_MS);
          }
        } catch (e) {
          if (e instanceof SessionExpired) throw e;
          st.errors.push(`eval ${p.code} ${p.instr} ${p.term}: ${e.message}`);
        }
        if (st.next % 25 === 0) await save();
        await sleep(PAUSE_MS);
      }
      st.phase = 'done';
      await save();
    }
  } catch (e) {
    await save();
    if (e instanceof SessionExpired) {
      panel.status('MyGSB session expired. Reload the page (sign in again if asked) and run this file again to continue.');
    } else {
      panel.status('Stopped: ' + e.message + '. Run the file again to continue.');
    }
    return;
  }

  // ---------- Build the two files ----------
  // Scores get one row per course + instructor + term, keeping the copy with the
  // most comments (the same evaluation shows up under every section).
  const em = new Map();
  for (const r of st.evals) {
    const k = r[0] + '|' + r[2] + '|' + r[3];
    const prev = em.get(k);
    if (!prev || +r[4] > +prev[4]) em.set(k, r);
  }
  const evRows = [...em.values()].sort((a, b) => (a[0] + a[3] + a[2]).localeCompare(b[0] + b[3] + b[2]));
  // A comment shared by co-taught sections appears once, with every
  // instructor listed. The key is every field except the instructor.
  const cm = new Map();
  for (const r of st.comments) {
    const k = [r[0], r[2], ...r.slice(3)].join('|');
    const prev = cm.get(k);
    if (prev) { if (!prev.instr.includes(r[1])) prev.instr.push(r[1]); } else cm.set(k, { r, instr: [r[1]] });
  }
  const cmRows = [...cm.values()]
    .map(({ r, instr }) => [r[0], r[2], instr.join('; '), r[3], r[4], r[5], r[6], r[7], r[9], r[8]])
    .sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));

  const EV_HEADER = ['course_code', 'title', 'instructor', 'term', 'comments', 'content_avg', 'teaching_avg', 'learning_avg',
    ...['content', 'teaching', 'learning'].flatMap((k) => [1, 2, 3, 4, 5].map((n) => `${k}_pct_${n}`))];
  const CM_HEADER = ['course_code', 'term', 'instructors', 'content_rating', 'teaching_rating', 'learning_rating',
    'background_in_subject', 'relation_to_career', 'submitted_month', 'comment'];
  panel.status(`Done: ${evRows.length} instructor-terms, ${cmRows.length} comments, ${st.errors.length} skipped ` +
    '(see window.__gsbos_errors). Click both buttons to save.');
  window.__gsbos_errors = st.errors;
  panel.download('mygsb-course-evaluations.csv', toCsv(EV_HEADER, evRows), 'text/csv');
  panel.download('mygsb-evaluation-comments.csv', toCsv(CM_HEADER, cmRows), 'text/csv');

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
