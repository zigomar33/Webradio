// icônes dessinées, identiques sur tous les appareils
const PATHS = {
  moon:'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  play:'M8 5v14l11-7z', pause:'M6 5h4v14H6zm8 0h4v14h-4z', prev:'M6 5h2v14H6zm3 7 10-7v14z', next:'M16 5h2v14h-2zM5 5l10 7-10 7z',
  radio:'M3 9h18v11H3zm4 0 11-6M8 14.5a1.8 1.8 0 1 0 .01 0M14 13h4M14 17h4',
  star:'m12 3 2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3.2L6.4 20l1.3-6.2L3 9.5l6.3-.7z',
  heart:'M12 20S3 14.5 3 8.6C3 5.9 5.1 4 7.5 4c2 0 3.5 1.2 4.5 2.7C13 5.2 14.500 4 16.500 4 18.9 4 21 5.900 21 8.600 21 14.500 12 20 12 20z',
  gear:'M4 7h10m4 0h2M4 17h2m4 0h10M16 5v4M8 15v4', car:'M4 16v-4l2-6h12l2 6v4zm0 0v3m16-3v3M4 12h16M7.500 14h.01M16.500 14h.01',
  filter:'M4 6h16M7 12h10M10 18h4', block:'M12 3a9 9 0 1 0 .01 0zM6 6l12 12', back:'M9 7l-5 5 5 5M4 12h16',
  more:'M5 12h.01M12 12h.01M19 12h.01', search:'M11 4a7 7 0 1 0 .01 0zm5 12 5 5', trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  up:'m6 15 6-6 6 6', down:'m6 9 6 6 6-6', close:'m6 6 12 12M18 6 6 18', cast:'M4 9V5h16v14h-6M4 13a6 6 0 0 1 6 6M4 17a2 2 0 0 1 2 2'
};
const FILLED = ['play', 'pause', 'prev', 'next'];
const ico = (name, cls = '') =>
  `<svg class="ic ${FILLED.includes(name) ? 'fill ' : ''}${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
