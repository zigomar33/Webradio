// Socle : utilitaires, stockage, stations et annuaire
'use strict';
const $ = id => document.getElementById(id);

function el(tag, props = {}, ...kids){
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const store = {
  // une valeur absente, illisible ou d'un autre type que le défaut est ignorée
  get(key, fallback){
    try {
      const value = JSON.parse(localStorage.getItem(key));
      if (value === null) return fallback;
      if (Array.isArray(fallback)) return Array.isArray(value) ? value.filter(Boolean) : fallback;
      return value;
    } catch { return fallback; }
  },
  set(key, value){ try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
};

/* stations */
const RF = 'https://icecast.radiofrance.fr/', SOMA = 'https://ice2.somafm.com/';
const preset = (name, url, tags) => ({stationuuid:'p-' + name, name, url_resolved:url, tags, favicon:'', hls:0});
const intl = (name, url, tags) => ({...preset(name, url, tags), intl:true});
const rf = (name, id, tags) => preset(name, `${RF}${id}-midfi.mp3?id=radiofrance`, tags);
const PRESETS = [
  rf('FIP','fip','éclectique'), rf('FIP Jazz','fipjazz','jazz'), rf('FIP Rock','fiprock','rock'),
  rf('FIP Groove','fipgroove','groove'), rf('FIP Reggae','fipreggae','reggae'), rf('FIP Metal','fipmetal','metal'),
  rf('France Inter','franceinter','généraliste'), rf('franceinfo','franceinfo','info'),
  rf('France Culture','franceculture','culture'), rf('France Musique','francemusique','classique'),
  rf('Mouv\'','mouv','hip-hop'),
  preset('Radio Meuh','https://radiomeuh.ice.infomaniak.ch/radiomeuh-128.mp3','éclectique'),
  preset('Radio Paradise','https://stream.radioparadise.com/aac-320','rock, éclectique'),
  preset('SomaFM Groove Salad', SOMA + 'groovesalad-128-mp3','ambient, chill'),
  preset('SomaFM Drone Zone', SOMA + 'dronezone-128-mp3','ambient'),
  preset('TSF Jazz','https://tsfjazz.ice.infomaniak.ch/tsfjazz-high','jazz'),
  preset('OÜI FM','https://ouifm.ice.infomaniak.ch/ouifm-high.mp3','rock'),
  preset('Europe 1','https://europe1.lmn.fm/europe1.mp3','généraliste'),
  preset('RFM','https://stream.rfm.fr/rfm.mp3','pop'),
  preset('NRJ','https://cdn.nrjaudio.fm/audio1/fr/30001/mp3_128.mp3','hits'),
  preset('Nostalgie','https://streaming.nrjaudio.fm/oug7girb92oc','années 60-80'),
  preset('Skyrock','https://icecast.skyrock.net/s/natio_mp3_128k','rap, R&B'),
  intl('KEXP','https://kexp.streamguys1.com/kexp160.aac','États-Unis · indé, éclectique'),
  intl('WFMU','https://stream0.wfmu.org/freeform-128k','États-Unis · libre, curieux'),
  intl('BBC World Service','https://stream.live.vc.bbcmedia.co.uk/bbc_world_service','Royaume-Uni · info'),
  intl('NTS 1','https://stream-relay-geo.ntslive.net/stream','Royaume-Uni · underground'),
  intl('Classic FM','https://media-ice.musicradio.com/ClassicFMMP3','Royaume-Uni · classique')
];
// radios sans publicité : le bouton « Pub ! » est inutile
const AD_FREE = /(radiofrance\.fr|radioparadise\.com|somafm\.com|radiomeuh|kexp|wfmu)/;
const hasAds = s => !AD_FREE.test(s.url_resolved);
const slim = s => ({stationuuid:s.stationuuid, name:s.name, url_resolved:s.url_resolved,
  favicon:s.favicon, tags:s.tags, codec:s.codec, bitrate:s.bitrate, hls:s.hls});
const valid = s => s && typeof s.name === 'string' && typeof s.url_resolved === 'string';

/* données de l'utilisateur (mêmes clés qu'avant : rien n'est perdu) */
let favs = store.get('favs', []).filter(valid);
let recents = store.get('recents', []).filter(valid);
let refuge = store.get('refuge', PRESETS[0]);
if (!valid(refuge)) refuge = null;
let last = store.get('last', null);
if (!valid(last)) last = null;
const fixes = store.get('fixes', {});   // adresses réparées, par station
const logos = store.get('logos', {});

// adresse à lire : la réparation éventuelle prime sur l'adresse d'origine
let eco = store.get('eco', 'off') === 'on';
const noLow = new Set();   // flux à bas débit qui n'ont pas répondu
// version à bas débit, quand la radio en propose une connue (Radio France, Radio Paradise)
const lowUrl = s => {
  const low = s.url_resolved.replace(/(icecast\.radiofrance\.fr\/\w+)-midfi\.mp3/, '$1-lofi.mp3')
    .replace('stream.radioparadise.com/aac-320', 'stream.radioparadise.com/aac-64');
  return low !== s.url_resolved && !noLow.has(s.stationuuid) ? low : '';
};
const urlOf = s => fixes[s.stationuuid]?.url ?? ((eco && lowUrl(s)) || s.url_resolved);
const hlsOf = s => fixes[s.stationuuid] ? false : !!s.hls;
const logoOf = s => s?.favicon || logos[s?.stationuuid] || '';
function saveFix(station, url){ fixes[station.stationuuid] = {url}; store.set('fixes', fixes); }

/* annuaire Radio Browser : le dernier serveur qui a répondu passe en premier */
const servers = ['de1','de2','fi1','at1','nl1'].map(s => `https://${s}.api.radio-browser.info`);
async function api(path){
  for (const base of [...servers]) {
    try {
      const r = await fetch(base + path, {signal:AbortSignal.timeout(6000)});
      if (!r.ok) continue;
      const data = await r.json();
      servers.splice(servers.indexOf(base), 1); servers.unshift(base);
      return data;
    } catch {}
  }
  throw new Error('annuaire injoignable');
}
const query = extra => new URLSearchParams({hidebroken:true, is_https:true, order:'clickcount', reverse:true, ...extra});
const norm = name => name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

// autres adresses connues pour la même radio
async function candidates(s){
  if (s.stationuuid.startsWith('m-')) return [];
  const own = s.stationuuid.startsWith('p-') ? [] : await api('/json/stations/byuuid?uuids=' + s.stationuuid);
  const same = (await api('/json/stations/search?' + query({name:s.name, limit:30})))
    .filter(c => norm(c.name) === norm(s.name));
  return [...own, ...same].filter(c => !c.hls && c.url_resolved?.startsWith('https://'));
}

/* journal des problèmes : gardé sur le téléphone, envoyé seulement si tu le copies */
let journal = store.get('journal', []);
if (!Array.isArray(journal)) journal = [];
function log(what){
  const when = new Date().toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'});
  journal = [...journal, `${when} ${document.hidden ? '[en fond] ' : ''}${what}`].slice(-200);
  store.set('journal', journal);
}
addEventListener('error', e => log(`Erreur de l’appli : ${e.message}`));
addEventListener('unhandledrejection', e => log(`Erreur de l’appli : ${e.reason?.message ?? e.reason}`));
