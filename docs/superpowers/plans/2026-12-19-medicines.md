# Odpočet prášků – plán

**Spec:** ../specs/2026-12-19-medicines-design.md. Bez nových závislostí, Vanilla JS, testy v Node a Playwright + Edge.

- [x] **1. Katalog** – `scripts/build-medicine-catalogue.cjs <složka DLP>` → `js/medicine-catalogue-data.js` (`MEDICINE_CATALOGUE = {validFrom, rows:[[název, síla, jednotka, dodávaná balení, ostatní balení]]}`). `packCount(text)` vrací počet kusů, nebo `null`; nikdy nehádá.
- [x] **2. Výpočet** – `js/medicine-model.js`, čisté funkce `MedicineModel.state(m, today)`, `.addStock(m, n, today)`, `.quantity(text)`, `.validate(list)`. Test `tests/medicine-model.cjs`.
- [x] **3. Synchronizace a zálohy** – `settings.medicines` v `GarageSync.validate/merge` a `importBackupData`.
- [x] **4. Okno** – `js/medicines.js` (`MedicineBook`), tlačítko, styly, líné načtení katalogu, allowlist a CI. Test `tests/medicines.cjs`.

**Review focus:** přelom roku a změna času; dávka po půlkách a neúplný poslední den; dávkování jednou za X dní; balení přidané až po dojití zásoby; HTML v názvu léku.
