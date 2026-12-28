// Affichage et interactions
'use strict';
let view = 'sel';
let results = [], genre = '', searchRequest = 0, typing = null;
let likes = store.get('likes', []), hist = store.get('hist', []);
let onlyLiked = false;
// historique et titres aimés réunis, les plus récents d'abord
const allSongs = () => [...hist, ...likes].filter((s, i, all) => all.findIndex(o => o.t === s.t) === i).sort((a, b) => b.at - a.at);
const TITLES = {sel:'Radios', res:'Radios', songs:'Titres', set:'Réglages'};
const GENRES = {Jazz:'jazz', Rock:'rock', Info:'news', Classique:'classical', Pop:'pop', Chill:'chillout', 'Hip-hop':'hip hop', Électro:'electronic'};
const ACCENTS = {Orange:'#e8590c', Bleu:'#2f6fed', Vert:'#1f9d61', Violet:'#8b5cf6', Rose:'#e0447c'};

const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
const message = value => text('msg', value);
const button = (props, onclick) => el('button', {type:'button', onclick, ...props});

/* logos : image si disponible, sinon pastille avec initiales */
function badge(name){
  const words = name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean);
  const initials = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2);
  const node = el('span', {className:'ph', textContent:initials.toUpperCase()});
  node.style.setProperty('--h', [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7));
  return node;
}
function picture(src, name, className = ''){
  if (!src?.startsWith('https://')) return badge(name);
  const img = el('img', {src, alt:'', loading:'lazy', className});
  img.onerror = () => img.replaceWith(badge(name));
  return img;
}

/* listes */
function toggleFav(s){
  favs = favs.some(f => f.stationuuid === s.stationuuid)
    ? favs.filter(f => f.stationuuid !== s.stationuuid) : [...favs, slim(s)];
  store.set('favs', favs); render();
}
function move(s, d){
  const i = favs.findIndex(f => f.stationuuid === s.stationuuid), j = i + d;
  if (i < 0 || j < 0 || j >= favs.length) return;
  [favs[i], favs[j]] = [favs[j], favs[i]];
  store.set('favs', favs); render();
}

function stationCard(s){
  const details = [s.tags?.split(',').slice(0, 3).join(', '), s.codec, s.bitrate ? s.bitrate + ' kb/s' : ''].filter(Boolean).join(' · ');
  const info = button({className:'info'}, () => play(s));
  info.append(el('b', {textContent:s.name}),
    el('small', {textContent:(refuge?.stationuuid === s.stationuuid ? 'Refuge · ' : '') + details}));
  const actions = [button({innerHTML:ico('star'), title:'Favori', className:favs.some(f => f.stationuuid === s.stationuuid) ? 'on' : ''}, () => toggleFav(s)),
    button({innerHTML:ico('more'), title:'Options'}, () => menu(s))];
  const card = el('li', {}, picture(logoOf(s), s.name), info, ...actions);
  card.dataset.id = s.stationuuid;
  return card;
}

const liked = t => likes.some(l => l.t === t);
function like(t, station){
  likes = liked(t) ? likes.filter(l => l.t !== t) : [{t, station, at:Date.now()}, ...likes];
  store.set('likes', likes); render(); paint();
}
function addHistory(t, station){
  if (hist[0]?.t === t) return;
  hist = [{t, station, at:Date.now()}, ...hist].slice(0, 100);
  store.set('hist', hist);
  countArtist(t);
  if (view === 'songs') render();
}
function songCard(s){
  const info = el('div', {className:'info'}, el('b', {textContent:s.t}),
    el('small', {textContent:`${s.station} · ${new Date(s.at).toLocaleString('fr-FR', {dateStyle:'short', timeStyle:'short'})}`}));
  const find = button({innerHTML:ico('search'), title:'Ouvrir dans…'}, () => songMenu(s.t));
  const heart = button({innerHTML:ico('heart'), title:liked(s.t) ? 'Ne plus aimer' : 'Aimer', className:liked(s.t) ? 'on' : ''}, () => like(s.t, s.station));
  return el('li', {}, info, find, heart);
}

function render(){
  const radios = view === 'sel' || view === 'res', songs = view === 'songs';
  text('pageTitle', TITLES[view]);
  $('search').hidden = $('chips').hidden = !radios;
  $('home').hidden = $('selTitle').hidden = view !== 'sel';
  $('segSongs').hidden = !songs;
  $('settings').hidden = view !== 'set';
  $('list').hidden = view === 'set';
  if (view !== 'sel') $('add').hidden = true;
  $('clear').hidden = !songs || onlyLiked || !hist.length;
  for (const [id, on] of Object.entries({tabAll:!onlyLiked, tabLike:onlyLiked,
      navRadios:radios, navSongs:songs, navSet:view === 'set'}))
    $(id).classList.toggle('on', on);
  renderChips(); renderTiles();
  if (view !== 'set') {
    const items = {sel:PRESETS, res:results, songs:songs ? (onlyLiked ? likes : allSongs()) : []}[view];
    const empty = {sel:'', res:'Aucune radio trouvée.',
      songs:onlyLiked ? 'Aucun titre aimé : touche le cœur pendant un morceau.' : 'Aucun titre entendu pour l’instant.'};
    message(items.length ? '' : empty[view]);
    const cards = items.map(songs ? songCard : stationCard);
    if (view === 'sel') cards.splice(PRESETS.findIndex(s => s.intl), 0, el('li', {className:'sep', textContent:'International'}));
    $('list').replaceChildren(...cards);
  }
  paint();
}

function renderChips(){
  $('chips').replaceChildren(...['Tout', ...Object.keys(GENRES)].map(name => {
    const on = name === 'Tout' ? view === 'sel' : view === 'res' && genre === name;
    return button({textContent:name, className:on ? 'on' : ''}, () => {
      clearTimeout(typing); $('q').value = '';
      if (name === 'Tout') { genre = ''; go('sel'); } else { genre = name; search(); }
    });
  }));
}
// accueil : favoris puis radios récentes, en grandes tuiles
function renderTiles(){
  const isFav = s => favs.some(f => f.stationuuid === s.stationuuid);
  $('tiles').replaceChildren(...[...favs, ...recents.filter(s => !isFav(s))].map(s => {
    const tile = button({className:'tile'}, () => play(s));
    longPress(tile, () => menu(s));
    tile.append(picture(logoOf(s), s.name), el('span', {textContent:s.name}));
    if (isFav(s)) tile.insertAdjacentHTML('beforeend', ico('star', 'mark'));
    tile.dataset.id = s.stationuuid;
    return tile;
  }), button({className:'tile addTile', innerHTML:'<span class="ph">+</span><span>Ajouter</span>'},
    () => { $('add').hidden = !$('add').hidden; if (!$('add').hidden) $('addName').focus(); }));
}

async function search(){
  const request = ++searchRequest;
  view = 'res'; results = []; render(); message('Recherche…');
  const extra = {limit:80};
  if ($('country').value) extra.countrycode = $('country').value;
  const term = $('q').value.trim();
  const ask = more => api('/json/stations/search?' + query({...extra, ...more}));
  try {
    // le texte saisi est cherché dans les noms et dans les genres
    // sans texte ni genre : les radios les plus écoutées du pays choisi
    const found = genre ? await ask({tag:GENRES[genre]})
      : !term ? await ask({})
      : (await Promise.all([ask({name:term}), ask({tag:term.toLowerCase()})])).flat()
          .filter((s, i, all) => all.findIndex(o => o.stationuuid === s.stationuuid) === i);
    if (request !== searchRequest) return;   // une recherche plus récente est partie
    results = found.filter(s => valid(s) && s.url_resolved.startsWith('https://'));
    if (view === 'res') render();
  } catch {
    if (request === searchRequest && view === 'res') message('Annuaire injoignable, réessaie dans un instant.');
  }
}

function go(next){
  if (next === 'set') { checkUpdate(); showStats(); showLog(); }
  view = next; message(''); scrollTo(0, 0); render();
}

/* lecteurs : barre, plein écran, mode voiture */
function paint(){
  const station = onAir() ?? last;
  document.body.classList.toggle('on-air', playing());
  for (const li of $('list').children)
    li.classList.toggle('playing', !!main.station && li.dataset.id === main.station.stationuuid);
  text('now', station?.name ?? 'Choisis une radio');
  text('song', song); text('status', status);
  text('pub', ad ? 'Revenir' : 'Pub !');
  $('love').disabled = !song;
  $('love').classList.toggle('liked', !!song && liked(song));
  // le bouton Pub n'apparaît que sur une radio qui diffuse de la publicité
  const noAds = !ad && !(main.station ?? last ? hasAds(main.station ?? last) : false);
  $('pub').hidden = $('fPub').hidden = $('carPub').hidden = noAds;
  for (const tile of $('tiles').children)
    tile.classList.toggle('playing', !!main.station && tile.dataset.id === main.station.stationuuid);
  if (!$('full').hidden) paintFull(station);
  if (!$('car').hidden) paintCar(station);
}

function paintFull(station){
  const key = `${station?.stationuuid}|${songArt || logoOf(station)}`;
  if ($('art').dataset.id !== key) {
    const name = station?.name ?? 'Radio';
    $('art').replaceChildren(songArt ? picture(songArt, name, 'jacket') : picture(logoOf(station), name));
    $('art').dataset.id = key;
    const src = songArt || logoOf(station);
    $('backdrop').style.backgroundImage = src.startsWith('https://') ? `url(${JSON.stringify(src)})` : '';
    $('full').style.setProperty('--h', $('art').querySelector('.ph')?.style.getPropertyValue('--h')
      || badge(name).style.getPropertyValue('--h'));
  }
  text('fName', station?.name ?? 'Choisis une radio');
  text('fSong', song); text('fStatus', status);
  text('fData', session ? `Session : environ ${size(session)}` : '');
  text('fPubText', ad ? 'Revenir' : 'Pub !');
  text('fSleepText', $('left').textContent || 'Minuterie');
  $('fLove').disabled = !song;
  $('fLove').classList.toggle('liked', !!song && liked(song));
}

let carKey = '';
function paintCar(station){
  text('carName', station?.name ?? 'Choisis une radio');
  text('carSong', song);
  text('carPub', ad ? 'Revenir' : 'Pub !');
  // les boutons ne sont reconstruits que s'ils changent, pour ne pas perdre un toucher
  const list = favs.length ? favs : PRESETS.slice(0, 6);
  const key = list.map(s => s.stationuuid).join() + '|' + main.station?.stationuuid;
  if (key === carKey) return;
  carKey = key;
  $('carList').replaceChildren(...list.map(s => button(
    {textContent:s.name, className:s.stationuuid === main.station?.stationuuid ? 'on' : ''}, () => play(s))));
}

/* menu d'une radio */
let sheetPressed = false;
$('sheet').addEventListener('pointerdown', () => { sheetPressed = true; });
$('sheet').addEventListener('click', e => { if (!sheetPressed && e.detail) e.stopPropagation(); }, true);
function menu(s){
  const same = f => f.stationuuid === s.stationuuid;
  const isRefuge = !!refuge && same(refuge), i = favs.findIndex(same);
  const item = (id, show, action) => {
    $(id).hidden = !show;
    $(id).onclick = () => { closeLayer('sheet'); action(); };
  };
  text('sheetName', s.name);
  item('sheetPlay', true, () => play(s));
  text('sheetRef', isRefuge ? 'Ne plus utiliser comme refuge' : 'Refuge pendant les pubs');
  item('sheetRef', true, () => { refuge = isRefuge ? null : slim(s); store.set('refuge', refuge); render(); });
  text('sheetFav', i < 0 ? 'Ajouter aux favoris' : 'Retirer des favoris');
  item('sheetFav', true, () => toggleFav(s));
  item('sheetUp', view === 'sel' && i > 0, () => move(s, -1));
  item('sheetDown', view === 'sel' && i >= 0 && i < favs.length - 1, () => move(s, 1));
  item('sheetForget', view === 'sel' && i < 0 && recents.some(same),
    () => { recents = recents.filter(f => !same(f)); store.set('recents', recents); render(); });
  sheetPressed = false;
  openLayer('sheet');
}

const SERVICES = {'YouTube':'https://www.youtube.com/results?search_query=', 'YouTube Music':'https://music.youtube.com/search?q=',
  'Spotify':'https://open.spotify.com/search/', 'Deezer':'https://www.deezer.com/search/'};
function songMenu(title){
  text('songName', title);
  $('services').replaceChildren(...Object.entries(SERVICES).map(([name, url]) => el('a', {textContent:name,
    href:url + encodeURIComponent(title), target:'_blank', rel:'noopener', onclick:() => setTimeout(() => closeLayer('songSheet'))})));
  openLayer('songSheet');
}
$('songSheet').onclick = e => { if (e.target === $('songSheet') || e.target.id === 'songClose') closeLayer('songSheet'); };

/* fenêtres par-dessus : le bouton « retour » du téléphone les ferme */
const layers = [];
let ignoreBack = 0;
function hideLayer(id){
  $(id).hidden = true;
  if (id === 'car') wakeLock?.release().catch(() => {});
}
function openLayer(id){
  if (!$(id).hidden) return;
  $(id).hidden = false; layers.push(id); history.pushState(null, '');
}
function closeLayer(id){
  if (!layers.includes(id)) return;
  layers.splice(layers.indexOf(id), 1); hideLayer(id);
  ignoreBack++; history.back();
}
addEventListener('popstate', () => {
  if (ignoreBack) return ignoreBack--;
  const id = layers.pop();
  if (id) hideLayer(id);
});

/* gestes */
function longPress(node, action){
  let timer = 0, x = 0, y = 0, done = false;
  const cancel = () => clearTimeout(timer);
  const fire = () => { cancel(); if (!done) { done = true; action(); } };
  node.addEventListener('pointerdown', e => { done = false; x = e.clientX; y = e.clientY; timer = setTimeout(fire, 500); });
  node.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) cancel(); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(type, cancel);
  node.addEventListener('contextmenu', e => { e.preventDefault(); fire(); });
  node.addEventListener('click', e => { if (done) { e.stopImmediatePropagation(); e.preventDefault(); done = false; } }, true);
}
function swipe(node, moves){
  let start = null, swiped = false;
  node.addEventListener('pointerdown', e => {
    start = {x:e.clientX, y:e.clientY, top:node.scrollTop}; swiped = false;
    addEventListener('pointerup', end, {once:true});
  });
  node.addEventListener('pointercancel', () => { start = null; });
  function end(e){
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    const way = Math.abs(dx) > Math.abs(dy) ? (Math.abs(dx) > 60 && (dx < 0 ? 'left' : 'right'))
      : (Math.abs(dy) > 45 && (dy < 0 ? 'up' : 'down'));
    const action = way && moves[way];
    if (action && !(way === 'down' && start.top > 0)) { swiped = true; action(); }
    start = null;
  }
  node.addEventListener('click', e => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);
}

/* réglages */
const size = mb => mb >= 1000 ? (mb / 1000).toFixed(2).replace('.', ',') + ' Go'
  : (mb && mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)) + ' Mo';
function showUsage(){
  const month = today().slice(0, 7);
  text('dataSession', size(session));
  text('dataDay', size(usage[today()] || 0));
  text('dataMonth', size(Object.entries(usage).reduce((t, [d, mb]) => d.startsWith(month) ? t + mb : t, 0)));
  if (!$('full').hidden) paint();
}

/* alerte : une seule fois par mois et par seuil */
function checkCap(){
  const cap = +$('cap').value, month = today().slice(0, 7);
  const used = Object.entries(usage).reduce((t, [d, mb]) => d.startsWith(month) ? t + mb : t, 0);
  if (!cap || used < cap || store.get('alerted', '') === `${month}/${cap}`) return;
  store.set('alerted', `${month}/${cap}`);
  toast(`Plus de ${size(cap)} écoutés ce mois-ci`);
}
const toast = value => { $('toast').textContent = value; $('toast').hidden = false; };
const duration = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}` : `${Math.max(1, Math.round(s / 60))} min`;
function showStats(){
  for (const [id, data, format] of [['topRadios', stats.radios, duration], ['topArtists', stats.artists, n => `${n} fois`]]) {
    const top = Object.entries(data).sort((a, b) => b[1] - a[1]).slice(0, 5);
    $(id).replaceChildren(...(top.length ? top.map(([name, v]) => el('div', {className:'line'}, el('span', {textContent:name}), el('b', {textContent:format(v)})))
      : [el('div', {className:'line', textContent:'Rien pour l’instant'})]));
  }
}

/* journal : le plus récent en haut */
const report = () => [`Webradio ${document.querySelector('.version').textContent}`, navigator.userAgent,
  matchMedia('(display-mode: standalone)').matches ? 'Appli installée' : 'Dans le navigateur', ...[...journal].reverse()].join('\n');
function showLog(){ text('journal', journal.length ? [...journal].reverse().join('\n') : 'Rien pour l’instant'); }
async function copyLog(){
  try { await navigator.clipboard.writeText(report()); toast('Journal copié : colle-le dans la conversation'); }
  catch {   // presse-papiers refusé : on sélectionne le texte à la main
    $('journal').textContent = report(); getSelection().selectAllChildren($('journal'));
    toast('Copie impossible : le texte est sélectionné, copie-le');
  }
}

/* sauvegarde : un fichier avec tout ce qui est à toi */
const SAVED = ['favs','recents','refuge','last','fixes','likes','hist','usage','stats','accent','theme','textsize','delay','preroll','eco','cap'];
async function backup(){
  const data = Object.fromEntries(SAVED.map(k => [k, store.get(k, undefined)]).filter(([, v]) => v !== undefined));
  const file = new File([JSON.stringify({app:'webradio', data})], `webradio-${today()}.json`, {type:'application/json'});
  // sur téléphone : menu de partage ; sinon : téléchargement
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files:[file]})) {
    try { return await navigator.share({files:[file]}); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const link = el('a', {href:URL.createObjectURL(file), download:file.name});
  link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
async function restore(){
  const file = $('restoreFile').files[0];
  $('restoreFile').value = '';
  if (!file) return;
  let saved;
  try { saved = JSON.parse(await file.text()); } catch {}
  if (saved?.app !== 'webradio' || !Array.isArray(saved.data?.favs ?? [])) return toast('Ce fichier n’est pas une sauvegarde de l’appli');
  if (!confirm('Remplacer tes favoris, titres et réglages par ceux du fichier ?')) return;
  for (const k of SAVED) if (k in saved.data) store.set(k, saved.data[k]);
  location.reload();
}

let accent = store.get('accent', 'Orange');
function applyTheme(){
  const mode = $('theme').value;
  if (mode === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
  document.documentElement.style.setProperty('--acc', ACCENTS[accent] ?? ACCENTS.Orange);
  $('accents').replaceChildren(...Object.entries(ACCENTS).map(([name, color]) => {
    const b = button({title:name, ariaLabel:name, className:name === accent ? 'on' : ''},
      () => { accent = name; store.set('accent', name); applyTheme(); });
    b.style.background = color;
    return b;
  }));
}

// le bouton n'apparaît que si le sw.js en ligne annonce une autre version que celle affichée
async function checkUpdate(){
  try {
    const r = await fetch('sw.js', {cache:'no-store'});
    const online = r.ok && (await r.text()).match(/webradio-v([\d.]+)/)?.[1];
    if (online) $('upgradeBox').hidden = document.querySelector('.version').textContent === `Version ${online}`;
  } catch {}   // hors ligne : on laisse tel quel
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });

// retélécharge tous les fichiers sans passer par le cache, puis recharge
async function upgrade(){
  const b = $('upgrade');
  b.disabled = true; b.textContent = 'Mise à jour…';
  const fresh = async f => { const r = await fetch(f, {cache:'reload'}); if (!r.ok) throw new Error(f); return r; };
  try {
    const code = await (await fresh('sw.js')).text();   // la liste à jour vient du nouveau sw.js
    const files = code.match(/const FILES = \[(.*?)\]/s)[1].match(/[^'", \n]+/g);
    await Promise.all(files.map(fresh));
    await (await navigator.serviceWorker?.getRegistration())?.update();
    location.reload();
  } catch {
    b.disabled = false; b.textContent = 'Mettre à jour l’appli';
    message('Mise à jour impossible : vérifie le réseau.');
  }
}

function addManual(e){
  e.preventDefault();
  const name = $('addName').value.trim(), url = $('addUrl').value.trim();
  if (!url.startsWith('https://')) return message('L’adresse doit commencer par https://');
  if (/\.(m3u|pls)(\?|$)/i.test(url)) return message('C’est une liste de lecture : ouvre-la et copie l’adresse du flux qu’elle contient.');
  if (!name) return message('Donne un nom à la radio.');
  favs = [...favs, {stationuuid:'m-' + Date.now(), name, url_resolved:url, tags:'ajout manuel', favicon:'',
    hls:/\.m3u8(\?|$)/i.test(url) ? 1 : 0}];
  store.set('favs', favs); e.target.reset(); render();
}

async function cast(){
  const a = main.audio;
  if (!main.station) return setStatus('Lance d’abord une radio.');
  if (a.webkitShowPlaybackTargetPicker) return a.webkitShowPlaybackTargetPicker();
  try { await a.remote.prompt(); }
  catch { setStatus('Aucune enceinte disponible depuis ce navigateur.'); }
}

let wakeLock = null;
async function keepAwake(){ try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {} }

/* branchements */
document.querySelectorAll('[data-ico]').forEach(e => e.insertAdjacentHTML('afterbegin', ico(e.dataset.ico)));
for (const id of ['toggle', 'fPlay', 'carPlay']) $(id).innerHTML = ico('play', 'i-play') + ico('pause', 'i-pause');

function openFull(){ openLayer('full'); $('art').dataset.id = ''; paint(); }
const clicks = {
  toggle, fPlay:toggle, carPlay:toggle, pub:pubButton, fPub:pubButton, carPub:pubButton,
  prev:() => zap(-1), carPrev:() => zap(-1), next:() => zap(1), carNext:() => zap(1), cast,
  love:() => song && like(song, onAir().name), fLove:() => song && like(song, onAir().name),
  navRadios:() => { $('q').value = genre = ''; go('sel'); },
  filter:() => { $('country').hidden = !$('country').hidden; }, navSongs:() => go('songs'), navSet:() => go('set'),
  tabAll:() => { onlyLiked = false; render(); }, tabLike:() => { onlyLiked = true; render(); },
  clear:() => { hist = []; store.set('hist', hist); render(); },
  upgrade, backup, restore:() => $('restoreFile').click(),
  resetStats:() => { stats = {radios:{}, artists:{}}; store.set('stats', stats); showStats(); },
  copyLog, clearLog:() => { journal = []; store.set('journal', journal); showLog(); },
  toast:() => { $('toast').hidden = true; },
  openFull, fClose:() => closeLayer('full'),
  fSleep:() => { const steps = [0, 15, 30, 60]; setSleep(steps[(steps.indexOf(+$('sleep').value) + 1) % steps.length]); paint(); },
  carOpen:() => { openLayer('car'); carKey = ''; paint(); keepAwake(); },
  carClose:() => closeLayer('car')
};
for (const [id, action] of Object.entries(clicks)) $(id).onclick = () => action();
$('sheet').onclick = e => { if (e.target === $('sheet') || e.target.id === 'sheetClose') closeLayer('sheet'); };
swipe(document.querySelector('.main'), {up:openFull, left:() => zap(1), right:() => zap(-1)});
swipe($('full'), {down:() => closeLayer('full')});
function typed(){
  clearTimeout(typing);
  genre = '';
  if ($('q').value.trim()) search();
  else { searchRequest++; go('sel'); }
}
$('q').oninput = () => { clearTimeout(typing); typing = setTimeout(typed, 400); };
$('search').onsubmit = e => { e.preventDefault(); $('q').blur(); typed(); };
$('country').onchange = () => { if (view === 'sel' || view === 'res') search(); };
$('add').onsubmit = addManual;
$('vol').oninput = () => { main.audio.volume = aux.audio.volume = volume(); };
$('sleep').onchange = () => setSleep(+$('sleep').value);
for (const id of ['delay', 'preroll']) {
  $(id).value = store.get(id, $(id).value);
  $(id).onchange = () => store.set(id, $(id).value);
}
const applySize = () => { document.documentElement.style.fontSize = $('textsize').value + '%'; };
$('textsize').value = store.get('textsize', '100');
$('textsize').onchange = () => { store.set('textsize', $('textsize').value); applySize(); };
applySize();
$('restoreFile').onchange = restore;
$('cap').value = store.get('cap', '0');
$('cap').onchange = () => { store.set('cap', $('cap').value); checkCap(); };
$('eco').value = store.get('eco', 'off');
$('eco').onchange = () => {
  store.set('eco', $('eco').value); eco = $('eco').value === 'on'; noLow.clear();
  if (main.station && playing() && !auxRole) load(main, main.station, false);
};
$('theme').value = store.get('theme', 'auto');
$('theme').onchange = () => { store.set('theme', $('theme').value); applyTheme(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('car').hidden) keepAwake(); });
new ResizeObserver(() => document.body.style.paddingBottom = $('player').offsetHeight + 16 + 'px').observe($('player'));

applyTheme(); showUsage(); render(); loadLogos();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
checkUpdate();
// Safari ignore user-scalable=no : on bloque aussi le geste de pincement
document.addEventListener('gesturestart', e => e.preventDefault());
