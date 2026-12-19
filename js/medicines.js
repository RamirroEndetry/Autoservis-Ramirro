/* Medicine supply tracker. Records live in settings.medicines, so the private
   synchronization and JSON backups carry them. Arithmetic is in medicine-model.js. */
const MedicineBook = {
  fields:['id','name','unit','packSize','stock','date','timesPerDay','perDose','everyDays','notes'],
  levels:new Map(),
  el(id) { return document.getElementById('medicine-' + id); },
  all() { return VehicleStorage.getSettings().medicines || []; },
  get(id) {
    const found = this.all().find(m => m.id === id);
    if (!found) throw new Error('Lék už neexistuje.');
    return found;
  },
  warnDays() {
    const n = VehicleStorage.getSettings().medicineWarnDays;
    return Number.isInteger(n) && n >= 0 && n <= 90 ? n : 7;
  },
  write(list) { MedicineModel.validate(list); VehicleStorage.saveSettings({medicines:list}); },
  put(medicine) {
    const list = this.all(), saved = {...medicine, updatedAt:new Date().toISOString()};
    this.write(list.some(m => m.id === saved.id) ? list.map(m => m.id === saved.id ? saved : m) : [...list, saved]);
  },

  /* ---------- formulář ---------- */
  fromForm() {
    const value = Object.fromEntries(this.fields.map(k => [k, this.el(k).value.trim()]));
    const whole = (text, max, message) => {
      if (!/^\d{1,3}$/.test(text) || Number(text) < 1 || Number(text) > max) throw new Error(message);
      return Number(text);
    };
    if (!value.name) throw new Error('Vyplňte název léku.');
    const medicine = {...value,
      packSize:MedicineModel.quantity(value.packSize || '0'), stock:MedicineModel.quantity(value.stock), perDose:MedicineModel.quantity(value.perDose),
      timesPerDay:whole(value.timesPerDay, 24, 'Kolikrát denně: zadejte číslo 1 až 24.'),
      everyDays:whole(value.everyDays, 365, 'Jednou za kolik dní: zadejte číslo 1 až 365.')};
    if (!medicine.perDose) throw new Error('Počet kusů na dávku musí být větší než nula.');
    MedicineModel.day(medicine.date);
    return medicine;
  },
  fill(value) { for (const k of this.fields) this.el(k).value = typeof value[k] === 'number' ? MedicineModel.number(value[k]) : value[k] || ''; },
  reset() {
    this.fill({unit:'t', date:Utils.today(), timesPerDay:1, perDose:1, everyDays:1});
    this.stockTouched = false;
    this.hideResults(); this.showPacks(null);
    this.el('editor-title').textContent = 'Nový lék';
    this.el('cancel').textContent = 'Vymazat formulář';
    this.preview();
    CloudGarage.draft = !!this.previousDraft;
  },
  edit(id) {
    if (CloudGarage.draft && !confirm('Nahradit rozepsané změny formuláře?')) return;
    const m = this.get(id), s = MedicineModel.state(m, Utils.today());
    this.hideResults(); this.showPacks(null);
    this.fill({...m, packSize:m.packSize || '', stock:s.remaining, date:s.nextDate});
    this.stockTouched = true;
    this.el('editor-title').textContent = 'Upravit lék';
    this.el('cancel').textContent = 'Zrušit úpravu';
    this.preview();
    CloudGarage.draft = true;
    this.el('form').scrollIntoView({block:'nearest'});
    this.el('stock').focus();
  },
  save() {
    const value = this.fromForm();
    this.put(value.id ? {...this.get(value.id), ...value} : {...value, id:VehicleStorage.newId('medicine')});
    this.reset();
  },
  preview() {
    let text = 'Po vyplnění tu uvidíte, kdy lék dojde.';
    try { if (this.el('stock').value.trim()) text = this.forecast({...this.fromForm(), name:'x'}); } catch (_) { /* Incomplete form. */ }
    this.el('preview').textContent = text;
  },

  /* ---------- katalog SÚKL ---------- */
  loadCatalogue() {
    if (this.catalogue || this.loading) return;
    this.loading = true;
    const script = document.createElement('script');
    script.src = 'js/medicine-catalogue-data.js';
    script.onload = () => {
      this.loading = false;
      const data = window.MEDICINE_CATALOGUE;
      this.catalogue = data.rows.map(row => ({row, words:this.words(row[0] + ' ' + row[1])}));
      this.el('source').textContent = 'Údaje o balení: SÚKL, stav k ' + Utils.fmtDate(data.validFrom) + '.';
      if (document.activeElement === this.el('name')) this.search();
    };
    script.onerror = () => {
      this.loading = false; script.remove();
      this.el('source').textContent = 'Seznam léků se nenačetl. Lék můžete zadat ručně.';
    };
    document.head.appendChild(script);
  },
  words(text) { return Utils.norm(text).replace(/(\d)\s+(mg|mcg|g|ml)\b/g, '$1$2').split(/[\s/+()-]+/).filter(Boolean); },
  find(text) {
    const query = this.words(text);
    if (!this.catalogue || query.join('').length < 2) return [];
    const rank = item => (item.words[0].startsWith(query[0]) ? 0 : 2) + (item.row[3].length ? 0 : 1);
    return this.catalogue.filter(item => query.every(q => item.words.some(w => w.startsWith(q)))).sort((a, b) => rank(a) - rank(b)).map(item => item.row);
  },
  hideResults() { this.el('results').hidden = true; this.el('results').innerHTML = ''; this.el('name').setAttribute('aria-expanded', 'false'); },
  search() {
    const text = this.el('name').value, found = this.find(text), e = Utils.esc;
    this.shown = found.slice(0, 12);
    if (!this.catalogue || text.trim().length < 2) { this.hideResults(); return; }
    this.el('results').innerHTML = this.shown.map((r, i) => `<button type="button" data-medicine-pick="${i}"><strong>${e(r[0])} ${e(r[1])}</strong><span>${MedicineModel.units[r[2]][0]}</span></button>`).join('') +
      (found.length > 12 ? '<p>Další výsledky uvidíte po zpřesnění názvu nebo síly.</p>' : !found.length ? '<p>V seznamu SÚKL není. Vyplňte údaje ručně.</p>' : '');
    this.el('results').hidden = false;
    this.el('name').setAttribute('aria-expanded', 'true');
  },
  pick(row) {
    this.el('name').value = (row[0] + ' ' + row[1]).trim();
    this.el('unit').value = row[2];
    this.hideResults(); this.showPacks(row);
    const only = row[3].length === 1 ? row[3][0] : !row[3].length && row[4].length === 1 ? row[4][0] : null;
    this.el('packSize').value = '';
    if (!this.stockTouched) this.el('stock').value = '';
    if (only) { this.el('pack').value = only; this.choosePack(); this.el('stock').focus(); }
    else this.el(row[3].length || row[4].length ? 'pack' : 'packSize').focus();
    this.preview();
  },
  showPacks(row) {
    const option = n => `<option value="${n}">${MedicineModel.amount(n, row[2])}</option>`;
    const group = (label, list) => list.length ? `<optgroup label="${label}">${list.map(option).join('')}</optgroup>` : '';
    this.el('pack-field').hidden = !row || !(row[3].length || row[4].length);
    this.el('pack').innerHTML = row ? '<option value="">Vyberte balení…</option>' + group('V lékárnách za posledních 6 měsíců', row[3]) + group('Další registrovaná balení', row[4]) : '';
  },
  choosePack() {
    const size = this.el('pack').value;
    if (!size) return;
    this.el('packSize').value = size;
    if (!this.stockTouched) this.el('stock').value = size;
  },

  /* ---------- přehled ---------- */
  days(n) { return Utils.plural(n, 'den', 'dny', 'dní'); },
  forecast(m) {
    const s = MedicineModel.state(m, Utils.today());
    if (!s.lastDate) return 'Zásoba nestačí ani na jeden den.';
    if (!s.daysLeft) return 'Zásoba stačila do ' + Utils.fmtDate(s.lastDate) + '.';
    return (s.partial ? 'Poslední celá denní dávka: ' : 'Poslední dávka: ') + Utils.fmtDate(s.lastDate) + ' (vystačí na ' + this.days(s.daysLeft) + ')';
  },
  // Share of the last known supply, so a refill fills the gauge again.
  level(m, s) { return Math.round(100 * s.remaining / (Math.max(m.stock, m.packSize) || 1)); },
  card(m, s) {
    const e = Utils.esc, today = Utils.today(), soon = s.daysLeft <= this.warnDays();
    const pill = !s.daysLeft ? 'Došlo' : soon ? 'Dojde za ' + this.days(s.daysLeft) : 'V zásobě';
    const next = s.nextDate === today ? 'včetně dnešní dávky' : 'další dávka ' + Utils.fmtDate(s.nextDate);
    return `<article class="loan-card medicine-card"><div class="loan-card-heading"><h4>${e(m.name)}</h4><span class="pill ${!s.daysLeft ? 'loan-overdue' : soon ? 'medicine-soon' : 'pill-active'}">${pill}</span></div>
      <p>${e(MedicineModel.dosing(m))}</p><strong class="loan-balance">${e(MedicineModel.amount(s.remaining, m.unit))} <small>zbývá${s.daysLeft ? ', ' + next : ''}</small></strong>
      <div class="medicine-level ${!s.daysLeft ? 'is-out' : soon ? 'is-soon' : ''}" aria-hidden="true"><i data-medicine-level="${e(m.id)}" style="width:${this.level(m, s)}%"></i></div>
      <p class="medicine-forecast">${this.forecast(m)}</p>${m.notes ? `<p class="loan-note">${e(m.notes)}</p>` : ''}
      <form class="medicine-refill" data-medicine-refill="${e(m.id)}"><label>Nové balení, kusů<input class="form-control" name="count" inputmode="decimal" required value="${m.packSize ? MedicineModel.number(m.packSize) : ''}"></label><button class="btn btn-primary btn-sm">Přidat balení</button></form>
      <div class="loan-actions"><button type="button" class="btn btn-ghost btn-sm" data-medicine-edit="${e(m.id)}">Upravit stav a dávkování</button><button type="button" class="btn btn-ghost btn-sm" data-medicine-delete="${e(m.id)}">Smazat</button></div></article>`;
  },
  render() {
    if (!this.el('list')) return;
    const today = Utils.today(), warn = this.warnDays();
    const list = this.all().map(m => ({m, s:MedicineModel.state(m, today)})).sort((a, b) => a.s.daysLeft - b.s.daysLeft || a.m.name.localeCompare(b.m.name, 'cs'));
    const ending = list.filter(x => x.s.daysLeft <= warn).length, next = list.find(x => x.s.daysLeft), out = list.filter(x => !x.s.daysLeft).length;
    this.el('summary').innerHTML = `<div><span>Nejdřív dojde</span><strong>${next ? Utils.fmtDate(next.s.lastDate) : '—'}</strong><span>${next ? Utils.esc(next.m.name) : 'Žádný lék v zásobě'}</span></div><div><span>Dojde do ${warn} ${warn === 1 ? 'dne' : 'dnů'}</span><strong>${ending - out}</strong></div><div><span>Už došlo</span><strong>${out}</strong></div>`;
    this.el('list').innerHTML = list.map(x => this.card(x.m, x.s)).join('') || '<div class="loan-empty"><h4>Zatím tu není žádný lék</h4><p>První přidáte ve formuláři. Začněte psát název a balení se nabídne.</p></div>';
    for (const x of list) {
      const level = this.level(x.m, x.s);
      Motion.grow(this.el('list').querySelector(`[data-medicine-level="${CSS.escape(x.m.id)}"]`), this.levels.get(x.m.id) || 0, level);
      this.levels.set(x.m.id, level);
    }
    if (document.activeElement !== this.el('warn')) this.el('warn').value = warn;
    const badge = document.getElementById('medicines-count');
    badge.hidden = !ending; badge.textContent = ending;
    document.getElementById('medicines-btn').setAttribute('aria-label', ending ? 'Prášky, dochází nebo došlo: ' + ending : 'Prášky');
  },
  open() {
    this.previousDraft = CloudGarage.draft;
    this.levels.clear();
    this.reset(); this.render(); this.loadCatalogue();
    UI.closeHandlers['medicines-modal'] = () => { CloudGarage.draft = !!this.previousDraft; };
    UI.openModal('medicines-modal');
    document.getElementById('medicines-modal').scrollTop = 0;
  },
  attempt(fn, message) {
    try { fn(); this.render(); if (message) UI.toast(message, 'success'); }
    catch (error) { UI.toast(error.message, 'error'); }
  },
  init() {
    const field = (id, label, extra = '', hint = '') => `<div class="field"><label for="medicine-${id}">${label}</label><input class="form-control" id="medicine-${id}" ${extra}>${hint ? `<p class="muted-note">${hint}</p>` : ''}</div>`;
    const modal = document.createElement('div');
    modal.id = 'medicines-modal'; modal.className = 'modal-overlay'; modal.hidden = true;
    modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'medicines-title');
    modal.innerHTML = `<div class="modal loan-modal"><div class="modal-head"><div><h3 id="medicines-title"><i class="fa-solid fa-pills" aria-hidden="true"></i> Prášky</h3><p class="muted-note">Kolik jich zbývá a kdy dojdou.</p></div><button type="button" class="modal-close" data-close="medicines-modal" aria-label="Zavřít">&times;</button></div>
      <div id="medicine-summary" class="loan-summary"></div><div class="loan-layout"><section><button type="button" id="medicine-jump" class="btn btn-primary medicine-jump">Přidat lék</button><div id="medicine-list"></div><label class="medicine-warn">Upozornit předem (dní)<input id="medicine-warn" class="form-control" type="number" min="0" max="90" step="1"></label></section>
      <form id="medicine-form" autocomplete="off" novalidate><h4 id="medicine-editor-title">Nový lék</h4><input id="medicine-id" type="hidden">
      <div class="field medicine-name"><label for="medicine-name">Název léku *</label><input class="form-control" id="medicine-name" maxlength="200" placeholder="Třeba Paralen 500" role="combobox" aria-expanded="false" aria-controls="medicine-results" aria-autocomplete="list"><div id="medicine-results" class="medicine-results" hidden></div></div>
      <div class="field" id="medicine-pack-field" hidden><label for="medicine-pack">Balení podle SÚKL</label><select class="form-control" id="medicine-pack"></select></div>
      <div class="grid-2"><div class="field"><label for="medicine-unit">Druh</label><select class="form-control" id="medicine-unit">${Object.entries(MedicineModel.units).map(([k, w]) => `<option value="${k}">${w[0]}</option>`).join('')}</select></div>${field('packSize', 'Kusů v balení', 'inputmode="decimal"')}</div>
      <div class="grid-2">${field('stock', 'Kolik kusů mám *', 'inputmode="decimal"')}${field('date', 'Nejbližší dávka *', 'type="date"')}</div><p class="muted-note">Pokud už jste si dnešní dávku vzali, zadejte datum té další.</p>
      <div class="grid-2">${field('timesPerDay', 'Kolikrát denně *', 'inputmode="numeric"')}${field('perDose', 'Kusů na jednu dávku *', 'inputmode="decimal"')}</div>
      ${field('everyDays', 'Jednou za kolik dní *', 'inputmode="numeric"', '1 = každý den, 2 = obden, 7 = jednou týdně')}
      <div class="field"><label for="medicine-notes">Poznámka</label><textarea id="medicine-notes" class="form-control" rows="2" maxlength="2000"></textarea></div>
      <p id="medicine-preview" class="medicine-preview" aria-live="polite"></p><div class="loan-actions"><button class="btn btn-primary">Uložit lék</button><button type="button" id="medicine-cancel" class="btn btn-ghost">Vymazat formulář</button></div>
      <p class="muted-note"><span id="medicine-source">Načítám seznam léků…</span> <a href="https://opendata.sukl.gov.cz/podminky-uziti-otevrenych-dat" target="_blank" rel="noopener">Podmínky užití dat</a>. Datum je odhad podle zadaného dávkování, které určuje lékař nebo příbalový leták.</p></form></div></div>`;
    document.getElementById('private-app').appendChild(modal);
    document.getElementById('medicines-btn').addEventListener('click', () => this.open());
    modal.querySelector('[data-close]').addEventListener('click', () => UI.closeModal('medicines-modal'));
    modal.addEventListener('mousedown', event => {
      if (event.target === modal) UI.closeModal('medicines-modal');
      else if (!event.target.closest('.medicine-name')) this.hideResults();
    });
    this.el('cancel').addEventListener('click', () => this.reset());
    this.el('jump').addEventListener('click', () => { this.el('form').scrollIntoView({block:'start'}); this.el('name').focus({preventScroll:true}); });
    this.el('form').addEventListener('input', event => {
      CloudGarage.draft = true;
      if (event.target === this.el('name')) { this.showPacks(null); this.search(); }
      if (event.target === this.el('stock')) this.stockTouched = true;
      if (event.target === this.el('pack')) this.choosePack();
      this.preview();
    });
    this.el('name').addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' && !this.el('results').hidden) { event.preventDefault(); this.el('results').querySelector('button')?.focus(); }
    });
    this.el('results').addEventListener('keydown', event => {
      const step = {ArrowDown:'nextElementSibling', ArrowUp:'previousElementSibling'}[event.key];
      if (!step) return;
      event.preventDefault();
      const target = event.target[step];
      if (target?.matches('button')) target.focus(); else if (event.key === 'ArrowUp') this.el('name').focus();
    });
    this.el('warn').addEventListener('change', event => this.attempt(() => {
      const n = Number(event.target.value);
      if (event.target.value === '' || !Number.isInteger(n) || n < 0 || n > 90) { event.target.value = this.warnDays(); throw new Error('Zadejte počet dní od 0 do 90.'); }
      VehicleStorage.saveSettings({medicineWarnDays:n});
    }));
    modal.addEventListener('submit', event => {
      event.preventDefault();
      if (event.target === this.el('form')) { this.attempt(() => this.save(), 'Lék uložen. Stav synchronizace najdete v horní liště.'); return; }
      const id = event.target.dataset.medicineRefill;
      this.attempt(() => {
        if (this.el('id').value === id) throw new Error('Nejdřív uložte nebo zrušte úpravu tohoto léku.');
        const count = MedicineModel.quantity(event.target.elements.count.value);
        if (!count) throw new Error('Zadejte, kolik kusů přibylo.');
        this.put(MedicineModel.addStock(this.get(id), count, Utils.today()));
      }, 'Balení přičteno k zásobě.');
    });
    modal.addEventListener('click', event => {
      const button = event.target.closest('[data-medicine-pick],[data-medicine-edit],[data-medicine-delete]');
      if (!button) return;
      const {medicinePick, medicineEdit, medicineDelete} = button.dataset;
      if (medicinePick) { CloudGarage.draft = true; this.pick(this.shown[medicinePick]); return; }
      this.attempt(() => {
        if (medicineEdit) { this.edit(medicineEdit); return; }
        UI.confirm({title:'Smazat lék', text:'Smazat lék ' + this.get(medicineDelete).name + ' z přehledu?', confirmLabel:'Smazat lék'}).then(yes => yes && this.attempt(() => {
          this.write(this.all().filter(m => m.id !== medicineDelete));
          if (this.el('id').value === medicineDelete) this.reset();
        }));
      });
    });
  }
};
