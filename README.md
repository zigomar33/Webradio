# Webradio

Webapp d'écoute de webradios : recherche (Radio Browser), filtres par genre, favoris, radios récentes,
contournement des pubs, titre en cours et titres aimés, minuterie, mode voiture, AirPlay/Cast,
reconnexion automatique, compteur de données, thèmes.

## Installation

Déposer les fichiers dans un même dossier servi en HTTPS, puis ouvrir `index.html` une première fois en ligne.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `style.css`, `icons.js` | page, apparence, icônes |
| `core.js` | stations, données enregistrées, annuaire |
| `player.js` | lecture, pubs, reconnexion, minuterie, données |
| `meta.js` | titres, pochettes, écran verrouillé, logos |
| `ui.js` | affichage et interactions |
| `sw.js` | ouverture hors ligne et mises à jour |

À chaque changement : augmenter la version dans `sw.js` et `index.html`, puis lancer les tests.

## Tests

`python3 tests/test_app.py` (nécessite Playwright, Chromium et ffmpeg). Le réseau et les flux y sont simulés.
