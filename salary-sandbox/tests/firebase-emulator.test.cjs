const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,runTransaction,disableNetwork,enableNetwork}=require('firebase/firestore');
const E=require('../unified-financial-engine.js'),S=require('../sync-core.js'),T=require('../unified-transaction-engine.js').create(E,S),fixtures=require('../unified-shadow-fixtures.js');
const opts={asOf:'2025-11-30T18:00',createdAt:'2025-11-30T15:00:00Z'},projectId='demo-money-ufe';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Local emulator required; live projects forbidden');
const expense=(id,amount)=>({id,name:id,type:'expense',account:'Bank',date:'2025-11-30',time:'10:00',completed:true,amount});
const apply=(s,id,amount)=>T.execute(s,{kind:'upsert',collection:'items',record:expense(id,amount)},opts).state;
test('Firestore emulator: ownership, two clients, offline conflict and restore epoch',async()=>{const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync(path.join(__dirname,'../../firestore.rules'),'utf8')}});try{
 const a=env.authenticatedContext('sandbox-owner').firestore(),b=env.authenticatedContext('sandbox-owner').firestore(),other=env.authenticatedContext('sandbox-other').firestore(),anon=env.unauthenticatedContext().firestore(),key='moneyUsers/sandbox-owner/apps/salary',ra=doc(a,key),rb=doc(b,key);
 const seed=fixtures()[0].state;await setDoc(ra,{payload:seed,restoreEpoch:'none',revision:1});
 await assertFails(getDoc(doc(other,key)));await assertFails(setDoc(doc(other,key),{payload:seed}));await assertFails(getDoc(doc(anon,key)));
 const flush=(db,ref,base,local,epoch)=>runTransaction(db,async tx=>{const snap=await tx.get(ref),remote=snap.data();if(remote.restoreEpoch!==epoch)throw new Error('RESTORE_EPOCH_CHANGED');const next=T.prepare(base,local,{...opts,remote:remote.payload}).state;tx.set(ref,{payload:next,restoreEpoch:epoch,revision:remote.revision+1});return next});
 const l=apply(seed,'client-a',10),r=apply(seed,'client-b',15);await Promise.all([flush(a,ra,seed,l,'none'),flush(b,rb,seed,r,'none')]);let current=(await getDoc(ra)).data().payload;assert.equal(E.create(current,opts).snapshot().totalActual,112500);
 const offlineBase=S.copy(current),offline=apply(offlineBase,'conflict',20);await disableNetwork(b);await assert.rejects(flush(b,rb,offlineBase,offline,'none'));await flush(a,ra,offlineBase,apply(offlineBase,'conflict',25),'none');await enableNetwork(b);await assert.rejects(flush(b,rb,offlineBase,offline,'none'),/Concurrent changes/);assert.equal((await getDoc(ra)).data().payload.months['2025-11'].items.find(x=>x.id==='conflict').amount,25);assert.equal(offline.months['2025-11'].items.find(x=>x.id==='conflict').amount,20);
 const stale=(await getDoc(ra)).data().payload;await setDoc(ra,{payload:seed,restoreEpoch:'restore-1',revision:9});await assert.rejects(flush(b,rb,stale,apply(stale,'stale',5),'none'),/RESTORE_EPOCH_CHANGED/);assert.deepEqual((await getDoc(ra)).data().payload,seed);assert.equal((await getDoc(rb)).data().restoreEpoch,'restore-1');
 }finally{await env.cleanup()}});
