// Collects MyGSB syllabi. It finds the syllabus PDF posted for each section
// and extracts its text in the page with pdf.js, so no PDF is ever saved to
// disk.
//
// Run it on mygsb.stanford.edu, signed in with SUNet, on the Course
// Research page (/group/course-research/course-listing). Paste the whole file
// into the devtools console, or send it through the agent's javascript tool.
// It returns right away. A panel in the top-left corner shows progress and,
// at the end, a save button the owner clicks.
//
// It saves syllabi.json, a list of { url, sections: [{ code, year, quarter,
// section, instructors }], pages, text }. import_browser_exports.py merges it
// into data/academics/raw/syllabi-2025-27.json by URL. That folder is
// gitignored: syllabi are faculty course materials and the raw text stays on
// the owner's machine. Only the facts Claude extracts from it are committed.
//
// What it does, step by step.
//   1. List sections: get/course-listing (electives) and
//      multi/filter/get-courses-response (CoreAndDistribution) for each year.
//   2. get-course-details/section-information for each section. Its
//      section_syllabus field is the syllabus link (a MyGSB document URL).
//   3. Fetch each distinct link once and read the PDF text with pdf.js from
//      cdnjs. Text items on the same line (same rounded y) are joined with a
//      space, lines with a newline, pages with a blank line.
//
// Progress is kept in IndexedDB (database gsbos_mygsb_syllabi).
// Run the file again after a reload to continue. Set RESET to true to start over.

(async () => {
  // ---------- Settings ----------
  const YEARS = ['2026-2027', '2025-2026'];
  // The core listing comes back for MBA2 accounts. Use 'MBA1' if the signed-in student is an MBA1.
  const CORE_ROLE = 'MBA2';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.min.mjs';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.worker.min.mjs';
  const PAUSE_MS = 120;
  const RESET = false;

  // ---------- Helpers ----------
  const NAME = 'mygsb_syllabi';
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
  const panel = (() => {
    const id = 'gsbos-panel-' + NAME;
    document.getElementById(id)?.remove();
    const box = document.createElement('div');
    box.id = id;
    box.style.cssText = 'position:fixed;top:12px;left:12px;z-index:2147483647;background:#fff;color:#2e2d29;' +
      'border:3px solid #8c1515;padding:12px;font:14px sans-serif;max-width:380px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    const title = document.createElement('b');
    title.textContent = 'GSB OS: syllabi';
    const status = document.createElement('div');
    status.style.margin = '6px 0';
    box.append(title, status);
    document.body.appendChild(box);
    return {
      status: (text) => { status.textContent = text; window.__gsbos_status = text; console.log('[gsbos]', text); },
      download: (name, text, type) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type }));
        a.download = name;
        a.textContent = 'Save ' + name + ' (' + Math.round(text.length / 1024 / 1024 * 10) / 10 + ' MB)';
        a.style.cssText = 'display:block;margin:8px 0;padding:8px;background:#8c1515;color:#fff;text-decoration:none;border-radius:4px';
        box.appendChild(a);
      },
    };
  })();

  if (typeof Liferay === 'undefined' || !Liferay.ThemeDisplay?.isSignedIn?.()) {
    panel.status('Not signed in. Sign in to MyGSB, open Course Research, then run this again.');
    return;
  }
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
    return text ? JSON.parse(text) : null;
  }

  const signature = JSON.stringify({ YEARS, CORE_ROLE });
  let st = RESET ? null : await kvGet('state');
  if (!st || st.signature !== signature) {
    st = { signature, phase: 'listing', sections: [], next: 0, withSyllabus: [], texts: [], errors: [] };
  }
  const save = () => kvPut('state', st);

  try {
    // ---------- 1. Sections ----------
    if (st.phase === 'listing') {
      panel.status('Listing sections...');
      const push = (y, c, quarter, s) => st.sections.push({
        y, code: c.subject_code + ' ' + c.catalog_number_code, quarter, class_id: c.class_id,
        section_id: s.section_id, sec: s.class_section, instr: (s.instructorNames || []).join('; '),
      });
      for (const y of YEARS) {
        const j = await api('/o/mygsb/gsb/clce/get/course-listing?pageNumber=1&pageSize=500',
          { academicYears: [y], section_type: 'Electives', facultyRole: null, Quarters: ['Autumn', 'Winter', 'Spring'] });
        for (const c of j?.electiveCourses || []) for (const s of c.sections || []) push(y, c, c.quarter, s);
        await sleep(300);
        const k = await api(`/o/mygsb/gsb/clce/multi/filter/get-courses-response?section_type=CoreAndDistribution&sort=&role=${CORE_ROLE}&search=null`, {
          unitsMinimum: null, unitsMaximum: null, startTime: null, endTime: null,
          daycodes: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], academicYear: [y],
          permissionRequired: false, csicertificate: false, instructors: null, Quarters: ['Winter', 'Spring'],
        });
        for (const sv of Object.values(k || {})) {
          for (const g of Object.values(sv?.groups || {})) {
            for (const [q, list] of Object.entries(g.courses || {})) {
              for (const c of list || []) for (const s of c.sections || []) push(y, c, c.quarter || q, s);
            }
          }
        }
        await sleep(300);
      }
      st.phase = 'details';
      st.next = 0;
      await save();
    }

    // ---------- 2. Syllabus link per section ----------
    if (st.phase === 'details') {
      for (; st.next < st.sections.length; st.next++) {
        const s = st.sections[st.next];
        panel.status(`Section details: ${st.next + 1} of ${st.sections.length} (${st.withSyllabus.length} with a syllabus)`);
        try {
          const j = await api(`/o/mygsb/gsb/clce/get-course-details/section-information?academic_year=${s.y}` +
            `&class_id=${s.class_id}&section_id=${s.section_id}&pageNumber=1&pageSize=1`);
          if (j?.section_syllabus) st.withSyllabus.push({ ...s, syllabus: j.section_syllabus });
        } catch (e) {
          if (e instanceof SessionExpired) throw e;
          st.errors.push('details ' + s.code + ': ' + e.message);
        }
        if (st.next % 40 === 0) await save();
        await sleep(PAUSE_MS);
      }
      // One entry per distinct link, listing every section that uses it.
      const urls = new Map();
      for (const s of st.withSyllabus) {
        if (!urls.has(s.syllabus)) urls.set(s.syllabus, { url: s.syllabus, sections: [] });
        urls.get(s.syllabus).sections.push({ code: s.code, year: s.y, quarter: s.quarter, section: s.sec, instructors: s.instr });
      }
      st.urls = [...urls.values()];
      st.phase = 'text';
      st.next = 0;
      await save();
    }

    // ---------- 3. PDF text ----------
    if (st.phase === 'text') {
      const pdfjs = await import(PDFJS);
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      for (; st.next < st.urls.length; st.next++) {
        const u = st.urls[st.next];
        panel.status(`Reading syllabi: ${st.next + 1} of ${st.urls.length}`);
        try {
          const r = await fetch(u.url, { credentials: 'include' });
          const type = (r.headers.get('content-type') || '').split(';')[0];
          if (!r.ok) {
            st.errors.push(r.status + ' ' + u.url);
          } else if (type !== 'application/pdf') {
            st.errors.push('not a PDF (' + type + ') ' + u.url); // e.g. links to videos or web pages
          } else {
            const doc = await pdfjs.getDocument({ data: await r.arrayBuffer() }).promise;
            const pages = [];
            for (let i = 1; i <= doc.numPages; i++) {
              const page = await doc.getPage(i);
              const tc = await page.getTextContent();
              const rows = {};
              for (const it of tc.items) {
                if (!it.str.trim()) continue;
                const y = Math.round(it.transform[5]);
                (rows[y] = rows[y] || []).push([it.transform[4], it.str]);
              }
              pages.push(Object.keys(rows).sort((a, b) => b - a)
                .map((y) => rows[y].sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(' ')).join('\n'));
            }
            st.texts.push({ ...u, pages: doc.numPages, text: pages.join('\n\n') });
          }
        } catch (e) {
          st.errors.push(String(e).slice(0, 80) + ' ' + u.url);
        }
        if (st.next % 15 === 0) await save();
        await sleep(200);
      }
      st.phase = 'done';
      await save();
    }
  } catch (e) {
    await save();
    panel.status(e instanceof SessionExpired
      ? 'MyGSB session expired. Reload the page and run this file again to continue.'
      : 'Stopped: ' + e.message + '. Run the file again to continue.');
    return;
  }

  const json = JSON.stringify(st.texts);
  const short = st.texts.filter((t) => t.text.trim().length < 500).length;
  window.__gsbos_errors = st.errors;
  panel.status(`Done: ${st.texts.length} syllabi from ${st.sections.length} sections. ${short} have almost no text ` +
    `(scanned PDFs). ${st.errors.length} skipped (window.__gsbos_errors). Click to save.`);
  panel.download('syllabi.json', json, 'application/json');
})();
'started: watch the panel in the top-left corner';
