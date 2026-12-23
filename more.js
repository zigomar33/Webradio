// suivant/précédent, titres aimés, historique, ordre des favoris, mode voiture, AirPlay/Cast
let likes = store.get('likes', []), hist = store.get('hist', []), sorting = false;

/* suivant / précédent entre favoris (la sélection s'il y en a moins de deux) */
function zap(dir){
  const list = favs.length > 1 ? favs : PRESETS;
  const cur = main?.station.stationuuid ?? last?.stationuuid;
  const i = list.findIndex(s => s.stationuuid === cur);
  const s = list[i < 0 ? 0 : (i + dir + list.length) % list.length];
  if (!main || main.hls || s.hls) return play(s);
  // même lecteur : indispensable quand l'écran est verrouillé
  stopTimers(); close(pending); close(cover); pending = cover = null;
  $('pub').textContent = '🚫 Pub !';
  wanted = true; tries = 0; stuck = 0; lastTime = -1;
  last = slim(s); store.set('last', last);
  main.station = s; main.audio.muted = false; main.audio.src = s.url_resolved;
  main.audio.play().catch(() => {});
  $('status').textContent = ''; show(s); carRender();
}
if ('mediaSession' in navigator) {
  try {
    navigator.mediaSession.setActionHandler('previoustrack', () => zap(-1));
    navigator.mediaSession.setActionHandler('nexttrack', () => zap(1));
  } catch {}
}
$('prev').onclick = () => zap(-1);
$('next').onclick = () => zap(1);

/* titres aimés et historique */
const currentSong = () => $('song').textContent.replace(/^♪ /, '');
const liked = t => likes.some(l => l.t === t);
function like(t, station){
  if (liked(t)) likes = likes.filter(l => l.t !== t);
  else likes = [{t, station, at:Date.now()}, ...likes];
  store.set('likes', likes); heart();
  if (view === 'like' || view === 'hist') render();
}
function heart(){
  const t = currentSong();
  $('love').disabled = !t;
  $('love').textContent = t && liked(t) ? '♥' : '♡';
}
new MutationObserver(() => {
  const t = currentSong(), station = (cover || main)?.station.name;
  if (t && hist[0]?.t !== t) {
    hist = [{t, station, at:Date.now()}, ...hist].slice(0, 100);
    store.set('hist', hist);
    if (view === 'hist') render();
  }
  heart(); carRender();
}).observe($('song'), {childList:true, characterData:true, subtree:true});
$('love').onclick = () => currentSong() && like(currentSong(), (cover || main).station.name);

const songCard = (s, button) => el('li', {},
  el('div', {className:'info'},
    el('b', {textContent:s.t}),
    el('small', {textContent:`${s.station} · ${new Date(s.at).toLocaleString('fr-FR', {dateStyle:'short', timeStyle:'short'})}`})),
  el('a', {textContent:'🔎', title:'Chercher sur YouTube', target:'_blank', rel:'noopener',
    href:'https://www.youtube.com/results?search_query=' + encodeURIComponent(s.t)}),
  button);

/* affichage : nouveaux onglets et tri des favoris */
function move(i, d){
  const j = i + d;
  if (j < 0 || j >= favs.length) return;
  [favs[i], favs[j]] = [favs[j], favs[i]];
  store.set('favs', favs); render();
}
const baseRender = render;
render = () => {
  const songs = view === 'like' || view === 'hist';
  if (songs) {
    for (const id of ['tabSel', 'tabRes', 'tabFav']) $(id).classList.remove('on');
    $('add').hidden = true;
  } else baseRender();
  $('tabLike').classList.toggle('on', view === 'like');
  $('tabHist').classList.toggle('on', view === 'hist');
  $('sort').hidden = view !== 'fav' || favs.length < 2;
  $('sort').textContent = sorting ? '✓ Terminé' : '↕ Changer l’ordre';
  $('clear').hidden = view !== 'hist' || !hist.length;
  if (view === 'like') {
    $('msg').textContent = likes.length ? '' : 'Aucun titre : touche ♡ pendant un morceau.';
    $('list').replaceChildren(...likes.map(s => songCard(s,
      el('button', {type:'button', textContent:'🗑', title:'Retirer de la liste', onclick:() => like(s.t)}))));
  } else if (view === 'hist') {
    $('msg').textContent = hist.length ? '' : 'Aucun titre entendu pour l’instant.';
    $('list').replaceChildren(...hist.map(s => songCard(s,
      el('button', {type:'button', textContent:liked(s.t) ? '♥' : '♡', title:'Aimer', onclick:() => like(s.t, s.station)}))));
  } else if (view === 'fav' && sorting) {
    [...$('list').children].forEach((li, i) => {
      li.querySelectorAll(':scope > button:not(.info)').forEach(b => b.remove());
      li.append(el('button', {type:'button', textContent:'▲', title:'Monter', onclick:() => move(i, -1)}),
                el('button', {type:'button', textContent:'▼', title:'Descendre', onclick:() => move(i, 1)}));
    });
  }
};
$('sort').onclick = () => { sorting = !sorting; render(); };
$('clear').onclick = () => { hist = []; store.set('hist', hist); render(); };
$('tabLike').onclick = () => { view = 'like'; render(); };
$('tabHist').onclick = () => { view = 'hist'; render(); };

/* mode voiture */
let lock = null;
const keepAwake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
function carRender(){
  if ($('car').hidden) return;
  const station = (cover || main)?.station;
  $('carName').textContent = station?.name ?? last?.name ?? 'Choisis une radio';
  $('carSong').textContent = currentSong();
  $('carPlay').textContent = main && !main.audio.paused ? '❚❚' : '▶';
  $('carPub').textContent = $('pub').textContent;
  $('carList').replaceChildren(...(favs.length ? favs : PRESETS.slice(0, 6)).map(s =>
    el('button', {type:'button', textContent:s.name, className:s.stationuuid === main?.station.stationuuid ? 'on' : '',
      onclick:() => { play(s); carRender(); }})));
}
$('carOpen').onclick = () => { $('car').hidden = false; carRender(); keepAwake(); };
$('carClose').onclick = () => { $('car').hidden = true; lock?.release().catch(() => {}); };
$('carPrev').onclick = () => zap(-1);
$('carNext').onclick = () => zap(1);
$('carPlay').onclick = () => $('toggle').click();
$('carPub').onclick = () => { $('pub').click(); carRender(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('car').hidden) keepAwake(); });

/* AirPlay / Cast : le lecteur doit être dans la page */
const baseOpen = open, baseClose = close;
open = (station, muted) => {
  const p = baseOpen(station, muted);
  p.audio.setAttribute('x-webkit-airplay', 'allow');
  p.audio.addEventListener('play', carRender); p.audio.addEventListener('pause', carRender);
  document.body.append(p.audio);
  return p;
};
close = p => { baseClose(p); p?.audio.remove(); };
$('cast').onclick = async () => {
  const a = main?.audio;
  if (!a) return $('status').textContent = 'Lance d’abord une radio.';
  if (a.webkitShowPlaybackTargetPicker) return a.webkitShowPlaybackTargetPicker();
  try { await a.remote.prompt(); }
  catch { $('status').textContent = 'Aucune enceinte disponible depuis ce navigateur.'; }
};
heart(); render();
