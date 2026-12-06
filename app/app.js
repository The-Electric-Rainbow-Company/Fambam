// Fambam: wires the model, layout, view and panel together.
import { parseGedcom } from '../src/gedcom/parse.js';
import { serializeBytes } from '../src/gedcom/serialize.js';
import { Genealogy } from '../src/model/genealogy.js';
import { compatibilityReport } from '../src/model/report.js';
import { hourglass } from '../src/layout/hourglass.js';
import { TreeView } from './view.js';
import { renderPanel, tell } from './panel.js';
import { saveWork, loadWork } from './store.js';
import { BarkPainter, BARK_DEFAULTS } from './bark.js';
import { ask } from './panel.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const app = {
  doc: null, model: null, fileName: null, focusId: null, selectedId: null, flash: null,
  dialog: $('#dialog'),
  view: null,

  load(bytes, fileName) {
    this.doc = parseGedcom(bytes);
    this.model = new Genealogy(this.doc);
    this.fileName = fileName;
    const people = this.model.people();
    this.focusId = people[0]?.id ?? null;
    this.selectedId = null;
    $('#welcome').hidden = !!people.length;
    $('#export').disabled = $('#report-btn').disabled = false;
    $('#panel').hidden = true;
    this.render({ fit: true });
    return compatibilityReport(this.doc, this.model);
  },

  select(personId, { focus = false } = {}) {
    if (!this.model.person(personId)) return;
    this.selectedId = personId;
    if (focus) this.focusId = personId;
    this.render({ recentre: focus });
    renderPanel($('#panel'), this, personId);
  },

  // Called after every edit: redraw, refresh the panel, save the working copy.
  changed() {
    this.render();
    if (this.selectedId) renderPanel($('#panel'), this, this.selectedId);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 400);
  },

  async save() {
    const ok = await saveWork({ fileName: this.fileName, bytes: serializeBytes(this.doc) });
    status(ok ? `Saved in this browser · ${new Date().toLocaleTimeString()}` : 'Could not save in this browser. Export to keep your changes.');
  },

  render({ fit = false, recentre = false } = {}) {
    if (!this.model || !this.focusId) return;
    const layout = hourglass(this.model, this.focusId, { ancestors: Number($('#up')?.value ?? 4), descendants: Number($('#down')?.value ?? 3) });
    this.view.draw(layout, { selectedId: this.selectedId, label: id => ({ name: this.model.person(id)?.name ?? '', years: this.model.lifeYears(id) }) });
    this.bark.setLayout(layout);
    if (this.flash) {
      for (const p of document.querySelectorAll(`#tree [data-family="${CSS.escape(this.flash)}"]`)) p.classList.add('lit');
      this.bark.lightUp(this.flash);
      this.flash = null;
    }
    if (fit) this.view.fit(layout.bounds);
    else if (recentre) this.view.fit(layout.bounds);
  },
};

function status(text) { $('#status').textContent = text; }

function showReport(r) {
  const list = items => items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '';
  tell(app.dialog, 'What was imported', `
    <p>GEDCOM ${esc(r.version ?? '(version not stated)')} · ${r.people} people · ${r.families} families · ${r.sources} sources</p>
    <p class="meta">Everything in the file is kept and will be exported again, including anything Fambam doesn't show yet.</p>
    ${list(r.notes)}
    ${r.warnings.length ? `<h3>Reading problems</h3>${list(r.warnings.map(w => w.message))}` : ''}
    ${r.consistency.length ? `<h3>Links to check (${r.consistency.length})</h3><p class="meta">These are shown as the file has them; nothing was changed.</p>${list(r.consistency.slice(0, 20).map(i => i.message))}` : ''}`);
}

async function importFile(file) {
  if (!file) return;
  try {
    const r = app.load(new Uint8Array(await file.arrayBuffer()), file.name);
    await app.save();
    showReport(r);
  } catch (err) { tell(app.dialog, 'Could not import', `<p>${esc(err.message)}</p>`); }
}

function exportFile() {
  try {
    const bytes = serializeBytes(app.doc);
    const base = (app.fileName ?? 'family').replace(/\.(ged|gedcom)$/i, '');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = `${base}-fambam.ged`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    status(`Exported ${a.download}`);
  } catch (err) { tell(app.dialog, 'Could not export', `<p>${esc(err.message)}</p>`); }
}

// ---------- search ----------
function wireSearch() {
  const input = $('#search'), results = $('#results');
  let hits = [], active = 0;
  const show = () => {
    results.innerHTML = hits.map((p, i) => `<li data-id="${esc(p.id)}" class="${i === active ? 'active' : ''}">${esc(p.name || '(no name recorded)')} <small>${esc(app.model.lifeYears(p.id))}</small></li>`).join('');
    results.hidden = !hits.length;
  };
  input.addEventListener('input', () => {
    const q = fold(input.value.trim());
    hits = q && app.model ? app.model.people().filter(p => p.names.some(n => fold(`${n.given} ${n.surname}`).includes(q))).slice(0, 30) : [];
    active = 0; show();
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { active = Math.min(active + 1, hits.length - 1); show(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); show(); e.preventDefault(); }
    if (e.key === 'Enter' && hits[active]) pick(hits[active].id);
    if (e.key === 'Escape') { results.hidden = true; }
  });
  results.addEventListener('click', e => { const li = e.target.closest('li'); if (li) pick(li.dataset.id); });
  const pick = id => { results.hidden = true; input.value = ''; app.select(id, { focus: true }); };
}

// ---------- appearance (kept in this browser) ----------
function loadLook() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('fambam-look') ?? '{}'); } catch { /* storage unavailable */ }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return { ...BARK_DEFAULTS, ...(reduce ? { animate: false } : {}), ...saved };
}
function applyLook(look) {
  app.look = look;
  app.bark.setSettings(look);
  $('#tree').classList.toggle('bark', look.enabled);
  try { localStorage.setItem('fambam-look', JSON.stringify(look)); } catch { /* fine */ }
}
async function lookDialog() {
  const l = app.look, yn = v => (v ? 'yes' : 'no');
  const v = await ask(app.dialog, { title: 'Appearance', ok: 'Apply', fields: [
    { name: 'enabled', label: 'Engraved bark', type: 'select', options: [['yes', 'On'], ['no', 'Off (plain lines)']], value: yn(l.enabled) },
    { name: 'tilt', label: 'Page', type: 'select', options: [['no', 'Flat'], ['yes', 'Tilted (branches taper into the distance)']], value: yn(l.tilt) },
    { name: 'palette', label: 'Metal', type: 'select', options: [['gold', 'Gold'], ['copper', 'Copper'], ['foil', 'Rainbow foil']], value: l.palette },
    { name: 'lines', label: 'Lines in the trunk', type: 'select', options: [['3', '3'], ['5', '5'], ['8', '8']], value: String(l.lines) },
    { name: 'glitter', label: 'Glitter', type: 'select', options: [['yes', 'On'], ['no', 'Off']], value: yn(l.glitter) },
    { name: 'animate', label: 'Animation (twinkle, light-up)', type: 'select', options: [['yes', 'On'], ['no', 'Off']], value: yn(l.animate) },
  ] });
  if (v) applyLook({ enabled: v.enabled === 'yes', palette: v.palette, lines: Number(v.lines), glitter: v.glitter === 'yes', animate: v.animate === 'yes', tilt: v.tilt === 'yes' });
}

// ---------- start ----------
app.bark = new BarkPainter($('#bark'));
app.bark.resize();
new ResizeObserver(() => app.bark.resize()).observe($('.stage'));
app.view = new TreeView($('#tree'), { onSelect: id => app.select(id, { focus: id === app.selectedId }), onTransform: t => app.bark.setTransform(t) });
applyLook(loadLook());
$('#settings-btn').addEventListener('click', lookDialog);
$('.actions').insertAdjacentHTML('afterbegin', `
  <label class="meta" style="display:flex;align-items:center;gap:4px">Up <select id="up">${[1, 2, 3, 4, 5, 6, 8].map(n => `<option${n === 4 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
  <label class="meta" style="display:flex;align-items:center;gap:4px">Down <select id="down">${[1, 2, 3, 4, 5, 6].map(n => `<option${n === 3 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`);
for (const s of ['#up', '#down']) $(s).addEventListener('change', () => app.render());
for (const s of ['#import', '#import2']) $(s).addEventListener('change', e => importFile(e.target.files[0]));
$('#export').addEventListener('click', exportFile);
$('#report-btn').addEventListener('click', () => showReport(compatibilityReport(app.doc, app.model)));
$('#sample').addEventListener('click', async () => {
  const res = await fetch(new URL('../test/fixtures/classic-551.ged', import.meta.url));
  app.load(new Uint8Array(await res.arrayBuffer()), 'sample-family.ged');
  app.select('@I9@', { focus: true });
  status('Sample family loaded. It is invented, for testing.');
});
// Safari's toolbars sliding in and out resize the window; keep the user's pan and zoom, just repaint.
window.addEventListener('resize', () => app.bark.resize());
wireSearch();

const saved = await loadWork();
if (saved?.bytes) { app.load(saved.bytes, saved.fileName); status(`Restored your working copy from this browser (saved ${new Date(saved.savedAt).toLocaleString()}).`); }

window.fambam = app;   // handy in the console
