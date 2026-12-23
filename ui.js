// Affichage et interactions
'use strict';
let view = favs.length ? 'fav' : 'sel';
let results = [], genre = '', sorting = false, searchRequest = 0;
let likes = store.get('likes', []), hist = store.get('hist', []);
const TITLES = {sel:'Radios', res:'Radios', fav:'Favoris', like:'Titres', hist:'Titres', set:'Réglages'};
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
function move(i, d){
  const j = i + d;
  if (j < 0 || j >= favs.length) return;
  [favs[i], favs[j]] = [favs[j], favs[i]];
  store.set('favs', favs); render();
}

function stationCard(s, i){
  const details = [s.tags?.split(',').slice(0, 3).join(', '), s.codec, s.bitrate ? s.bitrate + ' kb/s' : ''].filter(Boolean).join(' · ');
  const info = button({className:'info'}, () => play(s));
  info.append(el('b', {textContent:s.name}),
    el('small', {textContent:(refuge?.stationuuid === s.stationuuid ? 'Refuge · ' : '') + details}));
  const actions = view === 'fav' && sorting
    ? [button({innerHTML:ico('up'), title:'Monter'}, () => move(i, -1)),
       button({innerHTML:ico('down'), title:'Descendre'}, () => move(i, 1))]
    : [button({innerHTML:ico('star'), title:'Favori', className:favs.some(f => f.stationuuid === s.stationuuid) ? 'on' : ''}, () => toggleFav(s)),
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
  if (view === 'hist') render();
}
function songCard(s){
  const info = el('div', {className:'info'}, el('b', {textContent:s.t}),
    el('small', {textContent:`${s.station} · ${new Date(s.at).toLocaleString('fr-FR', {dateStyle:'short', timeStyle:'short'})}`}));
  const find = el('a', {innerHTML:ico('search'), title:'Chercher sur YouTube', target:'_blank', rel:'noopener',
    href:'https://www.youtube.com/results?search_query=' + encodeURIComponent(s.t)});
  const action = view === 'like'
    ? button({innerHTML:ico('trash'), title:'Retirer de la liste'}, () => like(s.t))
    : button({innerHTML:ico('heart'), title:'Aimer', className:liked(s.t) ? 'on' : ''}, () => like(s.t, s.station));
  return el('li', {}, info, find, action);
}

function render(){
  const radios = view === 'sel' || view === 'res', songs = view === 'like' || view === 'hist';
  text('pageTitle', TITLES[view]);
  $('search').hidden = $('segRadios').hidden = $('chips').hidden = !radios;
  $('segSongs').hidden = !songs;
  $('settings').hidden = view !== 'set';
  $('list').hidden = view === 'set';
  $('add').hidden = view !== 'fav';
  $('sort').hidden = view !== 'fav' || favs.length < 2;
  $('sort').textContent = sorting ? 'Terminé' : 'Changer l’ordre';
  $('clear').hidden = view !== 'hist' || !hist.length;
  for (const [id, on] of Object.entries({tabSel:view === 'sel', tabRes:view === 'res', tabLike:view === 'like',
      tabHist:view === 'hist', navRadios:radios, tabFav:view === 'fav', navSongs:songs, navSet:view === 'set'}))
    $(id).classList.toggle('on', on);
  renderChips(); renderRecents();
  if (view !== 'set') {
    const items = {sel:PRESETS, res:results, fav:favs, like:likes, hist}[view];
    const empty = {sel:'', res:'Aucune radio trouvée.', fav:'Aucun favori : touche l’étoile à côté d’une radio.',
      like:'Aucun titre : touche le cœur pendant un morceau.', hist:'Aucun titre entendu pour l’instant.'};
    message(items.length ? '' : empty[view]);
    $('list').replaceChildren(...items.map(songs ? songCard : stationCard));
  }
  paint();
}

function renderChips(){
  $('chips').replaceChildren(...['Tout', ...Object.keys(GENRES)].map(name => {
    const on = name === 'Tout' ? view === 'sel' : view === 'res' && genre === name;
    return button({textContent:name, className:on ? 'on' : ''}, () => {
      genre = name; $('q').value = ''; $('tag').value = GENRES[name] ?? '';
      if (name === 'Tout') go('sel'); else search();
    });
  }));
}
function renderRecents(){
  $('recent').hidden = view !== 'sel' || !recents.length;
  $('recentList').replaceChildren(...recents.map(s => {
    const node = button({}, () => play(s));
    node.append(picture(logoOf(s), s.name), s.name);
    return node;
  }));
}

async function search(){
  const request = ++searchRequest;
  view = 'res'; results = []; render(); message('Recherche…');
  const extra = {limit:80};
  if ($('q').value.trim()) extra.name = $('q').value.trim();
  if ($('tag').value.trim()) extra.tag = $('tag').value.trim().toLowerCase();
  if ($('country').value) extra.countrycode = $('country').value;
  try {
    const found = await api('/json/stations/search?' + query(extra));
    if (request !== searchRequest) return;   // une recherche plus récente est partie
    results = found.filter(s => valid(s) && s.url_resolved.startsWith('https://'));
    if (view === 'res') render();
  } catch {
    if (request === searchRequest && view === 'res') message('Annuaire injoignable, réessaie dans un instant.');
  }
}

function go(next){
  view = next; sorting = false; message(''); scrollTo(0, 0); render();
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
  if (!$('full').hidden) paintFull(station);
  if (!$('car').hidden) paintCar(station);
}

function paintFull(station){
  const key = `${station?.stationuuid}|${songArt || logoOf(station)}`;
  if ($('art').dataset.id !== key) {
    const name = station?.name ?? 'Radio';
    $('art').replaceChildren(songArt ? picture(songArt, name, 'jacket') : picture(logoOf(station), name));
    $('art').dataset.id = key;
  }
  text('fName', station?.name ?? 'Choisis une radio');
  text('fSong', song); text('fStatus', status);
  text('fData', session ? `Session : environ ${size(session)}` : '');
  text('fPubText', ad ? 'Revenir' : 'Pub !');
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
function menu(s){
  const isRefuge = refuge?.stationuuid === s.stationuuid;
  text('sheetName', s.name);
  $('sheetPlay').onclick = () => { $('sheet').hidden = true; play(s); };
  text('sheetRef', isRefuge ? 'Ne plus utiliser comme refuge' : 'Refuge pendant les pubs');
  $('sheetRef').onclick = () => {
    refuge = isRefuge ? null : slim(s); store.set('refuge', refuge); $('sheet').hidden = true; render();
  };
  $('sheet').hidden = false;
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

// vrai si le flux envoie réellement des données audio
const works = url => new Promise(done => {
  const a = new Audio();
  const end = ok => { clearTimeout(t); a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); a.load(); done(ok); };
  const t = setTimeout(end, 7000, false);
  a.preload = 'metadata'; a.muted = true;
  a.onloadedmetadata = () => end(true); a.onerror = () => end(false);
  a.src = url; a.load();
});

async function checkAddresses(){
  $('maj').disabled = true;
  const all = [...new Map([...PRESETS, ...favs].map(s => [s.stationuuid, s])).values()];
  let done = 0, fixed = 0; const dead = [];
  for (const s of all) {
    message(`Vérification ${++done}/${all.length} : ${s.name}…`);
    if (hlsOf(s) || await works(urlOf(s))) continue;
    let found = null;
    try {
      for (const c of [s, ...(await candidates(s)).slice(0, 3)])
        if (c.url_resolved !== urlOf(s) && await works(c.url_resolved)) { found = c.url_resolved; break; }
    } catch {}
    if (found) { saveFix(s, found); fixed++; } else dead.push(s.name);
  }
  message(`${fixed} adresse(s) réparée(s).` + (dead.length ? ` Sans réponse : ${dead.join(', ')}.` : ''));
  $('maj').disabled = false;
}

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

const clicks = {
  toggle, fPlay:toggle, carPlay:toggle, pub:pubButton, fPub:pubButton, carPub:pubButton,
  prev:() => zap(-1), carPrev:() => zap(-1), next:() => zap(1), carNext:() => zap(1), cast,
  love:() => song && like(song, onAir().name), fLove:() => song && like(song, onAir().name),
  navRadios:() => go('sel'), tabFav:() => go('fav'), navSongs:() => go('like'), navSet:() => go('set'),
  tabSel:() => go('sel'), tabRes:() => results.length ? go('res') : search(),
  tabLike:() => go('like'), tabHist:() => go('hist'),
  sort:() => { sorting = !sorting; render(); },
  clear:() => { hist = []; store.set('hist', hist); render(); },
  maj:checkAddresses, upgrade,
  openFull:() => { $('full').hidden = false; $('art').dataset.id = ''; paint(); },
  fClose:() => { $('full').hidden = true; },
  carOpen:() => { $('car').hidden = false; carKey = ''; paint(); keepAwake(); },
  carClose:() => { $('car').hidden = true; wakeLock?.release().catch(() => {}); }
};
for (const [id, action] of Object.entries(clicks)) $(id).onclick = () => action();
$('sheet').onclick = e => { if (e.target === $('sheet') || e.target.id === 'sheetClose') $('sheet').hidden = true; };
$('search').onsubmit = e => { e.preventDefault(); genre = ''; search(); };
$('add').onsubmit = addManual;
$('vol').oninput = () => { main.audio.volume = aux.audio.volume = volume(); };
$('sleep').onchange = () => setSleep(+$('sleep').value);
for (const id of ['delay', 'preroll']) {
  $(id).value = store.get(id, $(id).value);
  $(id).onchange = () => store.set(id, $(id).value);
}
$('theme').value = store.get('theme', 'auto');
$('theme').onchange = () => { store.set('theme', $('theme').value); applyTheme(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('car').hidden) keepAwake(); });
new ResizeObserver(() => document.body.style.paddingBottom = $('player').offsetHeight + 16 + 'px').observe($('player'));

applyTheme(); showUsage(); render(); loadLogos();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
