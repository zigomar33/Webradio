// Titre en cours, pochette, commandes de l'écran verrouillé, logos de la sélection
'use strict';
let song = '', songArt = '', songRequest = 0;

const LIVEMETA = {franceinter:1, franceinfo:2, francemusique:4, franceculture:5, fip:7, fiprock:64, fipjazz:65, fipgroove:66};
const getJson = async url => (await fetch(url, {cache:'no-store', signal:AbortSignal.timeout(8000)})).json();
const join = (...parts) => parts.filter(Boolean).join(' – ');

async function readTitle(url){
  const id = url.match(/radiofrance\.fr\/(\w+?)-(?:midfi|hifi|lofi)/)?.[1];
  if (LIVEMETA[id]) {
    const now = Date.now() / 1000;
    const steps = Object.values((await getJson('https://api.radiofrance.fr/livemeta/pull/' + LIVEMETA[id])).steps)
      .filter(s => s.start <= now && s.end > now);
    const s = steps.find(s => s.embedType === 'song') || steps.at(-1);
    return s ? {text:join(s.authors || s.highlightedArtists?.join(', '), s.title), art:s.visual} : {};
  }
  const soma = url.match(/somafm\.com\/([a-z0-9]+)-\d+/)?.[1];
  if (soma) {
    const s = (await getJson(`https://somafm.com/songs/${soma}.json`)).songs[0];
    return {text:join(s.artist, s.title), art:s.albumArt};
  }
  if (url.includes('radioparadise.com')) {
    const s = await getJson('https://api.radioparadise.com/api/now_playing');
    return {text:join(s.artist, s.title), art:s.cover || s.cover_med};
  }
  return {};
}

async function refreshSong(){
  const station = onAir(), request = ++songRequest;
  if (!station || !wanted) return;
  let found = {};
  try { found = await readTitle(urlOf(station)); } catch {}
  if (request !== songRequest || onAir() !== station) return;   // réponse périmée
  song = found.text || '';
  songArt = found.art?.startsWith('https://') ? found.art : '';
  if (song) addHistory(song, station.name);
  announce(); paint();
}

function songChanged(){
  song = songArt = '';
  announce(); paint(); refreshSong();
}

// écran verrouillé : une image dans tous les cas (pochette, sinon logo assez grand, sinon icône de l'appli)
const APP_ART = [192, 512].map(n => ({src:new URL(`icon-${n}.png`, location.href).href, sizes:`${n}x${n}`, type:'image/png'}));
const bigLogos = {};   // logo -> assez grand pour l'écran verrouillé ?
function lockArt(station){
  if (songArt) return [{src:songArt}];
  const logo = logoOf(station);
  if (!logo.startsWith('https://')) return APP_ART;
  if (!(logo in bigLogos)) {
    bigLogos[logo] = false;
    const img = new Image();
    img.onload = () => { if (img.naturalWidth >= 128) { bigLogos[logo] = true; announce(); } };
    img.src = logo;
  }
  return bigLogos[logo] ? [{src:logo}] : APP_ART;
}

function announce(){
  const station = onAir();
  if (!station || !('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({title:song || station.name,
    artist:song ? station.name : 'Webradio', artwork:lockArt(station)});
}

/* boutons de l'écran verrouillé. L'iPhone affiche -10 s / +10 s à la place de précédent / suivant
   si les commandes ne sont pas posées une fois le son lancé : on les repose à chaque démarrage. */
function setControls(){
  const actions = {previoustrack:() => zap(-1), nexttrack:() => zap(1),
    play:() => { if (!playing()) toggle(); }, pause:() => { if (playing()) pause(); },
    seekbackward:null, seekforward:null, seekto:null};
  for (const [name, action] of Object.entries(actions))
    try { navigator.mediaSession.setActionHandler(name, action && (() => { log(`Commande écran verrouillé : ${name}`); action(); })); } catch {}
}
if ('mediaSession' in navigator) {
  setControls();
  for (const p of [main, aux]) p.audio.addEventListener('playing', () => { setControls(); announce(); });
}
setInterval(refreshSong, 20000);

/* logos de la sélection, fournis par l'annuaire puis gardés en mémoire */
async function loadLogos(){
  let found = false;
  for (const s of PRESETS.filter(s => !(s.stationuuid in logos))) {
    try {
      const list = await candidates(s);
      logos[s.stationuuid] = list.find(c => c.favicon?.startsWith('https://'))?.favicon || '';
      found = true;
    } catch { break; }
  }
  if (found) { store.set('logos', logos); render(); }
}
