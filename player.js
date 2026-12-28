// Lecture : deux lecteurs permanents, pubs, reconnexion, minuterie, données
'use strict';
const slot = () => ({audio:new Audio(), station:null, hls:null});
let main = slot();        // la radio choisie
let aux = slot();         // radio refuge pendant une pub, ou radio en chargement
let auxRole = null;       // null | 'cover' | 'pending'
let ad = 0;               // échéance du retour après une pub (0 : pas de pub)
let pendingAt = 0;        // échéance de bascule vers la radio en chargement
let wanted = false;       // l'utilisateur veut entendre la radio
let status = last ? 'Appuie sur lecture pour reprendre' : '';
let tries = 0, stuck = 0, lastTime = -1, nextTry = 0;
let sleepAt = 0;
let cutAt = 0;             // heure d'une coupure venue du téléphone (appel, autre appli)

const volume = () => +$('vol').value;
const onAir = () => (auxRole === 'cover' ? aux : main).station;
const playing = () => !!main.station && !main.audio.paused;
function setStatus(text){ status = text; paint(); }

function stop(p){
  p.audio.pause();
  p.hls?.destroy(); p.hls = null;
  if (p.audio.getAttribute('src')) { p.audio.removeAttribute('src'); p.audio.load(); }
  p.station = null;
}

function start(p){
  p.audio.play().catch(e => {
    if (e.name !== 'AbortError') log(`Lecture refusée (${e.name})`);
    if (p === main && e.name === 'NotAllowedError') setStatus('Appuie sur lecture');
  });
}

function load(p, station, muted){
  stop(p);
  const url = urlOf(station);
  p.station = station;
  p.audio.muted = muted; p.audio.volume = volume();
  if (hlsOf(station) && !p.audio.canPlayType('application/vnd.apple.mpegurl') && window.Hls?.isSupported()) {
    p.hls = new Hls(); p.hls.loadSource(url); p.hls.attachMedia(p.audio);
  } else p.audio.src = url;
  start(p);
}

function resetWatch(){ tries = 0; stuck = 0; lastTime = -1; nextTry = 0; tried.clear(); swap = null; }

function cancelAux(){
  stop(aux); auxRole = null; ad = 0; pendingAt = 0;
  main.audio.muted = false;
}

function remember(station){
  last = slim(station); store.set('last', last);
  recents = [last, ...recents.filter(s => s.stationuuid !== station.stationuuid)].slice(0, 6);
  store.set('recents', recents);
  if (!/^[pm]-/.test(station.stationuuid))
    api('/json/url/' + station.stationuuid).catch(() => {});   // compte l'écoute dans l'annuaire
}

// direct : sans masquage de la pub de démarrage (suivant/précédent, écran verrouillé)
function play(station, {direct = false} = {}){
  if (playing() && !auxRole && main.station.stationuuid === station.stationuuid) return;
  cancelAux();
  log(`Lecture : ${station.name}`);
  wanted = true; resetWatch(); remember(station);
  const wait = direct ? 0 : +$('preroll').value;
  if (wait && playing()) {
    auxRole = 'pending'; pendingAt = Date.now() + wait * 1000;
    load(aux, station, true);
    setStatus(`${station.name} arrive dans ${wait} s…`);
  } else {
    load(main, station, false);
    status = 'Connexion…';
    songChanged();
  }
  render();
}

function promote(){
  [main, aux] = [aux, main];
  stop(aux); auxRole = null; pendingAt = 0;
  main.audio.muted = false;
  resetWatch(); status = '';
  songChanged(); render();
}

function pause(){
  log('Pause demandée');
  wanted = false; cancelAux(); main.audio.pause();
  setStatus('En pause');
}

function toggle(){
  if (!main.station) return last && play(last);
  if (auxRole || ad) { cancelAux(); setStatus(''); return songChanged(); }
  if (main.audio.paused) { wanted = true; resetWatch(); load(main, main.station, false); setStatus('Connexion…'); }
  else pause();
}

/* pub : la radio continue en silence, donc aucune nouvelle pub au retour */
function endAd(){
  if (!ad) return;
  cancelAux(); setStatus(''); songChanged();
}
function pubButton(){
  if (ad) return endAd();
  if (!main.station || auxRole || !playing()) return;
  const other = s => s && s.stationuuid !== main.station.stationuuid;
  const backup = [refuge, ...favs].find(other);
  log('Bouton Pub');
  main.audio.muted = true;
  ad = Date.now() + $('delay').value * 1000;
  if (backup) {
    auxRole = 'cover'; load(aux, backup, false);
    setStatus(`Pub en cours sur ${main.station.name}, retour automatique.`);
    songChanged();
  } else setStatus('Son coupé, retour automatique.');
}

function zap(dir){
  const list = favs.length > 1 ? favs : PRESETS;
  const current = (main.station ?? last)?.stationuuid;
  const i = list.findIndex(s => s.stationuuid === current);
  play(list[i < 0 ? 0 : (i + dir + list.length) % list.length], {direct:true});
}

/* reconnexion, puis autre adresse si la radio reste muette */
const tried = new Set();
let searching = false, swap = null;

function reconnect(){
  const station = main.station, muted = main.audio.muted;
  tries++; stuck = 0;
  if (tries >= 2) noLow.add(station.stationuuid);
  nextTry = Date.now() + Math.min(tries * 5000, 30000);
  load(main, station, muted);
  log(`Flux muet, reconnexion (essai ${tries}) : ${station.name}`);
  setStatus(`Reconnexion (essai ${tries})…`);
}

async function tryAlternative(){
  searching = true;
  const station = main.station;
  try {
    tried.add(urlOf(station));
    const list = [...await candidates(station), station];
    const next = list.map(c => c.url_resolved).find(u => u.startsWith('https://') && !tried.has(u));
    if (next && wanted && main.station === station && tries >= 2) {
      tried.add(next);
      swap = {station, url:next, before:fixes[station.stationuuid]};
      fixes[station.stationuuid] = {url:next};   // gardée seulement si elle joue
      reconnect();
      log(`Essai d’une autre adresse : ${station.name}`);
      setStatus('Flux muet : essai d’une autre adresse…');
    }
  } catch {}
  searching = false;
}

function watch(){
  if (!wanted || !main.station || auxRole === 'pending') return;
  const a = main.audio;
  const broken = a.error || a.ended || (!a.paused && a.currentTime === lastTime);
  const moving = !a.paused && a.currentTime !== lastTime && a.currentTime > 0;
  lastTime = a.currentTime;
  if (!broken) {
    stuck = 0;
    if (moving && tries) {
      if (swap?.station === main.station) saveFix(swap.station, swap.url);
      swap = null; tries = 0; setStatus('');
    }
    return;
  }
  if (++stuck < 3 || Date.now() < nextTry || !navigator.onLine || tries >= 20) return;
  if (swap) {   // l'adresse essayée ne marche pas : on l'oublie
    if (swap.before) fixes[swap.station.stationuuid] = swap.before;
    else delete fixes[swap.station.stationuuid];
  }
  if (tries >= 2 && !searching) tryAlternative();
  reconnect();
}

/* après un appel ou une autre interruption : relance du direct au retour dans l'appli.
   Pas en arrière-plan, pour ne pas couper le son d'une autre appli. */
function resume(){
  if (!cutAt || document.hidden) return;
  const recent = Date.now() - cutAt < 30 * 60000;
  cutAt = 0;
  if (!recent || !wanted || !main.station) return;
  if (main.audio.paused) log('Reprise après coupure');
  if (main.audio.paused) { resetWatch(); load(main, main.station, main.audio.muted); setStatus('Reprise…'); }
  if (auxRole === 'cover' && aux.audio.paused) load(aux, aux.station, false);
}

/* minuterie de sommeil */
function setSleep(minutes){
  sleepAt = minutes ? Date.now() + minutes * 60000 : 0;
  $('sleep').value = String(minutes);
  main.audio.volume = aux.audio.volume = volume();
  sleepTick();
}
function sleepTick(){
  let text = '';
  if (sleepAt) {
    const s = Math.round((sleepAt - Date.now()) / 1000);
    if (s <= 0) {
      setSleep(0);
      if (main.station) { pause(); setStatus('Arrêt par la minuterie'); }
      return;
    }
    // baisse progressive sur les 30 dernières secondes (ignorée par iOS)
    if (s <= 30) main.audio.volume = aux.audio.volume = volume() * s / 30;
    text = `Arrêt dans ${Math.ceil(s / 60)} min`;
  }
  if ($('left').textContent !== text) { $('left').textContent = text; paint(); }
}

/* consommation estimée d'après le débit et le temps d'écoute */
let usage = store.get('usage', {}), session = 0, lastTick = Date.now();
const kbps = s => eco && lowUrl(s) ? (lowUrl(s).includes('lofi') ? 32 : 64) : s.bitrate || +(urlOf(s).match(/(320|192|128|96|64|48|32)/)?.[1] ?? 128);
const today = () => new Date().toLocaleDateString('sv');   // AAAA-MM-JJ, heure locale
let stats = store.get('stats', {});
stats = {radios:{...stats?.radios}, artists:{...stats?.artists}};
function countArtist(title){
  const [artist, rest] = title.split(' – ');
  if (!rest) return;
  stats.artists[artist] = (stats.artists[artist] || 0) + 1;
  store.set('stats', stats);
}
function countData(){
  const now = Date.now(), seconds = Math.min((now - lastTick) / 1000, 60);
  lastTick = now;
  const heard = auxRole === 'cover' ? aux : main;
  if (heard.station && !heard.audio.paused && !heard.audio.error) {
    stats.radios[heard.station.name] = (stats.radios[heard.station.name] || 0) + seconds;
    store.set('stats', stats);
  }
  const mb = [main, aux].reduce((t, p) => p.station && !p.audio.paused && !p.audio.error ? t + kbps(p.station) * seconds / 8000 : t, 0);
  if (!mb) return;
  session += mb;
  usage[today()] = (usage[today()] || 0) + mb;
  usage = Object.fromEntries(Object.entries(usage).sort().slice(-62));
  store.set('usage', usage);
  showUsage();
  checkCap();
}

/* échéances : vérifiées chaque seconde et au retour à l'écran (minuteurs ralentis en arrière-plan) */
let beat = Date.now();
function deadlines(){
  const gap = Date.now() - beat;
  beat = Date.now();
  if (gap > 20000 && wanted) log(`Appli endormie par le téléphone pendant ${Math.round(gap / 1000)} s`);
  if (pendingAt && Date.now() >= pendingAt) promote();
  if (ad && Date.now() >= ad) endAd();
  sleepTick();
}

for (const p of [main, aux]) {
  const a = p.audio;
  a.setAttribute('x-webkit-airplay', 'allow');
  document.body.append(a);
  const mine = () => a === main.audio;
  a.addEventListener('playing', () => { if (p === (auxRole === 'cover' ? aux : main)) cutAt = 0;
    if (mine() && !tries && ['Connexion…', 'En pause', 'Interrompue', 'Reprise…'].includes(status)) status = '';
    paint();
  });
  a.addEventListener('pause', () => {
    // coupure non demandée : ni pause volontaire, ni fin ou erreur de flux
    if (wanted && p === (auxRole === 'cover' ? aux : main) && p.station && a.paused && !a.ended && !a.error) {
      cutAt = Date.now(); status = 'Interrompue';
      log('Coupure par le téléphone');
    }
    paint();
  });
  a.addEventListener('error', () => { if (a.getAttribute('src') && mine()) log(`Flux illisible (code ${a.error?.code}) : ${main.station?.name}`);
    if (a.getAttribute('src') && mine()) setStatus(`Flux illisible : ${main.station?.name}`); });
  a.addEventListener('timeupdate', () => { if (ad && Date.now() >= ad) endAd(); });
}
setInterval(deadlines, 1000);
setInterval(watch, 3000);
setInterval(countData, 5000);
addEventListener('online', () => { log('Réseau revenu'); tries = 0; nextTry = 0; });
addEventListener('offline', () => log('Réseau perdu'));
document.addEventListener('visibilitychange', () => {
  if (wanted) log(document.hidden ? 'Écran éteint ou appli quittée' : `Retour dans l’appli (${playing() ? 'le son joue' : 'son arrêté'})`);
  if (!document.hidden) { deadlines(); resume(); }
});
addEventListener('focus', resume);
addEventListener('pageshow', resume);
