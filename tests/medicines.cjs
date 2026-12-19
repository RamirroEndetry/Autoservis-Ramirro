const assert=require('node:assert/strict'),path=require('path');
const {pathToFileURL}=require('url');const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const page=await browser.newPage({viewport:{width:1280,height:1000},timezoneId:'Europe/Prague'}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.clock.install({time:new Date('2026-12-19T10:00:00+01:00')});
await require('./local-app.cjs')(page);await page.route(/^https?:/,r=>r.abort());
await page.goto(pathToFileURL(path.resolve('index.html')).href);
const $=id=>page.locator('#medicine-'+id);
assert.equal(await page.evaluate(()=>typeof MEDICINE_CATALOGUE),'undefined','catalogue loads only on demand');
await page.locator('#medicines-btn').click();
await page.waitForFunction(()=>MedicineBook.catalogue);
// Pick from the SÚKL list: the pack fills the stock.
await $('name').pressSequentially('paralen 500');
await page.screenshot({path:'tests/medicines-search.png'});
await page.locator('[data-medicine-pick]',{hasText:/^Paralen 500 mgtableta$/}).click();
assert.equal(await $('name').inputValue(),'Paralen 500 mg');
assert.deepEqual(await $('pack').locator('option').evaluateAll(o=>o.map(x=>x.value)),['','12','24','10','20']);
await $('pack').selectOption('24');
assert.deepEqual([await $('packSize').inputValue(),await $('stock').inputValue(),await $('unit').inputValue()],['24','24','t']);
assert.match(await $('preview').textContent(),/Poslední dávka: 11\. 1\. 2027 \(vystačí na 24 dní\)/);
await page.screenshot({path:'tests/medicines-form.png'});
await page.locator('#medicine-form .btn-primary').click();
assert.equal(await page.locator('.medicine-card').count(),1);
assert.equal(await page.evaluate(()=>CloudGarage.draft),false,'saved form releases synchronization');
// Manual entry, HTML in the name, halves, invalid input.
await $('name').fill('Vitamín <b>D</b>');await $('stock').fill('3');await $('perDose').fill('0,3');await page.locator('#medicine-form .btn-primary').click();
assert.equal(await page.locator('.medicine-card').count(),1,'thirds are refused');
assert.equal(await page.evaluate(()=>CloudGarage.draft),true);
await $('perDose').fill('0,5');await page.locator('#medicine-form .btn-primary').click();
assert.equal(await page.locator('.medicine-card').count(),2);assert.equal(await page.locator('.medicine-card h4 b').count(),0);
assert.match(await page.locator('.medicine-card').first().innerText(),/Dojde za 6 dní/i);
assert.equal(await page.locator('#medicines-count').textContent(),'1');
await page.evaluate(()=>{document.getElementById('medicines-modal').scrollTop=0;document.getElementById('toast-area').replaceChildren();});
await page.screenshot({path:'tests/medicines-desktop.png'});
// Ten days later the stock has gone down by itself, even without a vehicle in the garage.
await page.locator('#medicines-modal [data-close]').click();
await page.clock.setFixedTime(new Date('2026-12-29T10:00:00+01:00'));
await page.evaluate(()=>{App.vehicle=null;App.refreshReminderDay();});
const left=()=>page.evaluate(()=>Object.fromEntries(MedicineBook.all().map(m=>[m.name,MedicineModel.state(m,Utils.today()).remaining])));
assert.deepEqual(await left(),{'Paralen 500 mg':14,'Vitamín <b>D</b>':0});
await page.locator('#medicines-btn').click();
assert.match(await page.locator('.medicine-card').first().innerText(),/Došlo/i);
// A refill adds to what is left; an empty pack size has to be filled in.
const paralen=page.locator('.medicine-card',{hasText:'Paralen'});
await paralen.locator('[data-medicine-refill] button').click();
assert.equal((await left())['Paralen 500 mg'],38);
// Editing starts from the real stock; a refill of the edited medicine waits.
await paralen.locator('[data-medicine-edit]').click();
assert.equal(await $('stock').inputValue(),'38');assert.equal(await $('date').inputValue(),'2026-12-29');
await paralen.locator('[data-medicine-refill] button').click();assert.equal((await left())['Paralen 500 mg'],38);
await $('stock').fill('40');await $('timesPerDay').fill('2');await page.locator('#medicine-form .btn-primary').click();
assert.match(await paralen.innerText(),/2× denně 1 tableta/);assert.match(await paralen.innerText(),/Poslední dávka: 17\. 1\. 2027 \(vystačí na 20 dní\)/);
assert.equal(await page.locator('.medicine-card').count(),2);
// The warning period is stored and changes the count on the button.
await $('warn').fill('20');await $('warn').press('Tab');assert.equal(await page.locator('#medicines-count').textContent(),'2');
await $('warn').fill('99');await $('warn').press('Tab');assert.equal(await $('warn').inputValue(),'20');
// Backup, reload, deletion, mobile width.
const restored=await page.evaluate(()=>{const b=VehicleStorage.exportBackupData();VehicleStorage.saveSettings({medicines:[]});VehicleStorage.importBackupData(b,'replace');const n=MedicineBook.all().length;VehicleStorage.importBackupData(b,'merge');return [n,MedicineBook.all().length];});assert.deepEqual(restored,[2,2]);
await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>document.getElementById('toast-area').replaceChildren());
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#medicines-modal .modal').scrollWidth<=document.querySelector('#medicines-modal .modal').clientWidth),true);
await page.evaluate(()=>document.getElementById('medicines-modal').scrollTop=0);await page.screenshot({path:'tests/medicines-mobile.png'});
await page.locator('#medicine-jump').click();await page.screenshot({path:'tests/medicines-mobile-form.png'});
await page.locator('.medicine-card',{hasText:'Vitamín'}).locator('[data-medicine-delete]').click();assert.equal(await page.locator('.medicine-card').count(),2);await page.locator('#confirm-ok').click();assert.equal(await page.locator('.medicine-card').count(),1);
await page.reload();assert.equal(await page.evaluate(()=>MedicineBook.all().length),1);
assert.deepEqual(errors,[]);console.log('Medicines window: SÚKL search, packs, manual entry, countdown, refills, edits, warnings, backup, reload and mobile passed.');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
