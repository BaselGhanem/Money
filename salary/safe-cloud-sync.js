/* Salary financial data: Firestore is authoritative; no persistent device state. */
(()=>{`use strict`;
const core=window.SalarySyncCore;
const config={apiKey:`AIzaSyDUSHbMd1A98_OpE3JSNXPD-XT0do8FutM`,authDomain:`moneywithbasel.firebaseapp.com`,projectId:`moneywithbasel`,storageBucket:`moneywithbasel.firebasestorage.app`,messagingSenderId:`1000601907861`,appId:`1:1000601907861:web:6995a21e42d36c1981a19c`};

let user=null,db=null,auth=null,ready=false,writing=false,base=null,epoch=`none`,unsubscribe=null,generation=0,transition=false,pendingRemote=null;
const verifiedUsers=new Set();
let status={mode:`offline`,label:`السحابة غير متصلة`};
let resolveInitialAuth;
const initialAuth=new Promise(resolve=>{resolveInitialAuth=resolve});
const clientId=crypto.randomUUID?.()||`salary_${Date.now()}_${Math.random()}`;
const $=id=>document.getElementById(id);
const ref=uid=>db.collection(`moneyUsers`).doc(uid).collection(`apps`).doc(`salary`);
const read=()=>core.copy(base);
const formOpen=()=>!!document.querySelector(`.modal:not(.hidden)`);
function setStatus(mode,label){status={mode,label};const pill=$(`moneyCloudPill`);if(pill){pill.dataset.mode=mode;pill.querySelector(`[data-cloud-label]`).textContent=label}window.dispatchEvent(new Event(`salary:cloud-status`))}
function publish(payload){window.dispatchEvent(new CustomEvent(`salary:cloud-state`,{detail:core.copy(payload)}))}
function accept(doc,notify=true){if(!doc?.payload?.months||!doc.payload.accounts)throw new Error(`بيانات السحابة غير صالحة؛ لم يتم تعديلها`);base=core.copy(doc.payload);epoch=doc.restoreEpoch||`none`;if(notify)publish(base)}
function online(){setStatus(`online`,`متصل بالسحابة`)}
function fail(error){console.warn(`Salary cloud operation failed:`,error.code||error.name);setStatus(`error`,`تعذر الاتصال او تاكيد الحفظ السحابي`)}
function reportError(error){return error instanceof core.SyncConflict?`تغيرت البيانات على السحابة. لم تحفظ العملية؛ حاول مجددا بعد تحديث البيانات.`: `تعذر تاكيد الحفظ السحابي. تحقق من الاتصال وحاول مجددا.`}
function documentFor(payload,doc,newEpoch=doc.restoreEpoch||`none`){return {app:`salary`,payload,syncProtocol:2,revision:Number(doc.revision||0)+1,restoreEpoch:newEpoch,clientId,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedAtMs:Date.now()}}
function setBusy(value){writing=value;const app=$(`app`);if(app)app.inert=value;window.dispatchEvent(new Event(`salary:cloud-status`))}
async function commit(next,{restore=false}={}){
 if(!ready||!user||writing||!base)throw new Error(`الاتصال السحابي غير جاهز؛ حاول مجددا`);
 const owner=user.uid,version=generation,baseline=read(),startEpoch=epoch,target=ref(owner),wanted=core.copy(next);
 setBusy(true);setStatus(`syncing`,`جار الحفظ على السحابة`);
 try{
  const committed=await db.runTransaction(async transaction=>{
   const snap=await transaction.get(target);
   if(!snap.exists)throw new core.SyncConflict(`missing cloud document`);
   const doc=snap.data();if(!doc.payload?.months||(doc.restoreEpoch||`none`)!==startEpoch)throw new core.SyncConflict(`cloud state changed`);
   const payload=restore?core.validateAndRecompute(wanted,doc.payload):core.merge(baseline,wanted,doc.payload);
   if(!restore&&window.FinancialStory?.validateLockedChanges&&!window.FinancialStory.validateLockedChanges(doc.payload,payload))throw new core.SyncConflict(`closed salary cycle`);
   const nextDoc=documentFor(payload,doc,restore?crypto.randomUUID():startEpoch);
   if(restore||!core.equal(payload,doc.payload))transaction.set(target,nextDoc);
   return {payload,restoreEpoch:nextDoc.restoreEpoch};
  });
  if(version!==generation||user?.uid!==owner)throw new Error(`تغير الحساب`);
  accept(committed,false);pendingRemote=null;online();return read();
 }catch(error){
  if(version===generation){try{const snap=await target.get({source:`server`});if(snap.exists){const doc=snap.data();accept(doc,false);if(!restore&&(doc.restoreEpoch||`none`)===startEpoch&&core.financialEqual(core.merge(baseline,wanted,doc.payload),doc.payload)){online();return read()}}}catch{}fail(error)}
  throw new Error(reportError(error));
 }finally{setBusy(false);if(version===generation&&ready&&user?.uid===owner)listen()}
}
function listen(){
 if(unsubscribe)unsubscribe();
 const owner=user.uid,version=generation;
 unsubscribe=ref(owner).onSnapshot({includeMetadataChanges:true},snap=>{
  if(version!==generation||user?.uid!==owner||!ready||!snap.exists||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)return;
  if(writing)return;
  const doc=snap.data();if(core.equal(base,doc.payload)&&epoch===(doc.restoreEpoch||`none`)){online();return}
  if(formOpen()){pendingRemote=doc;return}
  try{if(epoch===(doc.restoreEpoch||`none`))core.merge(base,base,doc.payload);accept(doc);online()}catch(error){fail(error)}
 },fail)
}
function resume(){if(!writing&&!formOpen()&&pendingRemote){const doc=pendingRemote;pendingRemote=null;try{if(epoch===(doc.restoreEpoch||`none`))core.merge(base,base,doc.payload);accept(doc);online()}catch(error){fail(error)}}}
for(const type of [`click`,`submit`,`change`])document.addEventListener(type,event=>{if(writing&&ready){event.preventDefault();event.stopImmediatePropagation()}},true);
document.addEventListener(`click`,()=>queueMicrotask(resume));
window.addEventListener(`salary:render`,resume);
// Existing device state is never used for login or written over the canonical salary document.
// Archive only records with a verified matching owner. Clear each key only after server acknowledgment.
async function archiveLegacy(owner){
 const storage=localStorage,KEY=`salary_manager_v2`,OWNER=`money.salary.local-owner.v1`,RECOVERY=`money.salary.recovery.v2`,ACCOUNT=`money.salary.account-cache.v1.`,META=`money.cloud.meta.salary.v2.`;
 const parse=raw=>{try{return JSON.parse(raw||`null`)}catch{return null}};
 async function archive(payload,reason){
  if(!payload?.months||core.equal(payload,base))return;
  const hash=await crypto.subtle.digest(`SHA-256`,new TextEncoder().encode(core.canonical(payload)));
  const id=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,`0`)).join(``);
  const target=db.collection(`moneyUsers`).doc(owner).collection(`apps`).doc(`salary-recovery-${id}`);
  await db.runTransaction(async tx=>{const snap=await tx.get(target);if(!snap.exists)tx.set(target,{app:`salary-recovery`,payload,reason,archivedAt:firebase.firestore.FieldValue.serverTimestamp()})});
 }
 async function migrateKey(key,store=storage,transform=x=>x){
  const raw=store.getItem(key);if(!raw)return;const payload=transform(parse(raw));
  if(!payload?.months)return;
  await archive(payload,key);if(store.getItem(key)===raw)store.removeItem(key);
 }
 try{
  if(storage.getItem(OWNER)===owner)await migrateKey(KEY);
  await migrateKey(ACCOUNT+owner);
  for(const store of [storage,sessionStorage])await migrateKey(META+owner,store,v=>v?.uid===owner?v.payload:null);
  const raw=storage.getItem(RECOVERY),history=parse(raw);
  if(Array.isArray(history)){for(const record of history.filter(v=>v.uid===owner))await archive(record.payload,record.reason||`legacy-recovery`);if(storage.getItem(RECOVERY)===raw){const remaining=history.filter(v=>v.uid!==owner);if(remaining.length)storage.setItem(RECOVERY,JSON.stringify(remaining));else storage.removeItem(RECOVERY)}}
 }catch(error){console.warn(`Legacy archive was not confirmed; original unchanged`,error.code||error.name)}
}
async function loadAccount(current){
 const version=++generation;if(unsubscribe){unsubscribe();unsubscribe=null}ready=false;base=null;pendingRemote=null;user=current;
 if(!current){setStatus(`offline`,`سجل الدخول للاتصال بالسحابة`);return}
 setStatus(`syncing`,`جار تحميل البيانات من السحابة`);
 const target=ref(current.uid);let snap=await target.get({source:`server`});
 if(!snap.exists){
  // Create only an absent document; a concurrent writer can never be replaced.
  await db.runTransaction(async tx=>{const existing=await tx.get(target);if(!existing.exists)tx.set(target,documentFor(emptyAccount(accountUsername(current)),{}))});
  snap=await target.get({source:`server`});
 }
 if(version!==generation||user?.uid!==current.uid)throw new Error(`تغير الحساب`);
 accept(snap.data(),false);ready=true;online();listen();window.dispatchEvent(new Event(`salary:account-ready`));
 void archiveLegacy(current.uid);
}
async function connect(){await initialAuth;if(!auth)throw new Error(`تعذر الاتصال بخدمة تسجيل الدخول`);if(!auth.currentUser)throw new Error(`سجل الدخول اولا`);if(!ready)await loadAccount(auth.currentUser)}
async function authenticate(mode,username,password){
 await initialAuth;if(!auth||transition||writing)throw new Error(`خدمة الدخول غير جاهزة`);
 if(mode!==`legacy`)accountEmail(username);
 if(mode===`register`&&String(password||``).length<8)throw new Error(`كلمة السر يجب ان تكون 8 احرف على الاقل`);
 transition=true;
 try{
  await auth.setPersistence($(`rememberDevice`)?.checked?firebase.auth.Auth.Persistence.LOCAL:firebase.auth.Auth.Persistence.SESSION);
  const result=mode===`legacy`?await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()):mode===`register`?await auth.createUserWithEmailAndPassword(accountEmail(username),password):await auth.signInWithEmailAndPassword(accountEmail(username),password);
  await loadAccount(result.user);if(mode!==`legacy`)verifiedUsers.add(result.user.uid);
  return {username:accountUsername(user),uid:user.uid};
 }catch(error){fail(error);throw error}finally{transition=false}
}
function normalizeUsername(value){
 const username=String(value||``).trim().toLowerCase();
 if(!/^[a-z][a-z0-9_]{2,29}$/.test(username))throw new Error(`اسم المستخدم من 3 الى 30 حرفا انجليزيا او رقما، يبدا بحرف ويمكن استخدام _`);
 return username;
}
function accountEmail(username){return `${normalizeUsername(username)}@users.moneywithbasel.firebaseapp.com`}
function accountUsername(current){const email=current?.providerData?.find(provider=>provider.providerId===`password`)?.email||``;return email.endsWith(`@users.moneywithbasel.firebaseapp.com`)?email.split(`@`)[0]:``}
function emptyAccount(username){
 const now=new Date(),month=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,`0`)}`;
 return {activeMonth:month,settings:{siteName:`فلوسي`,subtitle:`Financial OS`,userName:username||``,currency:`د.أ`,theme:`dark`,accent:`#099999`,motion:true,privacy:false,defaultAccount:``,budget:0,templatesDismissed:true},accounts:{},months:{[month]:{items:[],transfers:[]}},categories:[],recurrences:[],paymentAudit:{}};
}

window.salarySync={
 read,commit,restore:payload=>commit(payload,{restore:true}),getStatus:()=>({...status}),isBusy:()=>writing,isAuthenticated:()=>!!auth?.currentUser,waitForInitialAuth:()=>initialAuth,connect,
 passwordLogin:(username,password)=>authenticate(`login`,username,password),registerAccount:(username,password)=>authenticate(`register`,username,password),legacyLogin:()=>authenticate(`legacy`),
 signOut:async()=>{if(writing)throw new Error(`انتظر تاكيد الحفظ`);await auth?.signOut();await loadAccount(null)},
 verifiedBackup:async()=>{await connect();if(writing)throw new Error(`انتظر تاكيد الحفظ`);const snap=await ref(user.uid).get({source:`server`});if(!snap.exists)throw new Error(`لا توجد بيانات سحابية`);return {...core.copy(snap.data().payload),_accountBackup:{uid:user.uid,exportedAt:new Date().toISOString(),source:`verified-server`,revision:snap.data().revision||0}}},
 accountInfo:()=>({signedIn:!!user,ready,uid:user?.uid||null,username:accountUsername(user),linked:!!user?.providerData?.some(p=>p.providerId===`password`),verified:!!user&&verifiedUsers.has(user.uid)}),
 linkUsername:async(username,password)=>{
  await connect();if(writing)throw new Error(`انتظر اتمام الحفظ`);const owner=user.uid,email=accountEmail(username),linked=user.providerData?.find(p=>p.providerId===`password`);
  if(linked&&linked.email!==email)throw new Error(`اسم المستخدم مرتبط بالفعل`);
  const before=await ref(owner).get({source:`server`});if(!before.exists)throw new Error(`تعذر التحقق من البيانات`);
  if(!linked)await auth.currentUser.linkWithCredential(firebase.auth.EmailAuthProvider.credential(email,password));
  let verifier;try{verifier=firebase.initializeApp(config,`salary-credential-check-${Date.now()}`);const a=verifier.auth();await a.setPersistence(firebase.auth.Auth.Persistence.NONE);const result=await a.signInWithEmailAndPassword(email,password);if(result.user.uid!==owner)throw new Error(`تعذر التحقق من هوية الحساب`);const snap=await verifier.firestore().collection(`moneyUsers`).doc(owner).collection(`apps`).doc(`salary`).get({source:`server`});if(!snap.exists||!core.financialEqual(snap.data().payload,before.data().payload))throw new Error(`تعذر التحقق من البيانات`)}finally{if(verifier){try{await verifier.auth().signOut()}finally{await verifier.delete()}}}
  verifiedUsers.add(owner);window.dispatchEvent(new Event(`salary:account-ready`));return {username:normalizeUsername(username),verified:true}
 },
 retry:()=>connect()
};
const pill=document.createElement(`div`);pill.id=`moneyCloudPill`;pill.innerHTML=`<span data-cloud-label></span>`;document.body.append(pill);setStatus(status.mode,status.label);
if(!window.firebase){resolveInitialAuth();return}
try{
 const app=firebase.apps.length?firebase.app():firebase.initializeApp(config);auth=firebase.auth(app);db=firebase.firestore(app);db.settings?.({experimentalAutoDetectLongPolling:true,experimentalLongPollingOptions:{timeoutSeconds:20}});
 auth.onAuthStateChanged(async current=>{if(transition)return;const previous=user?.uid;if(previous&&previous!==current?.uid)window.dispatchEvent(new Event(`salary:account-changed`));try{await loadAccount(current)}catch(error){fail(error)}finally{resolveInitialAuth()}},error=>{fail(error);resolveInitialAuth()});
}catch(error){fail(error);resolveInitialAuth()}
})();
