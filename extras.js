// minuterie, titre en cours, reconnexion, reprise, ajout manuel, logos
let wanted = false;              // l'utilisateur veut entendre la radio
let last = store.get('last', null);
let songArt = '';                 // pochette du morceau en cours
let song = '', stuck = 0, lastTime = -1, tries = 0, nextTry = 0;

/* reprise de la dernière radio */
const basePlay = play;
play = station => {
  wanted = true; tries = 0; stuck = 0; lastTime = -1; song = '';
  last = slim(station); store.set('last', last);
  $('song').textContent = '';
  basePlay(station);
  setTimeout(nowPlaying, 1500);
};
const baseToggle = toggle;
$('toggle').onclick = () => {
  if (!main) return last && play(last);
  if (cover || pending) return baseToggle();
  wanted = main.audio.paused;
  baseToggle();
};
if (last) { $('now').textContent = last.name; $('status').textContent = 'Appuie sur lecture pour reprendre'; }

/* reconnexion automatique : on réutilise le même lecteur, requis sur iPhone */
function reconnect(){
  const {audio, hls, station} = main;
  tries++; stuck = 0; nextTry = Date.now() + Math.min(tries * 5000, 30000);
  $('status').textContent = `Reconnexion (essai ${tries})…`;
  if (hls) { hls.loadSource(station.url_resolved); hls.startLoad(); }
  else { audio.src = station.url_resolved; audio.load(); }
  audio.play().catch(() => {});
}
setInterval(() => {
  if (!wanted || !main || pending) return;
  const a = main.audio;
  const broken = a.error || a.ended || (!a.paused && a.currentTime === lastTime);
  if (!broken) {
    stuck = 0;
    if (!a.paused && tries) { tries = 0; $('status').textContent = ''; }
  } else stuck++;
  lastTime = a.currentTime;
  if (stuck >= 3 && Date.now() >= nextTry && navigator.onLine && tries < 20) reconnect();
}, 3000);
addEventListener('online', () => { tries = 0; nextTry = 0; if (wanted && main && stuck) reconnect(); });

/* minuterie de sommeil */
let sleepAt = 0, sleepTick = null;
function stopAll(){
  wanted = false;
  stopTimers(); close(pending); close(cover); pending = cover = null;
  $('pub').textContent = 'Pub !';
  if (main) { main.audio.pause(); main.audio.muted = false; main.audio.volume = $('vol').value; show(main.station); }
}
$('sleep').onchange = () => {
  clearInterval(sleepTick); sleepTick = null;
  const minutes = +$('sleep').value;
  [main, cover].forEach(p => p && (p.audio.volume = $('vol').value));
  $('left').textContent = '';
  if (!minutes) return;
  sleepAt = Date.now() + minutes * 60000;
  const tick = () => {
    const s = Math.round((sleepAt - Date.now()) / 1000);
    if (s <= 0) {
      stopAll(); $('sleep').value = '0'; $('sleep').onchange();
      $('status').textContent = 'Arrêt par la minuterie';
      return;
    }
    // baisse progressive sur les 30 dernières secondes (ignorée par iOS)
    if (s <= 30) [main, cover].forEach(p => p && (p.audio.volume = $('vol').value * s / 30));
    $('left').textContent = `Arrêt dans ${Math.ceil(s / 60)} min`;
  };
  tick(); sleepTick = setInterval(tick, 1000);
};

/* titre en cours, pour les radios qui le publient */
const LIVEMETA = {franceinter:1, franceinfo:2, francemusique:4, franceculture:5, fip:7, fiprock:64, fipjazz:65, fipgroove:66};
const json = async url => (await fetch(url, {cache:'no-store', signal:AbortSignal.timeout(8000)})).json();
async function title(url){
  const rf = url.match(/radiofrance\.fr\/(\w+?)-(?:midfi|hifi|lofi)/);
  if (rf && LIVEMETA[rf[1]]) {
    const now = Date.now() / 1000;
    const steps = Object.values((await json('https://api.radiofrance.fr/livemeta/pull/' + LIVEMETA[rf[1]])).steps)
      .filter(s => s.start <= now && s.end > now);
    const s = steps.find(s => s.embedType === 'song') || steps.at(-1);
    songArt = s?.visual || '';
    return s ? [s.authors || s.highlightedArtists?.join(', '), s.title].filter(Boolean).join(' – ') : '';
  }
  const soma = url.match(/somafm\.com\/([a-z0-9]+)-\d+/);
  if (soma) {
    const s = (await json(`https://somafm.com/songs/${soma[1]}.json`)).songs[0];
    songArt = s.albumArt || '';
    return `${s.artist} – ${s.title}`;
  }
  if (url.includes('radioparadise.com')) {
    const s = await json('https://api.radioparadise.com/api/now_playing');
    songArt = s.cover || s.cover_med || '';
    return `${s.artist} – ${s.title}`;
  }
  return '';
}
async function nowPlaying(){
  const station = (cover || main)?.station;
  if (!station || !wanted) return;
  let text = '';
  songArt = '';
  try { text = await title(station.url_resolved); } catch {}
  if ((cover || main)?.station !== station) return;
  song = text; $('song').textContent = text ? text : '';
  if ('mediaSession' in navigator)
    navigator.mediaSession.metadata = new MediaMetadata({title:text || station.name, artist:text ? station.name : 'Webradio',
      artwork:songArt.startsWith('https://') ? [{src:songArt}] : []});
}
setInterval(nowPlaying, 20000);
const baseShow = show;
show = station => { baseShow(station); songArt = ''; $('song').textContent = ''; setTimeout(nowPlaying, 300); };

/* ajout manuel d'un flux */
$('add').onsubmit = e => {
  e.preventDefault();
  const name = $('addName').value.trim(), url = $('addUrl').value.trim();
  const fail = m => $('msg').textContent = m;
  if (!url.startsWith('https://')) return fail('L’adresse doit commencer par https://');
  if (/\.(m3u|pls)(\?|$)/i.test(url)) return fail('C’est une liste de lecture : ouvre-la et copie l’adresse du flux qu’elle contient.');
  if (!name) return fail('Donne un nom à la radio.');
  favs = [...favs, {stationuuid:'m-' + Date.now(), name, url_resolved:url, tags:'ajout manuel', favicon:'', hls:/\.m3u8(\?|$)/i.test(url) ? 1 : 0}];
  store.set('favs', favs); e.target.reset(); render();
};

/* logos de la sélection : adresses fournies par l'annuaire, gardées en mémoire */
let logos = store.get('logos', {});
const applyLogos = () => PRESETS.forEach(s => s.favicon = logos[s.stationuuid] || '');
async function loadLogos(){
  let found = false;
  for (const s of PRESETS.filter(s => !(s.stationuuid in logos))) {
    try {
      const list = await candidates(s);
      logos[s.stationuuid] = list.find(c => c.favicon?.startsWith('https://'))?.favicon || '';
      found = true;
    } catch { break; }
  }
  if (!found) return;
  store.set('logos', logos); applyLogos(); render();
}
applyLogos(); render(); loadLogos();
