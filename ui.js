// navigation basse, page Réglages, lecteur plein écran, menu des cartes, thèmes
document.querySelectorAll('[data-ico]').forEach(e => e.insertAdjacentHTML('afterbegin', ico(e.dataset.ico)));

/* pages */
const TITLES = {sel:'Radios', res:'Radios', fav:'Favoris', like:'Titres', hist:'Titres', set:'Réglages'};
const uiRender = render;
render = () => {
  if (view !== 'set') uiRender();
  const radios = view === 'sel' || view === 'res', songs = view === 'like' || view === 'hist';
  $('pageTitle').textContent = TITLES[view];
  $('search').hidden = $('segRadios').hidden = !radios;
  $('segSongs').hidden = !songs;
  $('settings').hidden = view !== 'set';
  $('list').hidden = view === 'set';
  if (view === 'set') { $('add').hidden = $('sort').hidden = $('clear').hidden = true; }
  $('navRadios').classList.toggle('on', radios);
  $('tabFav').classList.toggle('on', view === 'fav');
  $('navSongs').classList.toggle('on', songs);
  $('navSet').classList.toggle('on', view === 'set');
  fullRender();
};
const go = v => { view = v; $('msg').textContent = ''; scrollTo(0, 0); render(); };
$('navRadios').onclick = () => go('sel');
$('tabFav').onclick = () => go('fav');
$('navSongs').onclick = () => go('like');
$('navSet').onclick = () => go('set');
// la mise à jour depuis les réglages garde son compte rendu à l'écran

/* menu d'une radio */
function menu(s){
  const isRef = refuge?.stationuuid === s.stationuuid;
  $('sheetName').textContent = s.name;
  $('sheetPlay').onclick = () => { $('sheet').hidden = true; play(s); };
  $('sheetRef').textContent = isRef ? 'Ne plus utiliser comme refuge' : 'Refuge pendant les pubs';
  $('sheetRef').onclick = () => {
    refuge = isRef ? null : slim(s); store.set('refuge', refuge); $('sheet').hidden = true; render();
  };
  $('sheet').hidden = false;
}
$('sheet').onclick = e => { if (e.target === $('sheet') || e.target.id === 'sheetClose') $('sheet').hidden = true; };

/* lecteur plein écran */
function fullRender(){
  if ($('full').hidden) return;
  const station = (cover || main)?.station ?? last;
  const key = `${station?.stationuuid ?? ''}|${songArt}`;
  if ($('art').dataset.id !== key) {
    let art = badge(station?.name ?? 'Radio');
    const src = [songArt, station?.favicon].find(u => u?.startsWith('https://'));
    if (src) {
      const img = el('img', {src, alt:'', className:src === songArt ? 'jacket' : ''}), fallback = art;
      img.onerror = () => img.replaceWith(fallback);
      art = img;
    }
    $('art').replaceChildren(art); $('art').dataset.id = key;
  }
  for (const [to, from] of [['fName','now'], ['fSong','song'], ['fStatus','status']]) $(to).textContent = $(from).textContent;
  $('fLove').disabled = $('love').disabled;
  $('fLove').classList.toggle('liked', $('love').classList.contains('liked'));
  $('fPubText').textContent = $('pub').textContent;
}
$('openFull').onclick = () => { $('full').hidden = false; $('art').dataset.id = '?'; fullRender(); };
$('fClose').onclick = () => $('full').hidden = true;
$('fPlay').onclick = () => $('toggle').click();
$('fPub').onclick = () => $('pub').click();
$('fLove').onclick = () => $('love').click();
new MutationObserver(fullRender).observe($('player'), {subtree:true, childList:true, characterData:true, attributes:true});

/* thème et couleur */
const ACCENTS = {Orange:'#e8590c', Bleu:'#2f6fed', Vert:'#1f9d61', Violet:'#8b5cf6', Rose:'#e0447c'};
let accent = store.get('accent', 'Orange');
function theme(){
  const mode = $('theme').value;
  if (mode === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
  document.documentElement.style.setProperty('--acc', ACCENTS[accent] ?? ACCENTS.Orange);
  $('accents').replaceChildren(...Object.entries(ACCENTS).map(([name, color]) => {
    const b = el('button', {type:'button', title:name, ariaLabel:name, className:name === accent ? 'on' : '',
      onclick:() => { accent = name; store.set('accent', name); theme(); }});
    b.style.background = color; return b;
  }));
}
$('theme').value = store.get('theme', 'auto');
$('theme').onchange = () => { store.set('theme', $('theme').value); theme(); };
theme(); render();
