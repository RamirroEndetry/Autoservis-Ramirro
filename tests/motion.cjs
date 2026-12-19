const assert=require('node:assert/strict'),path=require('path');
const {pathToFileURL}=require('url');const {chromium}=require('playwright');
const WINDOWS=[['garage-btn','garage-modal'],['add-vehicle-btn','vehicle-modal'],['backup-btn','backup-modal'],['settings-btn','settings-modal'],['clients-btn','clients-modal'],['loans-btn','loans-modal'],['medicines-btn','medicines-modal']];
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
const start=async options=>{
  const page=await (await browser.newContext(options)).newPage();page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
  await require('./local-app.cjs')(page);await page.route(/^https?:/,r=>r.abort());await page.goto(pathToFileURL(path.resolve('index.html')).href);
  await page.evaluate(()=>{for(const [brand,name] of [['skoda','Octavia'],['yamaha','X-Max']])VehicleStorage.saveVehicle({brand,brandName:brand,modelKey:Object.keys(VEHICLE_DB[brand].models)[0],modelName:name,year:2017,mileage:1000,baseMileage:1000});App.render();});await page.waitForTimeout(1300); // The entrance animation ends first.
  return page;
};
// Freezes the running window animation at a given time and measures the panel.
const at=(page,id,time)=>page.evaluate(([id,time])=>{const p=document.getElementById(id).firstElementChild;const a=p.getAnimations().find(x=>x.id==='window');if(!a)return null;a.pause();a.currentTime=time;const r=p.getBoundingClientRect();a.play();return [r.left,r.top,r.width,r.height].map(Math.round);},[id,time]);
const rect=(page,id)=>page.evaluate(id=>{const r=document.getElementById(id).getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round);},id);
const near=(a,b,message)=>a.forEach((n,i)=>assert.ok(Math.abs(n-b[i])<=2,message+': '+a+' vs '+b));
const gone=(page,id)=>page.waitForFunction(id=>getComputedStyle(document.getElementById(id)).display==='none',id,{timeout:2000});
try{
let page=await start({viewport:{width:1280,height:900}});
for(const [button,id] of WINDOWS){
  const source=await rect(page,button);
  await page.evaluate(b=>document.getElementById(b).click(),button);
  near(await at(page,id,0),source,id+' grows out of its button');
  await page.waitForFunction(id=>!document.getElementById(id).firstElementChild.getAnimations().some(a=>a.id==='window'),id);
  const state=await page.evaluate(id=>{const o=document.getElementById(id);UI.closeModal(id);return {hidden:o.hidden,painted:getComputedStyle(o).display,inert:o.inert,locked:document.body.classList.contains('modal-open')};},id);
  assert.deepEqual(state,{hidden:true,painted:'flex',inert:true,locked:false},id+' is closed at once and only painted on');
  near(await at(page,id,259.9),source,id+' folds back');
  await gone(page,id);
  assert.equal(await page.evaluate(id=>document.getElementById(id).inert,id),false);
}
// Reopening during the closing animation keeps the window open and usable.
await page.locator('#settings-btn').click();
await page.evaluate(()=>{UI.closeModal('settings-modal');document.getElementById('settings-btn').click();});
await page.waitForTimeout(700);
assert.deepEqual(await page.evaluate(()=>{const o=document.getElementById('settings-modal');return [o.hidden,o.inert,o.className,getComputedStyle(o.firstElementChild).opacity];}),[false,false,'modal-overlay','1']);
await page.locator('#set-autosum').click();assert.equal(await page.locator('#set-autosum').isChecked(),false);
await page.keyboard.press('Escape');await gone(page,'settings-modal');
assert.equal(await page.evaluate(()=>document.activeElement.id),'settings-btn','focus returns to the button');
// Closing a window that is not open does nothing.
await page.evaluate(()=>UI.closeModal('backup-modal'));assert.equal(await page.evaluate(()=>document.getElementById('backup-modal').className),'modal-overlay');
// One window leads to another; the first one leaves.
await page.locator('#garage-btn').click();await page.waitForTimeout(500);
for(const box of await page.evaluate(()=>[...document.querySelectorAll('.garage-logo')].map(f=>{const a=f.getBoundingClientRect(),b=f.firstElementChild.getBoundingClientRect();return b.top>=a.top&&b.bottom<=a.bottom&&b.left>=a.left&&b.right<=a.right;})))assert.ok(box,'logo fits its frame');
await page.locator('#garage-modal [data-action="add-vehicle"]').click();await gone(page,'garage-modal');
assert.equal(await page.locator('#vehicle-modal').isVisible(),true);assert.equal(await page.evaluate(()=>UI.openStack.length),1);
await page.keyboard.press('Escape');await gone(page,'vehicle-modal');
// Tabs slide in the direction of travel and the marker moves from the old tab.
const tab=await page.evaluate(()=>{App.switchTab('costs');const t=document.querySelector('.tab.active');return {name:t.dataset.tab,dir:getComputedStyle(document.getElementById('workspace')).getPropertyValue('--dir'),moving:t.getAnimations({subtree:true}).some(a=>a.effect.pseudoElement==='::after')};});
assert.deepEqual(tab,{name:'costs',dir:'1',moving:true});
assert.equal(await page.evaluate(()=>{App.switchTab('history');return getComputedStyle(document.getElementById('workspace')).getPropertyValue('--dir');}),'-1');
assert.equal(await page.evaluate(()=>{document.querySelector('.switch-item:not(.active)').click();return document.querySelector('.switch-item.active').getAnimations({subtree:true}).some(a=>a.effect.pseudoElement==='::before');}),true);
assert.equal(await page.evaluate(()=>document.getElementById('dock').hidden&&document.querySelectorAll('.header-actions > button').length===7),true);
// Widths between phone and desktop keep the header in one piece.
for(const width of [1180,1024,800,769]){await page.setViewportSize({width,height:800});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow at '+width);}
// Phone: main buttons at the bottom, windows rise from below, and back again.
await page.setViewportSize({width:360,height:780});await page.waitForFunction(()=>!document.getElementById('dock').hidden);
assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#dock > button')].map(b=>b.id)),['medicines-btn','loans-btn','add-vehicle-btn','clients-btn','garage-btn']);
await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
const dock=await rect(page,'dock');assert.ok(dock[1]+dock[3]<=780&&dock[1]>650,'dock stays at the bottom: '+dock);
for(const [button,id] of WINDOWS){
  await page.locator('#'+button).click();await page.waitForTimeout(500);
  const box=await page.evaluate(id=>{const o=document.getElementById(id),p=o.firstElementChild.getBoundingClientRect();return {top:p.top,width:p.width,bottom:p.bottom,wide:o.scrollWidth>o.clientWidth||document.documentElement.scrollWidth>innerWidth};},id);
  assert.ok(box.top>=0&&box.bottom>=779&&!box.wide,id+' on a phone '+JSON.stringify(box));
  await page.locator('#'+id+' .modal-close').click();await gone(page,id);
}
await page.setViewportSize({width:1280,height:900});await page.waitForFunction(()=>document.getElementById('dock').hidden);
assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.header-actions > button')].map(b=>b.id)),['medicines-btn','loans-btn','clients-btn','garage-btn','add-vehicle-btn','backup-btn','settings-btn']);
assert.deepEqual(page.errors,[]);
// Reduced motion: a short fade without any movement.
page=await start({viewport:{width:1280,height:900},reducedMotion:'reduce'});
await page.evaluate(()=>document.getElementById('garage-btn').click());
assert.equal(await at(page,'garage-modal',0),null);await page.evaluate(()=>UI.closeModal('garage-modal'));assert.equal(await at(page,'garage-modal',0),null);await gone(page,'garage-modal');
assert.deepEqual(page.errors,[]);
console.log('Motion: windows grow and fold back, reopen, focus, tabs, switcher, phone dock, widths and reduced motion passed.');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
