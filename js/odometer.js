/* Plain odometer readings (date + km) between services, so the oil interval counts from the real mileage.
   Stored on the vehicle as odometerReadings [{date, km}], one reading per day. */
const OdometerLog = {
  vehicleId:null,
  el(id) { return document.getElementById('odo-' + id); },

  /* ---------- pravidla ---------- */
  // Own X-Max, CBF and A3 log readings unless the switch in the vehicle form says otherwise.
  enabled(vehicle) {
    if (!vehicle) return false;
    if (typeof vehicle.trackKm === 'boolean') return vehicle.trackKm;
    const prefix = {yamaha:'xmax', honda:'cbf', audi:'a3_'}[vehicle.brand];
    return VehicleOwnership.get(vehicle) === 'personal' && !!prefix && String(vehicle.modelKey || '').startsWith(prefix);
  },
  readings(vehicle) { return Array.isArray(vehicle?.odometerReadings) ? vehicle.odometerReadings : []; },
  // Every dated state except the reading of the given day, which a new one replaces.
  entries(vehicle, services, exceptDate) {
    return [...services.filter(s => Utils.num(s.mileage) > 0).map(s => ({date:s.date, km:Utils.num(s.mileage)})),
      ...this.readings(vehicle).filter(r => r.date !== exceptDate)];
  },
  base(vehicle) { return Utils.num(vehicle.baseMileage ?? vehicle.mileage); },
  highest(vehicle, entries) { return entries.reduce((max, e) => Math.max(max, e.km), this.base(vehicle)); },
  check(vehicle, services, date, value) {
    const km = Number(value);
    if (value === '' || !Number.isSafeInteger(km) || km <= 0) return 'Zadejte stav tachometru v celých kilometrech.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Vyplňte datum odečtu.';
    if (date > Utils.today()) return 'Datum odečtu nemůže být v budoucnosti.';
    const entries = this.entries(vehicle, services, date), later = entries.filter(e => e.date > date);
    if (!later.length) {
      const now = this.highest(vehicle, entries);
      return km < now ? 'Tachometr už ukazuje ' + Utils.km(now) + '. Zadejte stejný nebo vyšší stav.' : null;
    }
    const before = entries.filter(e => e.date < date).sort((a, b) => b.km - a.km)[0], after = later.sort((a, b) => a.km - b.km)[0];
    if (before && km < before.km) return 'Dne ' + Utils.fmtDate(before.date) + ' už bylo zapsáno ' + Utils.km(before.km) + '. Zadejte stejný nebo vyšší stav.';
    if (km > after.km) return 'Dne ' + Utils.fmtDate(after.date) + ' je zapsáno jen ' + Utils.km(after.km) + '. Zkontrolujte datum a stav.';
    return null;
  },

  /* ---------- štít ---------- */
  renderHero(vehicle, services) {
    const box = document.getElementById('odo-entry');
    box.hidden = !this.enabled(vehicle);
    const last = this.entries(vehicle, services).sort((a, b) => b.date.localeCompare(a.date))[0];
    this.el('last').textContent = last ? 'Naposledy zapsáno ' + Utils.fmtDate(last.date) : '';
    if (!document.getElementById('odometer-modal').hidden) this.render();
  },

  /* ---------- okno ---------- */
  oil() { return App.buildReminders().find(r => r.itemId === 'oil_engine'); },
  oilText(km) { return km >= 0 ? 'do výměny oleje zbývá ' + Utils.km(km) : 'výměna oleje je překročená o ' + Utils.km(-km); },
  open() {
    this.vehicleId = App.vehicle.id;
    this.el('form').reset();
    this.el('date').value = this.el('date').max = Utils.today();
    this.render();
    this.previousDraft = CloudGarage.draft;
    UI.closeHandlers['odometer-modal'] = () => { CloudGarage.draft = !!this.previousDraft; };
    UI.openModal('odometer-modal');
  },
  render() {
    const vehicle = VehicleStorage.getVehicle(this.vehicleId);
    if (!vehicle || App.vehicle?.id !== this.vehicleId) { UI.closeModal('odometer-modal'); return; }
    const oil = this.oil(), box = this.el('oil');
    this.el('vehicle').textContent = App.vehicleName(vehicle) + ', teď ' + Utils.km(vehicle.mileage);
    box.hidden = !oil;
    if (oil) {
      box.className = 'odo-oil odo-oil-' + oil.status;
      box.innerHTML = '<i class="fa-solid fa-oil-can" aria-hidden="true"></i><span><strong>Výměna oleje</strong><small>' +
        Utils.esc(oil.last ? oil.detail : 'Zatím není zapsaná, takže není od čeho počítat. Zapište ji jako nový záznam.') + '</small></span>';
    }
    const list = [...this.readings(vehicle)].sort((a, b) => b.date.localeCompare(a.date));
    this.el('history').hidden = !list.length;
    this.el('list').innerHTML = list.map(r => '<li><span>' + Utils.fmtDate(r.date) + '</span><strong>' + Utils.km(r.km) + '</strong>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-odo-delete="' + Utils.esc(r.date) + '" aria-label="Smazat stav z ' + Utils.fmtDate(r.date) + '"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></li>').join('');
    this.preview();
  },
  // Says what the typed state means before it is saved.
  preview() {
    const vehicle = VehicleStorage.getVehicle(this.vehicleId), hint = this.el('hint'), value = this.el('km').value, date = this.el('date').value;
    hint.className = 'field-hint';
    hint.textContent = '';
    if (!vehicle || !value) return;
    const services = VehicleStorage.getServicesForVehicle(vehicle.id);
    if (this.check(vehicle, services, date, value)) return; // Half-typed numbers are not errors yet.
    const next = Math.max(this.highest(vehicle, this.entries(vehicle, services, date)), Number(value)), added = next - Utils.num(vehicle.mileage), oil = this.oil();
    const parts = [added ? (added > 0 ? 'o ' + Utils.km(added) + ' víc než teď' : 'o ' + Utils.km(-added) + ' míň než teď') : 'tachometr zůstane na ' + Utils.km(next)];
    if (oil?.kmLeft !== undefined) parts.push(this.oilText(oil.kmLeft - added));
    hint.textContent = 'Po uložení: ' + parts.join(', ') + '.';
  },
  write(vehicle, readings) {
    const before = Utils.num(vehicle.mileage), field = document.getElementById('srv-mileage');
    VehicleStorage.saveVehicle({id:vehicle.id, baseMileage:this.base(vehicle), odometerReadings:readings});
    VehicleStorage.syncVehicleMileage(vehicle.id);
    // An untouched prefilled value in the service form follows the odometer.
    if (!App.editingId && Utils.num(field.value) === before) field.value = VehicleStorage.getVehicle(vehicle.id).mileage || '';
  },
  save() {
    const vehicle = VehicleStorage.getVehicle(this.vehicleId), date = this.el('date').value, value = this.el('km').value;
    if (!vehicle) return;
    const error = this.check(vehicle, VehicleStorage.getServicesForVehicle(vehicle.id), date, value);
    if (error) {
      this.el('hint').className = 'field-hint warn';
      this.el('hint').textContent = error;
      this.el(date && date <= Utils.today() ? 'km' : 'date').focus();
      return;
    }
    this.write(vehicle, [...this.readings(vehicle).filter(r => r.date !== date), {date, km:Number(value)}]);
    UI.closeModal('odometer-modal');
    App.render();
    const oil = this.oil();
    UI.toast('Stav ' + Utils.km(value) + ' je uložený' + (oil?.kmLeft !== undefined ? ', ' + this.oilText(oil.kmLeft) : '') + '.', 'success');
  },
  async remove(date) {
    if (!await UI.confirm({title:'Smazat stav', text:'Smazat stav tachometru z ' + Utils.fmtDate(date) + '?', confirmLabel:'Smazat stav'})) return;
    this.attempt(() => {
      const vehicle = VehicleStorage.getVehicle(this.vehicleId);
      if (!vehicle) return;
      this.write(vehicle, this.readings(vehicle).filter(r => r.date !== date));
      App.render();
    });
  },
  attempt(fn) { try { fn(); } catch (error) { UI.toast(error.message, 'error'); } },
  init() {
    document.getElementById('odo-btn').addEventListener('click', () => this.open());
    this.el('form').addEventListener('input', () => { CloudGarage.draft = true; this.preview(); });
    this.el('form').addEventListener('submit', event => { event.preventDefault(); this.attempt(() => this.save()); });
    this.el('list').addEventListener('click', event => {
      const button = event.target.closest('[data-odo-delete]');
      if (button) this.remove(button.dataset.odoDelete);
    });
  }
};
