/* Pure medicine arithmetic. `stock` is the number of pieces before the doses of
   `date`, and `date` is a dosing day. Calendar days are counted in UTC so that
   daylight-saving changes never shift a date. */
const MedicineModel = {
  units: {
    t:['tableta','tablety','tablet','tablety'], c:['tobolka','tobolky','tobolek','tobolky'],
    s:['sáček','sáčky','sáčků','sáčku'], p:['pastilka','pastilky','pastilek','pastilky'],
    u:['čípek','čípky','čípků','čípku'], k:['kus','kusy','kusů','kusu']
  },
  day(iso) {
    const n = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(iso + 'T00:00:00Z') / 86400000 : NaN;
    if (!Number.isInteger(n) || this.iso(n) !== iso) throw new Error('Vyplňte platné datum.');
    return n;
  },
  iso(day) { return new Date(day * 86400000).toISOString().slice(0, 10); },
  // Pieces are kept in quarters of a tablet, which binary numbers hold exactly.
  isQuantity(n) { return typeof n === 'number' && n >= 0 && n < 100000 && Number.isInteger(n * 4); },
  quantity(text) {
    const value = String(text).trim().replace(',', '.');
    const n = /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
    if (!this.isQuantity(n)) throw new Error('Počet zadejte jako celé číslo nebo po čtvrtinách, třeba 0,5.');
    return n;
  },
  number(n) { return String(n).replace('.', ','); },
  amount(n, unit) {
    const words = this.units[unit] || this.units.k;
    return this.number(n) + ' ' + words[!Number.isInteger(n) ? 3 : n === 1 ? 0 : n >= 2 && n <= 4 ? 1 : 2];
  },
  dosing(m) {
    const dose = this.amount(m.perDose, m.unit);
    if (m.everyDays === 1) return m.timesPerDay + '× denně ' + dose;
    return (m.everyDays === 2 ? 'obden ' : 'jednou za ' + m.everyDays + (m.everyDays < 5 ? ' dny ' : ' dní ')) + (m.timesPerDay > 1 ? m.timesPerDay + '× ' : '') + dose;
  },
  state(m, today) {
    const start = this.day(m.date), now = this.day(today);
    const passed = now <= start ? 0 : Math.ceil((now - start) / m.everyDays); // Dosing days before today.
    const doses = Math.floor(m.stock / m.perDose), fullDays = Math.floor(doses / m.timesPerDay);
    const missing = Math.min(start + fullDays * m.everyDays, 2932896); // First dosing day not covered in full; capped at year 9999.
    return {
      remaining: m.stock - Math.min(passed * m.timesPerDay, doses) * m.perDose,
      daysLeft: Math.max(0, missing - now),
      lastDate: fullDays ? this.iso(missing - m.everyDays) : null,
      missingDate: this.iso(missing),
      nextDate: this.iso(start + passed * m.everyDays),
      partial: doses % m.timesPerDay > 0
    };
  },
  // Adds pieces to what is really left today and counts on from the next dosing day.
  addStock(m, count, today) {
    const s = this.state(m, today);
    return {...m, stock:s.remaining + count, date:s.nextDate};
  },
  validate(list) {
    if (!Array.isArray(list)) throw new Error('Neplatný seznam prášků.');
    const ids = new Set(), whole = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
    for (const m of list) {
      if (!m || typeof m.id !== 'string' || !m.id || ids.has(m.id) || typeof m.name !== 'string' || !m.name.trim() ||
          !this.isQuantity(m.stock) || !this.isQuantity(m.packSize) || !this.isQuantity(m.perDose) || !m.perDose ||
          !whole(m.timesPerDay, 24) || !whole(m.everyDays, 365)) throw new Error('Neplatný záznam léku.');
      this.day(m.date);
      ids.add(m.id);
    }
  }
};
if (typeof module !== 'undefined') module.exports = MedicineModel;
