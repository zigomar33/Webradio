// Enregistrement d'un flux, relecture hors ligne et saut des pubs marquées
const db = new Promise((ok, ko) => {
  const r = indexedDB.open('webradio', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', {keyPath:'id'}); r.result.createObjectStore('chunks'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
const tx = async (name, mode, fn) => {
  const t = (await db).transaction(name, mode), req = fn(t.objectStore(name));
  return new Promise((ok, ko) => { t.oncomplete = () => ok(req?.result); t.onerror = t.onabort = () => ko(t.error); });
};
const range = id => IDBKeyRange.bound([id, 0], [id, Infinity]);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let recording = null;           // AbortController
let replay = null;              // {meta, audio, url, start}

async function record(){
  if (recording) return recording.abort();
  const station = main?.station;
  if (!station) return $('recState').textContent = 'Lance d’abord une radio.';
  if (station.hls) return $('recState').textContent = 'Ce format (HLS) ne s’enregistre pas.';
  const ctl = recording = new AbortController();
  const meta = {id:Date.now(), name:station.name, type:'audio/mpeg', size:0, seconds:0, cuts:[]};
  const minutes = +$('recTime').value;
  let lock, part = [], partSize = 0, n = 0, error = '';
  const flush = async () => {
    if (!partSize) return;
    const blob = new Blob(part); part = []; partSize = 0;
    await tx('chunks', 'readwrite', s => s.put(blob, [meta.id, n++]));
    meta.size += blob.size;
    await tx('meta', 'readwrite', s => s.put(meta));
  };
  $('rec').textContent = '⏹ Arrêter';
  navigator.storage?.persist?.().catch(() => {});
  const start = Date.now();
  const stop = setTimeout(() => ctl.abort(), minutes * 60000);
  try {
    try { lock = await navigator.wakeLock?.request('screen'); } catch {}
    const res = await fetch(station.url_resolved, {signal:ctl.signal, cache:'no-store'});
    if (!res.ok) throw new Error('refus du serveur');
    meta.type = res.headers.get('content-type')?.split(';')[0] || meta.type;
    if (meta.type.includes('aacp')) meta.type = 'audio/aac';
    const reader = res.body.getReader();
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      part.push(value); partSize += value.length;
      meta.seconds = (Date.now() - start) / 1000;
      $('recState').textContent = `⏺ ${meta.name} · ${clock(meta.seconds)} / ${minutes}:00 · ${((meta.size + partSize) / 1e6).toFixed(1)} Mo`;
      if (partSize > 500000) await flush();
    }
  } catch (e) {
    if (!ctl.signal.aborted) error = e.name === 'QuotaExceededError' ? 'Plus de place.' : 'Capture impossible ou interrompue (radio non autorisée ou réseau).';
  }
  clearTimeout(stop);
  try { await flush(); } catch { error = 'Plus de place.'; }
  lock?.release().catch(() => {});
  recording = null; $('rec').textContent = '⏺ Enregistrer';
  $('recState').textContent = error || (meta.size ? 'Enregistrement terminé.' : 'Rien n’a été enregistré.');
  if (view === 'rec') render();
}

function stopReplay(){
  if (!replay) return;
  replay.audio.pause(); URL.revokeObjectURL(replay.url); replay = null;
  $('replay').hidden = true;
}

async function openRec(meta){
  stopReplay();
  if (main && !main.audio.paused) toggle();
  const blobs = await tx('chunks', 'readonly', s => s.getAll(range(meta.id)));
  const url = URL.createObjectURL(new Blob(blobs, {type:meta.type}));
  const audio = new Audio(url);
  replay = {meta, audio, url, start:null};
  audio.ontimeupdate = () => {
    const cut = meta.cuts.find(([a, b]) => audio.currentTime >= a && audio.currentTime < b);
    if (cut) audio.currentTime = cut[1];
    $('pos').textContent = `${meta.name} · ${clock(audio.currentTime)} · ${meta.cuts.length} pub(s) marquée(s)`;
  };
  $('replay').hidden = false; $('cut').textContent = 'Début de pub';
  audio.play().catch(() => {});
}

async function renderRec(){
  const all = await tx('meta', 'readonly', s => s.getAll());
  if (view !== 'rec') return;
  $('msg').textContent = all.length ? '' : 'Aucun enregistrement.';
  $('list').replaceChildren(...all.reverse().map(m => el('li', {},
    el('button', {className:'info', type:'button', onclick:() => openRec(m)},
      el('b', {textContent:m.name}),
      el('small', {textContent:`${new Date(m.id).toLocaleString('fr-FR')} · ${clock(m.seconds)} · ${(m.size / 1e6).toFixed(1)} Mo`})),
    el('button', {type:'button', textContent:'🗑', title:'Supprimer', onclick:async () => {
      if (!confirm('Supprimer cet enregistrement ?')) return;
      if (replay?.meta.id === m.id) stopReplay();
      await tx('chunks', 'readwrite', s => s.delete(range(m.id)));
      await tx('meta', 'readwrite', s => s.delete(m.id));
      render();
    }}))));
}

$('rec').onclick = record;
$('tabRec').onclick = () => { view = 'rec'; render(); };
$('rPlay').onclick = () => replay && (replay.audio.paused ? replay.audio.play() : replay.audio.pause());
$('back').onclick = () => replay && (replay.audio.currentTime -= 10);
$('fwd').onclick = () => replay && (replay.audio.currentTime += 30);
$('rClose').onclick = stopReplay;
$('cut').onclick = async () => {
  if (!replay) return;
  const t = replay.audio.currentTime;
  if (replay.start === null) { replay.start = t; $('cut').textContent = 'Fin de pub'; return; }
  if (t > replay.start) replay.meta.cuts.push([replay.start, t]);
  replay.start = null; $('cut').textContent = 'Début de pub';
  await tx('meta', 'readwrite', s => s.put(replay.meta));
};
$('uncut').onclick = async () => {
  if (!replay) return;
  replay.meta.cuts.pop(); await tx('meta', 'readwrite', s => s.put(replay.meta));
};
addEventListener('beforeunload', e => { if (recording) e.preventDefault(); });
// démarrer une radio en direct ferme la relecture
$('list').addEventListener('click', e => { if (view !== 'rec' && e.target.closest('.info')) stopReplay(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
