export const EMPTY = {
  nombre: "",
  rut: "",
  direccion: "",
  comuna: "",
  region: "",
  empresa_envio: "",
  correo: "",
  telefono: "",
  observacion: "",
};
const DRAFT="bpl-test-checkout-draft-v1", KEY="bpl-test-quote-key-v1", SCOPE="bpl-test-guest-v1";
export function readDraft(storage, now=Date.now()) {
  try { const d=JSON.parse(storage.getItem(DRAFT)); if (!d || !Number.isFinite(d.time) || now-d.time>1800000 || d.time>now) {storage.removeItem(DRAFT);return {...EMPTY};} return clean(d.form); } catch {return {...EMPTY};}
}
function clean(form) {return Object.fromEntries(Object.keys(EMPTY).map(k=>[k,typeof form?.[k]==="string"?form[k].slice(0,k==="observacion"?1000:250):""]));}
export function saveDraft(storage,form,now=Date.now()) {try {storage.setItem(DRAFT,JSON.stringify({time:now,form:clean(form)}));}catch{}}
export function clearDraft(storage) {try {storage.removeItem(DRAFT);storage.removeItem(KEY);}catch{}}
export function quoteCredentials(storage,payload) {
  const fingerprint=JSON.stringify(payload);
  let scope=storage.getItem(SCOPE);
  if(!/^[0-9a-f]{64}$/.test(scope||"")) {scope=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");storage.setItem(SCOPE,scope);}
  let prev;try{prev=JSON.parse(storage.getItem(KEY));}catch{}
  if(prev?.fingerprint!==fingerprint || !prev.key){prev={fingerprint,key:crypto.randomUUID()};storage.setItem(KEY,JSON.stringify(prev));}
  return {scope,key:prev.key};
}
