// The person panel: details, relationships with their evidence, and the editing forms.
// It reads and edits through the model only; it never touches GEDCOM lines directly.
import { EVENT_TAGS } from '../src/model/genealogy.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COMMON_EVENTS = ['BIRT', 'CHR', 'BAPM', 'DEAT', 'BURI', 'RESI', 'OCCU', 'EDUC', 'IMMI', 'EMIG', 'NATU', 'CENS', 'EVEN'];
const FAMILY_EVENTS = ['MARR', 'ENGA', 'DIV', 'ANUL'];
const PEDIGREE_OPTIONS = [['birth', 'Birth'], ['adopted', 'Adopted'], ['foster', 'Foster'], ['sealing', 'Sealing'], ['other', 'Other'], ['unknown', 'Unknown']];

// A small form dialog. Resolves with the field values, or null if cancelled.
export function ask(dialog, { title, intro = '', fields, ok = 'Save' }) {
  const form = dialog.querySelector('form');
  form.innerHTML = `<h2>${esc(title)}</h2>${intro ? `<p class="meta">${intro}</p>` : ''}` + fields.map(f => {
    const id = `f-${f.name}`;
    const label = `<label for="${id}">${esc(f.label)}</label>`;
    const hint = f.hint ? `<div class="hint">${esc(f.hint)}</div>` : '';
    if (f.type === 'select') return label + `<select id="${id}" name="${f.name}">${f.options.map(([v, t]) => `<option value="${esc(v)}"${v === f.value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` + hint;
    if (f.type === 'textarea') return label + `<textarea id="${id}" name="${f.name}">${esc(f.value)}</textarea>` + hint;
    return label + `<input id="${id}" name="${f.name}" value="${esc(f.value)}" autocomplete="off">` + hint;
  }).join('') + `<div class="row"><button value="cancel" formnovalidate>Cancel</button><button value="ok" class="primary">${esc(ok)}</button></div>`;
  return new Promise(resolve => {
    dialog.onclose = () => {
      if (dialog.returnValue !== 'ok') return resolve(null);
      resolve(Object.fromEntries(fields.map(f => [f.name, form.elements[f.name].value.trim()])));
    };
    dialog.showModal();
    form.querySelector('input, select, textarea')?.focus();
  });
}

export function tell(dialog, title, html) {
  dialog.querySelector('form').innerHTML = `<h2>${esc(title)}</h2>${html}<div class="row"><button value="ok" class="primary">OK</button></div>`;
  dialog.onclose = null;
  dialog.showModal();
}

export function renderPanel(panel, app, personId) {
  const m = app.model, p = m.person(personId);
  if (!p) { panel.hidden = true; return; }
  const link = id => `<a class="person" data-go="${esc(id)}">${esc(m.person(id)?.name || '(no name recorded)')}</a>`;
  const evidence = yes => `<span class="evidence ${yes ? 'yes' : ''}">${yes ? 'source cited' : 'no source yet'}</span>`;
  const cites = list => list.length ? `<br><small>${list.map(s => `Source: ${esc(s.title || s.sourceId || 'untitled')}${s.page ? `, ${esc(s.page)}` : ''}`).join('<br>')}</small>` : '';
  const parents = m.parentFamiliesOf(personId);
  const partners = m.partnerFamiliesOf(personId);

  panel.innerHTML = `
    <button class="close" data-act="close" aria-label="Close">✕</button>
    <h2>${esc(p.name || '(no name recorded)')}</h2>
    <div class="years">${esc(m.lifeYears(personId) || 'No dates recorded')}${p.sex ? ` · ${esc({ M: 'male', F: 'female', U: 'sex unknown', X: 'intersex / other' }[p.sex] ?? p.sex)}` : ''}</div>
    <div class="row">
      <button data-act="focus">Centre tree here</button>
      <button data-act="name">Edit name</button>
      <button data-act="sex">Sex</button>
    </div>

    <h3>Events</h3>
    <ul>${p.events.map((e, i) => `<li><strong>${esc(e.label)}</strong>${e.value && e.value !== 'Y' ? ` ${esc(e.value)}` : ''}<br>
      <small>${esc(e.date ?? 'no date')}${e.place ? ' · ' + esc(e.place) : ''}</small>${cites(e.sources)}
      <div class="row"><button data-act="edit-event" data-i="${i}">Edit</button></div></li>`).join('') || '<li class="meta">None recorded.</li>'}</ul>
    <div class="row"><button data-act="add-event">Add event</button></div>

    <h3>Parents</h3>
    <ul>${parents.map(f => `<li>${f.parents.map(x => link(x.personId)).join(' &amp; ') || '<span class="meta">parents not recorded</span>'}
      <br><small>${esc(f.pedigree && f.pedigree !== 'birth' ? f.pedigree : 'birth (or unstated)')}${f.fatherRel || f.motherRel ? ` · father: ${esc(f.fatherRel ?? '?')}, mother: ${esc(f.motherRel ?? '?')}` : ''}</small>
      ${evidence(m.childLinkSourced(f.familyId, personId))}
      <div class="row"><button data-act="cite" data-target="child" data-family="${esc(f.familyId)}">Cite a source</button></div></li>`).join('') || '<li class="meta">None recorded.</li>'}</ul>
    <div class="row"><button data-act="add-parent">Add parent</button></div>

    <h3>Partners &amp; children</h3>
    <ul>${partners.map(f => `<li>${f.partner ? link(f.partner) : '<span class="meta">partner not recorded</span>'} ${evidence(m.partnershipSourced(f.familyId))}
      ${f.family.events.map(e => `<br><small>${esc(e.label)}: ${esc(e.date ?? 'no date')}${e.place ? ' · ' + esc(e.place) : ''}</small>`).join('')}
      ${f.children.length ? `<br>Children: ${f.children.map(link).join(', ')}` : ''}
      <div class="row"><button data-act="add-child" data-family="${esc(f.familyId)}">Add child</button><button data-act="family-event" data-family="${esc(f.familyId)}">Add marriage etc.</button><button data-act="cite" data-target="partner" data-family="${esc(f.familyId)}">Cite a source</button></div></li>`).join('') || '<li class="meta">None recorded.</li>'}</ul>
    <div class="row"><button data-act="add-partner">Add partner</button><button data-act="add-child">Add child (other parent unknown)</button></div>

    <h3>Notes</h3>
    <ul>${p.notes.map(n => `<li style="white-space:pre-wrap">${esc(n.text)}</li>`).join('') || '<li class="meta">None.</li>'}</ul>
    <div class="row"><button data-act="note">Add note</button></div>

    ${p.media.length ? `<h3>Media</h3><ul>${p.media.map(x => `<li>${esc(x.title ?? x.file ?? 'linked file')}<br><small>${esc(x.file ?? '')} · linked in the file; images aren't stored in Fambam yet</small></li>`).join('')}</ul>` : ''}
    <h3>Record</h3><p class="meta">${esc(personId)}${p.names.length > 1 ? ` · also known as ${p.names.slice(1).map(n => esc(n.full.replace(/\//g, ''))).join(', ')}` : ''}</p>`;
  panel.hidden = false;

  panel.onclick = async e => {
    const go = e.target.closest('[data-go]');
    if (go) return app.select(go.dataset.go, { focus: true });
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, dlg = app.dialog;
    const edit = fn => { try { fn(); app.changed(); } catch (err) { tell(dlg, 'Not saved', `<p>${esc(err.message)}</p>`); } };
    if (act === 'close') { panel.hidden = true; app.selectedId = null; app.render(); }
    if (act === 'focus') app.select(personId, { focus: true });
    if (act === 'name') {
      const v = await ask(dlg, { title: 'Edit name', fields: [{ name: 'given', label: 'Given names', value: p.given }, { name: 'surname', label: 'Surname', value: p.surname }] });
      if (v) edit(() => m.setName(personId, v));
    }
    if (act === 'sex') {
      const opts = [['', 'Not recorded'], ['M', 'Male'], ['F', 'Female'], ['U', 'Unknown']];
      if (app.doc.isV7()) opts.push(['X', 'Intersex / other']);
      const v = await ask(dlg, { title: 'Sex', fields: [{ name: 'sex', label: 'Sex as recorded', type: 'select', options: opts, value: p.sex ?? '' }] });
      if (v) edit(() => m.setSex(personId, v.sex || null));
    }
    if (act === 'add-event' || act === 'edit-event') {
      const ev = act === 'edit-event' ? p.events[Number(b.dataset.i)] : null;
      const fields = [
        ...(ev ? [] : [{ name: 'tag', label: 'Event', type: 'select', options: COMMON_EVENTS.map(t => [t, EVENT_TAGS[t]]), value: 'BIRT' }]),
        { name: 'date', label: 'Date', value: ev?.date ?? '', hint: 'As the record has it, e.g. 12 MAR 1850, ABT 1850, BET 1900 AND 1905. Leave blank if unknown.' },
        { name: 'place', label: 'Place', value: ev?.place ?? '', hint: 'Smallest to largest, comma separated.' },
      ];
      const v = await ask(dlg, { title: ev ? `Edit ${ev.label.toLowerCase()}` : 'Add event', fields });
      if (v) edit(() => m.setEvent(personId, ev ? ev.tag : v.tag, { date: v.date, place: v.place, line: ev?.line ?? null }));
    }
    if (act === 'family-event') {
      const v = await ask(dlg, { title: 'Add a family event', fields: [{ name: 'tag', label: 'Event', type: 'select', options: FAMILY_EVENTS.map(t => [t, EVENT_TAGS[t]]), value: 'MARR' }, { name: 'date', label: 'Date', value: '' }, { name: 'place', label: 'Place', value: '' }] });
      if (v) edit(() => m.setEvent(b.dataset.family, v.tag, { date: v.date, place: v.place }));
    }
    if (act === 'add-parent') {
      const fams = parents.map(f => [f.familyId, `Existing parents: ${f.parents.map(x => m.person(x.personId)?.name).join(' & ') || 'none recorded'}`]);
      const v = await ask(dlg, { title: `Add a parent of ${p.given || p.name}`, intro: 'Creates a new person. GEDCOM records a couple as husband/father and wife/mother.',
        fields: [{ name: 'given', label: 'Given names', value: '' }, { name: 'surname', label: 'Surname', value: '' },
          { name: 'role', label: 'Recorded as', type: 'select', options: [['HUSB', 'Father'], ['WIFE', 'Mother']], value: 'HUSB' },
          { name: 'family', label: 'Parent family', type: 'select', options: [...fams, ['new', 'A new parent family (e.g. adoptive parents)']], value: fams[0]?.[0] ?? 'new' },
          { name: 'pedigree', label: 'Relationship (for a new parent family)', type: 'select', options: PEDIGREE_OPTIONS, value: 'birth' }] });
      if (v) edit(() => {
        const fam = v.family === 'new' ? m.addFamily() : v.family;
        if (fam !== 'new' && m.family(fam).partners.some(x => x.role === v.role)) throw new Error(`That family already records a ${v.role === 'HUSB' ? 'father' : 'mother'}. Choose "A new parent family" to add another set of parents.`);
        const np = m.addPerson({ given: v.given, surname: v.surname });   // sex stays unrecorded unless the user sets it
        m.addPartner(fam, np, v.role);
        if (v.family === 'new') m.addChild(fam, personId, v.pedigree);
      });
    }
    if (act === 'add-partner') {
      const v = await ask(dlg, { title: `Add a partner of ${p.given || p.name}`, intro: 'Creates a new person and a new family for the couple.',
        fields: [{ name: 'given', label: 'Given names', value: '' }, { name: 'surname', label: 'Surname', value: '' },
          { name: 'role', label: 'The new partner is recorded as', type: 'select', options: [['WIFE', 'Wife / mother'], ['HUSB', 'Husband / father']], value: p.sex === 'F' ? 'HUSB' : 'WIFE' }] });
      if (v) edit(() => {
        const np = m.addPerson({ given: v.given, surname: v.surname });
        m.addFamily([{ personId, role: v.role === 'HUSB' ? 'WIFE' : 'HUSB' }, { personId: np, role: v.role }]);
      });
    }
    if (act === 'add-child') {
      const v = await ask(dlg, { title: `Add a child of ${p.given || p.name}`, intro: 'Creates a new person.',
        fields: [{ name: 'given', label: 'Given names', value: '' }, { name: 'surname', label: 'Surname', value: p.surname },
          { name: 'pedigree', label: 'Relationship', type: 'select', options: PEDIGREE_OPTIONS, value: 'birth' }] });
      if (v) edit(() => {
        let fam = b.dataset.family;
        if (!fam) fam = m.addFamily([{ personId, role: p.sex === 'F' ? 'WIFE' : 'HUSB' }]);
        const c = m.addPerson({ given: v.given, surname: v.surname });
        m.addChild(fam, c, v.pedigree);
      });
    }
    if (act === 'note') {
      const v = await ask(dlg, { title: 'Add a note', fields: [{ name: 'text', label: 'Note', type: 'textarea', value: '' }] });
      if (v && v.text) edit(() => m.addNote(personId, v.text));
    }
    if (act === 'cite') {
      const sources = m.sources();
      const v = await ask(dlg, { title: b.dataset.target === 'child' ? 'Cite a source for these parents' : 'Cite a source for this partnership',
        intro: 'The citation is attached to the family record, which backs every link in it.',
        fields: [{ name: 'source', label: 'Source', type: 'select', options: [...sources.map(s => [s.id, s.title || s.id]), ['new', 'A new source…']], value: sources[0]?.id ?? 'new' },
          { name: 'title', label: 'New source title (if new)', value: '' }, { name: 'page', label: 'Where in the source (page, entry, URL)', value: '' }] });
      if (v) edit(() => {
        const sid = v.source === 'new' ? (v.title ? m.addSource({ title: v.title }) : (() => { throw new Error('Give the new source a title.'); })()) : v.source;
        m.cite(b.dataset.family, sid, { page: v.page || null });
        app.flash = b.dataset.family;   // the relationship lights up on the next draw
      });
    }
  };
}
