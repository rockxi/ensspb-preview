const options = {"id":"35201c69b27f0383","iterations":600000,"salt":"TBuprfiPZeWWh/klDlHgqA==","iv":"EXFIYFncUk9A8vqe"};
const base = new URL('./',import.meta.url);
const legacyKey = 'ens-access:'+base.pathname+'1f0875a0fa039eb9';
const storageKey = base.pathname+options.salt;
const bytes = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));

const decoder = new TextDecoder();
const form = document.querySelector('form');
const notice = document.querySelector('#notice');
let archive;
function getArchive() {
  archive ??= fetch(new URL('site-'+options.id+'.bin',base)).then(response=>{
    if (!response.ok) throw Error('Archive unavailable');
    return response.arrayBuffer();
  }).catch(error=>{archive=null;throw error;});
  return archive;
}

// IndexedDB can persist a non-extractable CryptoKey across browser restarts.
async function rememberedKey(operation, key) {
  const db = await new Promise((resolve,reject)=>{
    const request=indexedDB.open('ens-preview-access',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('keys');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('keys',operation==='read'?'readonly':'readwrite');
      const store=tx.objectStore('keys');
      const request=operation==='read'?store.get(storageKey):
        operation==='save'?store.put(key,storageKey):store.delete(storageKey);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}
function importKey(raw) {
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
}
async function unlock(key, remember=false) {
  const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(options.iv)},key,await getArchive());
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
  const {pages,files} = await new Response(stream).json();
  const route = '/'+location.pathname.slice(base.pathname.length).replace(/^\/+/, '');
  const source = pages[route.endsWith('/') ? route+'index.html' : route];
  if (!source) throw Error('Unknown page');
  const doc = new DOMParser().parseFromString(source,'text/html');
  const urls = {};
  for (const [url,file] of Object.entries(files)) {
    if (file.type!=='text/css') urls[url]=URL.createObjectURL(new Blob([bytes(file.data)],{type:file.type}));
  }
  for (const [url,file] of Object.entries(files)) {
    if (file.type!=='text/css') continue;
    const css=decoder.decode(bytes(file.data)).replace(/url\(\s*['"]?(\/[^)'"]+)['"]?\s*\)/g,(match,asset)=>urls[asset]?'url('+urls[asset]+')':match);
    urls[url]=URL.createObjectURL(new Blob([css],{type:file.type}));
  }
  for (const element of doc.querySelectorAll('[href],[src]')) {
    const attr=element.hasAttribute('href')?'href':'src';
    const url=element.getAttribute(attr);
    if (!url.startsWith('/') || url.startsWith('//')) continue;
    element.setAttribute(attr,urls[url] || new URL(url.slice(1),base).href);
  }
  if (remember) {
    try {
      await rememberedKey('save',key);
      sessionStorage.removeItem(legacyKey);
    } catch { /* The current visit still works when browser storage is disabled. */ }
  }
  window.ensPreview={base:base.href,assets:urls};
  document.open();
  document.write('<!doctype html>'+doc.documentElement.outerHTML);
  document.close();
}
async function submit(event) {
  event.preventDefault();
  form.querySelector('button').disabled=true;
  notice.textContent='Открываем сайт…';
  try {
    const credentials=new TextEncoder().encode(JSON.stringify([form.elements.login.value,form.elements.password.value]));
    const material=await crypto.subtle.importKey('raw',credentials,'PBKDF2',false,['deriveBits']);
    const raw=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(options.salt),iterations:options.iterations},material,256);
    await unlock(await importKey(raw),true);
  } catch(error) {
    notice.textContent=error.name==='OperationError'?'Проверьте логин и пароль.':'Не удалось открыть сайт. Обновите страницу и попробуйте ещё раз.';
    form.querySelector('button').disabled=false;
  }
}
form.addEventListener('submit',submit);
let saved, migrated=false;
if(!options.openKey){
  try {saved=await rememberedKey('read');} catch {}
  if(!saved){
    try {
      const previous=sessionStorage.getItem(legacyKey);
      if(previous){saved=await importKey(bytes(previous));migrated=true;}
    } catch {}
  }
}
function showLogin(){
  document.querySelector('h1').textContent='Вход на сайт';
  form.hidden=false;
}
if(saved || options.openKey){
  try {await unlock(saved || await importKey(bytes(options.openKey)),migrated);}
  catch(error){
    if(error.name==='OperationError' && saved){
      try {await rememberedKey('forget');sessionStorage.removeItem(legacyKey);} catch {}
    } else {
      notice.textContent='Не удалось открыть сайт. Обновите страницу и попробуйте ещё раз.';
    }
    showLogin();
  }
} else {showLogin();}
