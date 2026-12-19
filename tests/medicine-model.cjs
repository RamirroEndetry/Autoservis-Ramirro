const assert=require('node:assert/strict');
const M=require('../js/medicine-model.js'),S=require('../js/sync-model.js');
const med=(extra={})=>({id:'m',name:'Test',unit:'t',packSize:30,stock:30,date:'2026-12-19',perDose:1,timesPerDay:1,everyDays:1,...extra});
const view=(m,today)=>{const s=M.state(m,today);return [s.remaining,s.daysLeft,s.lastDate,s.missingDate];};
// One tablet a day across New Year, including the day the pack starts.
assert.deepEqual(view(med(),'2026-12-19'),[30,30,'2027-01-17','2027-01-18']);
assert.deepEqual(view(med(),'2026-12-20'),[29,29,'2027-01-17','2027-01-18']);
assert.deepEqual(view(med(),'2027-01-17'),[1,1,'2027-01-17','2027-01-18']);
assert.deepEqual(view(med(),'2027-01-18'),[0,0,'2027-01-17','2027-01-18']);
assert.deepEqual(view(med(),'2027-03-01').slice(0,2),[0,0]);
// Daylight-saving changes and a leap day never shift the result.
assert.equal(M.state(med({date:'2026-03-20'}),'2026-03-20').lastDate,'2026-04-18');
assert.equal(M.state(med({date:'2028-02-15'}),'2028-02-15').lastDate,'2028-03-15');
// Halves, several doses a day, an incomplete last day and an unusable remainder.
assert.equal(M.state(med({perDose:.5}),'2026-12-19').daysLeft,60);
assert.equal(M.state(med({perDose:.5,timesPerDay:3,stock:10}),'2026-12-19').daysLeft,6);
let s=M.state(med({timesPerDay:2,stock:5}),'2026-12-19');
assert.deepEqual([s.daysLeft,s.lastDate,s.missingDate,s.partial],[2,'2026-12-20','2026-12-21',true]);
s=M.state(med({perDose:2,stock:5}),'2027-02-01');
assert.equal(s.remaining,1);assert.equal(s.daysLeft,0);
// Once a week: the pack covers the days until the first missed dose.
assert.deepEqual(view(med({everyDays:7,stock:4}),'2026-12-19'),[4,28,'2027-01-09','2027-01-16']);
assert.deepEqual(view(med({everyDays:7,stock:4}),'2026-12-20'),[3,27,'2027-01-09','2027-01-16']);
assert.equal(M.state(med({everyDays:7,stock:4}),'2026-12-20').nextDate,'2026-12-26');
// A future start keeps the stock untouched. A past start has already used some.
assert.deepEqual(view(med({date:'2026-12-25'}),'2026-12-19').slice(0,3),[30,36,'2027-01-23']);
assert.equal(M.state(med({date:'2026-12-01'}),'2026-12-19').remaining,12);
// Nothing left from the start.
s=M.state(med({stock:0}),'2026-12-19');assert.deepEqual([s.daysLeft,s.lastDate,s.missingDate],[0,null,'2026-12-19']);
// An absurd stock must not produce an unprintable date.
assert.equal(M.state(med({stock:99999,perDose:.25,everyDays:365}),'2026-12-19').missingDate,'9999-12-31');
// A new pack adds to what is really left, also after the stock ran out.
let m=M.addStock(med(),30,'2026-12-29');assert.deepEqual([m.stock,m.date],[50,'2026-12-29']);
assert.equal(M.state(m,'2026-12-29').lastDate,'2027-02-16');
m=M.addStock(med(),30,'2027-03-01');assert.deepEqual([m.stock,m.date],[30,'2027-03-01']);
m=M.addStock(med({everyDays:7,stock:4}),4,'2026-12-20');assert.deepEqual([m.stock,m.date],[7,'2026-12-26']);
m=M.addStock(med({date:'2027-01-05'}),30,'2026-12-19');assert.deepEqual([m.stock,m.date],[60,'2027-01-05']);
// Number entry.
assert.equal(M.quantity('0,5'),.5);assert.equal(M.quantity(' 14.25 '),14.25);assert.equal(M.quantity('0'),0);
for(const bad of ['','-1','1,3','abc','1e3','100000'])assert.throws(()=>M.quantity(bad),Error,bad);
// Czech wording.
assert.equal(M.amount(1,'t'),'1 tableta');assert.equal(M.amount(3,'t'),'3 tablety');assert.equal(M.amount(30,'t'),'30 tablet');
assert.equal(M.amount(.5,'t'),'0,5 tablety');assert.equal(M.amount(5,'s'),'5 sáčků');assert.equal(M.amount(1,'?'),'1 kus');
assert.equal(M.dosing(med()),'1× denně 1 tableta');assert.equal(M.dosing(med({everyDays:2})),'obden 1 tableta');
assert.equal(M.dosing(med({everyDays:7,timesPerDay:2})),'jednou za 7 dní 2× 1 tableta');
// Stored data: invalid records are refused and independent edits merge.
const box=medicines=>({vehicles:[],services:[],settings:{medicines}});
S.validate(box([med()]));
for(const bad of [{name:' '},{id:''},{stock:-1},{stock:'30'},{perDose:0},{timesPerDay:1.5},{everyDays:0},{date:'2026-02-31'},{packSize:NaN}])assert.throws(()=>S.validate(box([med(bad)])),Error,JSON.stringify(bad));
assert.throws(()=>S.validate(box([med(),med()])));assert.throws(()=>S.validate(box({})));
const a=med(),b=med({id:'n',name:'B'});
assert.equal(S.merge(box([]),box([a]),box([b])).data.settings.medicines.length,2);
assert.deepEqual(S.merge(box([a]),box([{...a,stock:9}]),box([{...a,stock:8}])).conflicts,['medicines:m']);
console.log('Medicines: dates, halves, intervals, refills, wording, validation and merge passed.');
