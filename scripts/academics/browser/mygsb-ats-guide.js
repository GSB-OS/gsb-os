// Reads the MyGSB ATS guide, the list of non-GSB ("across the street") courses
// MBA and MSx students took in one academic year, with how many GSB students
// enrolled in each.
//
// Run it on mygsb.stanford.edu, signed in with SUNet, on any MyGSB
// page. Find the guide's document link first (the survival guide points to
// it, and MyGSB search finds "ATS Guide"), and put its path in DOC_PATH. Paste
// the whole file into the devtools console, or send it through the agent's
// javascript tool. A panel in the top-left corner shows what it parsed and a
// save button the owner clicks.
//
// It saves mygsb-ats-guide-<YEAR>.csv with the columns of
// data/academics/ats-courses-2024-25.csv. import_browser_exports.py writes
// it to data/academics/ats-courses-<YEAR>.csv (one file per guide year).
//
// The PDF is read in the page with pdf.js from cdnjs. Text on the same line
// is joined with tabs, and a line is a course when it starts with a quarter:
// quarters, subject, number, title..., units, students. Lines that don't fit
// are listed in window.__gsbos_skipped so someone can check them by eye.

(async () => {
  // ---------- Settings ----------
  const DOC_PATH = '/documents/d/mygsb/ats-guide-1252-1256-pdf'; // the 2024-25 guide
  const YEAR = '2024-25'; // the academic year the guide covers, used in the file name
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.min.mjs';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.worker.min.mjs';

  const NAME = 'mygsb_ats_guide';
  const esc = (s) => (/[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const panel = (() => {
    const id = 'gsbos-panel-' + NAME;
    document.getElementById(id)?.remove();
    const box = document.createElement('div');
    box.id = id;
    box.style.cssText = 'position:fixed;top:12px;left:12px;z-index:2147483647;background:#fff;color:#2e2d29;' +
      'border:3px solid #8c1515;padding:12px;font:14px sans-serif;max-width:380px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    const title = document.createElement('b');
    title.textContent = 'GSB OS: ATS guide';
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
        a.textContent = 'Save ' + name + ' (' + Math.max(1, Math.round(text.length / 1024)) + ' KB)';
        a.style.cssText = 'display:block;margin:8px 0;padding:8px;background:#8c1515;color:#fff;text-decoration:none;border-radius:4px';
        box.appendChild(a);
      },
    };
  })();

  const r = await fetch(DOC_PATH, { credentials: 'include' });
  const type = (r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || type !== 'application/pdf') {
    panel.status(`Could not open the guide (HTTP ${r.status}, ${type}). Check DOC_PATH and that you're signed in.`);
    return;
  }
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const doc = await pdfjs.getDocument({ data: await r.arrayBuffer() }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const tc = await p.getTextContent();
    const rows = {};
    for (const it of tc.items) {
      const y = Math.round(it.transform[5]);
      (rows[y] = rows[y] || []).push([it.transform[4], it.str]);
    }
    pages.push(Object.keys(rows).sort((a, b) => b - a)
      .map((y) => rows[y].sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('\t')).join('\n'));
  }

  const Q = /^(Autumn|Winter|Spring|Summer)/;
  const out = [];
  const skipped = [];
  for (const pg of pages) {
    for (const line of pg.split('\n')) {
      const f = line.split('\t').map((s) => s.trim()).filter(Boolean);
      if (!f.length || !Q.test(f[0])) { if (f.length > 2) skipped.push(f.join('|')); continue; }
      const n = f.length;
      const students = f[n - 1];
      if (!/^\d+$/.test(students)) { skipped.push(f.join('|')); continue; }
      out.push([f[0], f[1], f[2], f.slice(3, n - 2).join(' '), f[n - 2], students]);
    }
  }
  window.__gsbos_skipped = skipped;
  const csv = ['quarters,subject,number,title,units,gsb_students', ...out.map((row) => row.map(esc).join(','))].join('\n') + '\n';
  const total = out.reduce((s, row) => s + +row[5], 0);
  panel.status(`${out.length} courses, ${total} enrollments, ${skipped.length} other lines (the intro text, ` +
    'see window.__gsbos_skipped). Click to save.');
  panel.download(`mygsb-ats-guide-${YEAR}.csv`, csv, 'text/csv');
})();
'started: watch the panel in the top-left corner';
