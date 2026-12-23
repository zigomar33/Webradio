// filtres par genre, compteur de données, remplacement des flux muets

/* filtres en un toucher */
const GENRES = {Jazz:'jazz', Rock:'rock', Info:'news', Classique:'classical', Pop:'pop', Chill:'chillout', 'Hip-hop':'hip hop', Électro:'electronic'};
let genre = '';
function chips(){
  const radios = view === 'sel' || view === 'res';
  $('chips').hidden = !radios;
  $('chips').replaceChildren(...['Tout', ...Object.keys(GENRES)].map(name => {
    const on = name === 'Tout' ? view === 'sel' : view === 'res' && $('tag').value === GENRES[name] && genre === name;
    return el('button', {type:'button', textContent:name, className:on ? 'on' : '', onclick:() => {
      genre = name; $('q').value = ''; $('tag').value = GENRES[name] ?? '';
      if (name === 'Tout') { view = 'sel'; render(); }
      else { view = 'res'; results = []; render(); search(); }
    }});
  }));
}
const v7Render = render;
render = () => { v7Render(); chips(); };
$('search').addEventListener('submit', () => genre = '');

/* consommation estimée d'après le débit et le temps d'écoute */
let usage = store.get('usage', {});
let session = 0;                 // depuis l'ouverture de l'appli
const kbps = s => s.bitrate || +(s.url_resolved.match(/(320|192|128|96|64|48|32)/)?.[1] ?? 128);
const today = () => new Date().toLocaleDateString('sv');   // AAAA-MM-JJ, heure locale
const size = mb => mb >= 1000 ? (mb / 1000).toFixed(2).replace('.', ',') + ' Go' : (mb && mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)) + ' Mo';
function showUsage(){
  const day = today(), month = day.slice(0, 7);
  $('dataSession').textContent = size(session);
  $('fData').textContent = session ? `Session : environ ${size(session)}` : '';
  $('dataDay').textContent = size(usage[day] || 0);
  $('dataMonth').textContent = size(Object.entries(usage).reduce((t, [d, mb]) => d.startsWith(month) ? t + mb : t, 0));
}
let tick = Date.now();
setInterval(() => {
  const now = Date.now(), seconds = Math.min((now - tick) / 1000, 60); tick = now;
  // pendant une pub, les deux flux consomment
  const mb = [main, cover, pending].reduce((t, p) => p && !p.audio.paused ? t + kbps(p.station) * seconds / 8000 : t, 0);
  if (!mb) return;
  const day = today(); usage[day] = (usage[day] || 0) + mb;
  session += mb;
  usage = Object.fromEntries(Object.entries(usage).sort().slice(-62));
  store.set('usage', usage); showUsage();
}, 5000);
showUsage();

/* flux muet : après deux reconnexions ratées, essaie une autre adresse de la même radio */
let tried = new Set(), searching = false, swapped = null;
async function alternatives(s){
  if (s.stationuuid.startsWith('m-')) return [];
  const own = await candidates(s);
  const p = new URLSearchParams({name:s.name, hidebroken:true, is_https:true, order:'clickcount', reverse:true, limit:30});
  const same = (await api('/json/stations/search?' + p)).filter(c => !c.hls && norm(c.name) === norm(s.name));
  return [...own, ...same];
}
setInterval(async () => {
  if (swapped && main?.station === swapped && !main.audio.paused && main.audio.currentTime > 2) {
    // la nouvelle adresse joue : on la garde
    fixes[swapped.stationuuid] = {url:swapped.url_resolved}; store.set('fixes', fixes); store.set('favs', favs);
    swapped = null; tried.clear();
  }
  if (searching || !wanted || !main || main.hls || tries < 2 || !navigator.onLine) return;
  searching = true;
  const station = main.station;
  try {
    tried.add(station.url_resolved);
    const next = (await alternatives(station)).find(c => c.url_resolved.startsWith('https://') && !tried.has(c.url_resolved));
    if (next && main?.station === station && wanted && tries >= 2) {
      tried.add(next.url_resolved);
      station.url_resolved = next.url_resolved; swapped = station;
      reconnect();
      $('status').textContent = 'Flux muet : essai d’une autre adresse…';
    }
  } catch {}
  searching = false;
}, 8000);
chips();
