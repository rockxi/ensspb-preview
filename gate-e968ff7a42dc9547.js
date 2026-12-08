const options = {"id":"e968ff7a42dc9547","iterations":600000,"salt":"+KBSd/fDNhhbuFxQwWjycg==","iv":"gB2pFh7AqqdxyaBM"};
const base = new URL('./',import.meta.url);
const storageKey = 'ens-access:'+base.pathname+options.id;
const bytes = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const base64 = value => btoa(String.fromCharCode(...new Uint8Array(value)));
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

async function unlock(raw) {
  const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(options.iv)},key,await getArchive());
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
  const {pages,files,script} = await new Response(stream).json();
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
  const mainScript=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
  for (const element of doc.querySelectorAll('[href],[src]')) {
    const attr=element.hasAttribute('href')?'href':'src';
    const url=element.getAttribute(attr);
    if (!url.startsWith('/') || url.startsWith('//')) continue;
    element.setAttribute(attr,element.matches('script[type=module]') ? mainScript : urls[url] || new URL(url.slice(1),base).href);
  }
  if (!options.openKey) {
    try {sessionStorage.setItem(storageKey,base64(raw));} catch {}
  }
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
    await unlock(raw);
  } catch(error) {
    notice.textContent=error.name==='OperationError'?'Проверьте логин и пароль.':'Не удалось открыть сайт. Обновите страницу и попробуйте ещё раз.';
    form.querySelector('button').disabled=false;
  }
}
form.addEventListener('submit',submit);
let saved;
try {saved=sessionStorage.getItem(storageKey);} catch {}
if (saved || options.openKey) {
  form.hidden=true;
  try {await unlock(bytes(options.openKey || saved));}
  catch {form.hidden=false;try {sessionStorage.removeItem(storageKey);} catch {}}
}
