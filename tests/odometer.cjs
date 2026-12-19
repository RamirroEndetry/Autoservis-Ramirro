const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
await require('./local-app.cjs')(page);await page.route(/^https?:/,r=>r.abort());await page.goto(pathToFileURL(path.resolve('index.html')).href);
const day=n=>page.evaluate(n=>{const d=new Date();d.setDate(d.getDate()+n);return Utils.toISODate(d);},n);
const [today,tomorrow,d10,d20,d30]=await Promise.all([0,1,-10,-20,-30].map(day));
await page.evaluate(date=>{
  const add=v=>VehicleStorage.saveVehicle({year:2012,mileage:30000,baseMileage:30000,...v});
  add({id:'xmax',brand:'yamaha',modelKey:'xmax_250_2007',modelName:'X-Max 250'});add({id:'cbf',brand:'honda',modelKey:'cbf_500_2007',modelName:'CBF 500'});
  add({id:'a3',brand:'audi',modelKey:'a3_8p',modelName:'A3 8P'});add({id:'golf',brand:'vw',modelKey:'golf_6',modelName:'Golf VI'});
  add({id:'foreign',brand:'audi',modelKey:'a3_8p',modelName:'A3 8P',ownership:'client'});
  VehicleStorage.saveServiceRecord({id:'oil',vehicleId:'xmax',date,mileage:30000,totalPrice:0,items:[{id:'oil_engine',categoryId:'oil',label:'Olej',price:0}]});
  App.render();
},d30);
const use=id=>page.evaluate(id=>{VehicleStorage.setActiveVehicleId(id);App.resetForm();App.render();},id);
const km=()=>page.evaluate(()=>App.vehicle.mileage);
const oil=()=>page.evaluate(()=>OdometerLog.oil().kmLeft);
const gone=()=>page.locator('#odometer-modal').waitFor({state:'hidden'});
const entry=async(value,date)=>{if(await page.evaluate(()=>document.getElementById('odometer-modal').hidden)){await gone();await page.locator('#odo-btn').click();}await page.locator('#odo-km').fill(String(value));if(date)await page.locator('#odo-date').fill(date);};
const save=()=>page.locator('#odo-form button[type=submit]').click();
// Only the three own models offer it.
for(const [id,shown] of [['xmax',true],['cbf',true],['a3',true],['golf',false],['foreign',false]]){await use(id);assert.equal(await page.locator('#odo-btn').isVisible(),shown,id);}
await use('xmax');assert.equal(await oil(),3000);
// Preview, then a plain reading moves the odometer and the oil countdown.
await entry(31200);assert.match((await page.locator('#odo-hint').innerText()).replace(/\s/g,' '),/o 1 200 km víc než teď, do výměny oleje zbývá 1 800 km/);
await page.waitForFunction(()=>getComputedStyle(document.getElementById('odometer-modal')).opacity==='1');await page.screenshot({path:'tests/odometer-desktop.png'});
await save();await gone();assert.equal(await km(),31200);assert.equal(await oil(),1800);
assert.equal(await page.locator('#srv-mileage').inputValue(),'31200','the service form follows');
assert.equal(await page.evaluate(()=>App.records.length),1,'no service record is created');
assert.equal(await page.evaluate(()=>CloudGarage.draft),false);
// A typo corrected the same day replaces the reading.
await entry(312000);await save();await gone();assert.equal(await km(),312000);assert.ok(await oil()<0);
await entry(31300);await save();await gone();assert.equal(await km(),31300);
assert.deepEqual(await page.evaluate(()=>App.vehicle.odometerReadings),[{date:today,km:31300}]);
// Refused: empty, below the past, future day, out of order.
const refused=async(value,date,message)=>{await entry(value,date);await save();assert.match((await page.locator('#odo-hint').innerText()).replace(/\s/g,' '),message);assert.equal(await page.locator('#odometer-modal').evaluate(e=>e.hidden),false);};
await refused('',today,/celých kilometrech/);await refused(29000,today,/už ukazuje 30 000 km/);await refused(31400,tomorrow,/v budoucnosti/);await refused(31400,d10,/zapsáno jen 31 300 km/);
await entry(30500,d20);await save();await gone();await entry(30700,d10);await save();await gone();assert.equal(await km(),31300);
await refused(30400,d10,/30 500 km/);
// Deleting the newest one returns to the previous state.
await page.locator(`[data-odo-delete="${today}"]`).click();await page.locator('#confirm-ok').click();await page.waitForFunction(()=>App.vehicle.mileage===30700);
assert.equal(await page.locator('#odo-list li').count(),2);await page.keyboard.press('Escape');await gone();
// Editing the vehicle keeps the starting mileage, the log and the switch.
await page.locator('#edit-vehicle-btn').click();assert.equal(await page.locator('#veh-track-km').isChecked(),true);await page.locator('#veh-nickname').fill('Skútr');await page.locator('#vehicle-form button[type=submit]').click();
assert.deepEqual(await page.evaluate(()=>[App.vehicle.baseMileage,App.vehicle.mileage,App.vehicle.odometerReadings.length,App.vehicle.trackKm]),[30000,30700,2,true]);
await use('golf');await page.locator('#edit-vehicle-btn').click();await page.locator('#veh-track-km').check();await page.locator('#vehicle-form button[type=submit]').click();assert.equal(await page.locator('#odo-btn').isVisible(),true);
await page.locator('#odo-btn').click();assert.match(await page.locator('#odo-oil').innerText(),/není zapsaná/);await page.waitForFunction(()=>document.activeElement.id==='odo-km');await page.keyboard.press('Escape');await gone();
// Backup, restore and reload keep the readings.
assert.equal(await page.evaluate(()=>{const b=VehicleStorage.exportBackupData();VehicleStorage.clearAll();return VehicleStorage.importBackupData(b,'replace').ok;}),true);
await page.reload();await use('xmax');assert.equal(await km(),30700);assert.equal(await page.evaluate(()=>App.vehicle.odometerReadings.length),2);
// A vehicle without a stored starting mileage does not drop when a reading is removed.
await page.evaluate(()=>{const all=VehicleStorage.getVehicles();delete all.find(v=>v.id==='cbf').baseMileage;VehicleStorage.write(STORAGE_KEYS.VEHICLES,all);});
await use('cbf');await entry(30900);await save();await gone();await page.locator('#odo-btn').click();await page.locator('[data-odo-delete]').click();await page.locator('#confirm-ok').click();await page.waitForFunction(()=>App.vehicle.mileage===30000);
await page.keyboard.press('Escape');await gone();
await use('xmax');await page.setViewportSize({width:360,height:780});await page.locator('#odo-btn').scrollIntoViewIfNeeded();await page.waitForTimeout(900);await page.screenshot({path:'tests/odometer-hero-mobile.png'});await page.locator('#odo-btn').click();await page.waitForTimeout(700);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:'tests/odometer-mobile.png'});
assert.deepEqual(errors,[]);console.log('Odometer: three own models, switch, preview, oil countdown, correction, order, deletion, backup and phone passed.');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
