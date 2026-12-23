// radios récentes et mise à jour de l'appli

/* les six dernières radios écoutées, en haut de la page Radios */
let recents = store.get('recents', []);
function showRecents(){
  $('recent').hidden = !(view === 'sel' && recents.length);
  $('recentList').replaceChildren(...recents.map(s => {
    let logo = badge(s.name);
    const src = s.favicon || logos[s.stationuuid];
    if (src?.startsWith('https://')) {
      const img = el('img', {src, alt:''}), fallback = logo;
      img.onerror = () => img.replaceWith(fallback);
      logo = img;
    }
    return el('button', {type:'button', onclick:() => play(s)}, logo, s.name);
  }));
}
const v8Play = play;
play = station => {
  recents = [slim(station), ...recents.filter(s => s.stationuuid !== station.stationuuid)].slice(0, 6);
  store.set('recents', recents);
  applyFixes();
  v8Play(station);
  showRecents();
};
const v8Render = render;
render = () => { v8Render(); showRecents(); };

/* mise à jour : retélécharge les fichiers sans passer par le cache, puis recharge */
$('upgrade').onclick = async () => {
  const button = $('upgrade');
  button.disabled = true; button.textContent = 'Mise à jour…';
  try {
    const files = ['./', 'index.html', 'sw.js', 'icons.js', 'extras.js', 'more.js', 'ui.js', 'v7.js', 'v8.js', 'manifest.webmanifest'];
    // la liste à jour vient du nouveau sw.js, pour ne rien oublier
    const code = await (await fetch('sw.js', {cache:'reload'})).text();
    const list = code.match(/const FILES = \[(.*?)\]/s)?.[1].match(/[^'", ]+/g) ?? [];
    for (const f of new Set([...files, ...list]))
      if (!(await fetch(f, {cache:'reload'})).ok) throw new Error(f);
    await (await navigator.serviceWorker?.getRegistration())?.update();
    location.reload();
  } catch {
    button.disabled = false; button.textContent = 'Mettre à jour l’appli';
    $('msg').textContent = 'Mise à jour impossible : vérifie le réseau.';
  }
};
showRecents();
