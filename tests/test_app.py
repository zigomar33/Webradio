"""Tests de bout en bout : réseau et flux audio simulés. Lancer : python3 tests/test_app.py"""
import json, os, pathlib, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
TMP = pathlib.Path(tempfile.mkdtemp())
MP3 = TMP / 's.mp3'
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=200', '-b:a', '64k', str(MP3)], check=True)
with socket.socket() as s:
    s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]
BASE = f'http://localhost:{PORT}/'
CORS = {'Access-Control-Allow-Origin': '*'}
ALT = 'https://alt.test/ok.mp3'
dead = set()     # morceaux d'adresse qui doivent échouer
failures = []

def check(name, condition):
    print(('OK    ' if condition else 'ÉCHEC ') + name)
    if not condition: failures.append(name)

def route(r):
    u = r.request.url
    if u.startswith(BASE): return r.continue_()
    if any(d in u for d in dead): return r.abort()
    if 'radio-browser' in u:
        name = 'Radio Meuh' if 'Meuh' in u else 'Résultat Jazz'
        return r.fulfill(headers=CORS, content_type='application/json', body=json.dumps(
            [{'name': name, 'hls': 0, 'favicon': '', 'url_resolved': ALT, 'stationuuid': 'u1', 'tags': 'jazz', 'bitrate': 128}]))
    if 'livemeta' in u:
        n = time.time()
        return r.fulfill(headers=CORS, content_type='application/json', body=json.dumps(
            {'steps': {'a': {'start': n - 9, 'end': n + 999, 'embedType': 'song', 'authors': 'Artiste', 'title': 'Titre'}}}))
    if u.endswith('.mp3') or 'icecast.radiofrance' in u or 'somafm.com/g' in u or 'europe1' in u:
        return r.fulfill(headers=CORS, content_type='audio/mpeg', body=MP3.read_bytes())
    r.abort()

server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(ROOT)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        errors = []
        def new_page(init=None, workers='block'):
            c = browser.new_context(viewport={'width': 390, 'height': 800}, service_workers=workers)
            c.route('**/*', route)
            if init: c.add_init_script(init)
            g = c.new_page()
            g.on('pageerror', lambda e: errors.append(str(e)))
            g.goto(BASE)
            return c, g
        js = lambda g, code: g.evaluate(code)
        wait = lambda g, ms: g.wait_for_timeout(ms)
        def until(g, code, ms=20000):
            try: g.wait_for_function(code, timeout=ms); return True
            except Exception: return False
        card = lambda g, name: g.locator('#list li', has=g.locator('b', has_text=name)).first

        c, g = new_page()
        check('27 radios dans la sélection', g.locator('#list li:not(.sep)').count() == 27)
        card(g, 'FIP').locator('.info').click()
        check('lecture démarre', until(g, 'playing() && main.audio.currentTime > 0.5'))
        check('image pour l’écran verrouillé', until(g, "navigator.mediaSession.metadata?.artwork.length > 0"))
        check('titre affiché', until(g, "$('song').textContent === 'Artiste – Titre'"))
        element = js(g, 'window.first = main.audio, 1')
        card(g, 'FIP Jazz').locator('.info').click(); wait(g, 500)
        check('le même lecteur est réutilisé', js(g, 'main.audio === window.first'))
        g.click('#toggle'); wait(g, 300); check('pause', js(g, '!playing() && !wanted'))
        g.click('#toggle'); check('reprise', until(g, 'playing()'))
        js(g, 'main.audio.pause()'); wait(g, 500)
        check('coupure extérieure signalée', js(g, "!playing() && wanted && status === 'Interrompue'"))
        js(g, "dispatchEvent(new Event('focus'))")
        check('reprise automatique au retour', until(g, "playing() && status === ''"))
        g.click('#toggle'); wait(g, 300); js(g, "dispatchEvent(new Event('focus'))"); wait(g, 800)
        check('pas de reprise après une pause volontaire', js(g, '!playing()'))
        g.click('#toggle'); until(g, 'playing()')

        check('pas de bouton Pub sur FIP Jazz', not g.locator('#pub').is_visible())
        card(g, 'Europe 1').locator('.info').click()
        check('bouton Pub sur Europe 1', until(g, "playing() && !$('pub').hidden"))
        g.click('#pub'); check('pub : radio refuge', until(g, "auxRole === 'cover' && main.audio.muted && !aux.audio.paused"))
        check('pub : bouton Revenir', g.inner_text('#pub') == 'Revenir')
        js(g, 'ad = Date.now()'); wait(g, 1500)
        check('retour après la pub', js(g, '!auxRole && !main.audio.muted && !aux.station'))

        g.click('#navSet'); g.select_option('#preroll', '15'); g.click('#navRadios')
        card(g, 'FIP Rock').locator('.info').click(); wait(g, 500)
        check('pub de démarrage masquée', js(g, "auxRole === 'pending' && aux.audio.muted && main.station.name === 'Europe 1'"))
        js(g, 'pendingAt = Date.now()'); wait(g, 1500)
        check('bascule vers la nouvelle radio', js(g, "main.station.name === 'FIP Rock' && !main.audio.muted && !auxRole"))
        g.click('#navSet'); g.select_option('#preroll', '0'); g.click('#navRadios')

        g.click('#love'); g.click('#navSongs'); check('titre aimé ajouté', g.locator('#list li').count() == 1)
        g.click('#tabLike'); g.get_by_title('Ne plus aimer').click(); check('titre aimé retiré', g.locator('#list li').count() == 0)
        g.click('#tabAll'); check('historique', g.locator('#list li').count() >= 1)
        g.get_by_title('Ouvrir dans…').first.click()
        check('ouvrir un titre ailleurs', g.locator('#services a').count() == 4 and 'spotify' in g.locator('#services a').nth(2).get_attribute('href'))
        g.click('#songClose'); wait(g, 300); check('menu du titre fermé', not g.locator('#songSheet').is_visible())
        g.click('#clear'); check('historique effacé', g.locator('#list li').count() == 0)

        g.click('#navRadios')
        card(g, 'FIP').get_by_title('Favori').click(); card(g, 'FIP Jazz').get_by_title('Favori').click()
        names = lambda: [n for n in g.locator('#tiles .tile:has(.mark) span:not(.ph)').all_inner_texts()]
        def hold(name):
            js(g, 'scrollTo(0, 0)')
            box = g.locator('#tiles .tile', has=g.get_by_text(name, exact=True)).bounding_box()
            g.mouse.move(box['x'] + 30, box['y'] + 30); g.mouse.down(); wait(g, 700); g.mouse.up(); wait(g, 100)
        before = js(g, 'main.station.name')
        hold('FIP Jazz')
        check('appui long : menu sans changer de radio', g.locator('#sheet').is_visible() and js(g, 'main.station.name') == before)
        g.click('#sheetUp'); check('ordre des favoris', names() == ['FIP Jazz', 'FIP'])
        g.locator('.addTile').click()
        g.fill('#addName', 'Ma radio'); g.fill('#addUrl', 'http://x.test/a'); g.click('#add .go')
        check('adresse http refusée', 'https' in g.inner_text('#msg'))
        g.fill('#addUrl', 'https://x.test/a.mp3'); g.click('#add .go')
        check('ajout manuel', names() == ['FIP Jazz', 'FIP', 'Ma radio'])

        hold('Ma radio'); g.go_back(); wait(g, 300)
        check('retour : ferme le menu', not g.locator('#sheet').is_visible() and g.url == BASE)
        g.click('#openFull'); g.go_back(); wait(g, 300)
        check('retour : ferme le grand lecteur', not g.locator('#full').is_visible() and g.url == BASE)
        g.click('#carOpen'); g.go_back(); wait(g, 300)
        check('retour : quitte le mode voiture', not g.locator('#car').is_visible() and g.url == BASE)
        def drag(selector, dx, dy):
            box = g.locator(selector).bounding_box(); x, y = box['x'] + 60, box['y'] + box['height'] / 2
            g.mouse.move(x, y); g.mouse.down(); g.mouse.move(x + dx, y + dy, steps=5); g.mouse.up(); wait(g, 400)
        drag('#openFull', 0, -120); check('glisser vers le haut : grand lecteur', g.locator('#full').is_visible())
        drag('#art', 0, 160); check('glisser vers le bas : fermeture', not g.locator('#full').is_visible())
        now = js(g, 'main.station.name')
        drag('#openFull', 150, 0)
        check('glisser de côté : autre radio', js(g, 'main.station.name') != now and not g.locator('#full').is_visible())
        check('trois onglets', g.locator('nav button').count() == 3)
        g.click('#openFull'); g.click('#fSleep')
        check('minuterie du grand lecteur', 'Arrêt dans 15' in g.inner_text('#fSleep'))
        for _ in range(3): g.click('#fSleep')
        check('minuterie désactivée', g.inner_text('#fSleep').strip() == 'Minuterie'); g.click('#fClose'); wait(g, 200)
        g.click('#navSet'); g.select_option('#textsize', '130')
        check('texte agrandi', js(g, "getComputedStyle(document.body).fontSize === '20.8px'"))
        check('pas de débordement', js(g, 'document.documentElement.scrollWidth <= innerWidth'))
        g.select_option('#textsize', '100'); g.click('#navRadios')

        g.click('#openFull'); g.click('#next'); wait(g, 500)
        check('suivante parmi les favoris', js(g, "favs.some(f => f.name === main.station.name)"))
        g.click('#fClose'); g.click('#carOpen'); wait(g, 300)
        check('mode voiture', g.locator('#carList button').count() == 3)
        g.locator('#carList button', has_text='FIP Jazz').click(); wait(g, 500)
        check('choix en mode voiture', js(g, "main.station.name === 'FIP Jazz'")); g.click('#carClose')

        g.click('#navRadios'); check('tuiles favoris et récentes', g.locator('#tiles .tile').count() >= 4 and g.locator('#tiles .mark').count() == 3)
        check('pas de bouton Pub sans publicité', not g.locator('#pub').is_visible())
        g.locator('#chips button', has_text='Jazz').click()
        check('filtre Jazz', until(g, "$('list').textContent.includes('Résultat Jazz')"))
        g.locator('#chips button', has_text='Tout').click(); check('retour à la sélection', g.locator('#list li:not(.sep)').count() == 27)
        g.fill('#q', 'jazz'); check('résultats pendant la frappe', until(g, "view === 'res' && $('list').textContent.includes('Résultat Jazz')"))
        g.fill('#q', ''); check('champ vidé : accueil', until(g, "view === 'sel'"))
        g.click('#filter'); check('choix du pays', g.locator('#country').is_visible())
        g.select_option('#country', 'GB')
        check('pays parcouru sans rien taper', until(g, "view === 'res' && $('list').textContent.includes('Résultat Jazz')"))
        g.locator('#chips button', has_text='Tout').click()
        check('titre International', g.locator('#list li.sep').inner_text() == 'International')

        wait(g, 5500); g.click('#navSet'); check('données repliées', not g.locator('#dataSession').is_visible())
        g.click('text=Données utilisées'); check('données de la session', g.inner_text('#dataSession') != '0 Mo')
        g.select_option('#theme', 'dark'); g.click('#accents [title=Bleu]'); g.select_option('#sleep', '15')
        check('minuterie affichée', 'Arrêt dans' in g.inner_text('#left'))
        js(g, 'sleepAt = Date.now()'); wait(g, 1500); check('arrêt par la minuterie', js(g, '!playing() && !wanted'))
        g.reload()
        check('réglages et favoris conservés', js(g, "document.documentElement.dataset.theme === 'dark' && favs.length === 3"))

        # radio muette : reconnexion puis autre adresse
        dead.add('radiomeuh')
        g.click('#navRadios'); card(g, 'Radio Meuh').locator('.info').click()
        check('autre adresse trouvée et mémorisée', until(g, f"playing() && fixes['p-Radio Meuh']?.url === '{ALT}' && tries === 0", 90000))
        dead.clear()

        # journal des problèmes, statistiques, économie de données, alerte, sauvegarde
        g.click('#navSet'); g.click('text=Journal des problèmes')
        check('journal : reconnexion notée', 'reconnexion' in g.inner_text('#journal') and 'Radio Meuh' in g.inner_text('#journal'))
        c.grant_permissions(['clipboard-read', 'clipboard-write']); g.click('#copyLog'); wait(g, 300)
        check('journal copié', 'Webradio Version' in js(g, 'navigator.clipboard.readText()')); g.click('#toast')
        g.click('#clearLog'); check('journal effacé', g.inner_text('#journal') == 'Rien pour l’instant')
        g.click('text=Statistiques d’écoute')
        check('statistiques', g.locator('#topRadios b').count() >= 1 and g.locator('#topArtists b').count() >= 1)
        g.click('text=Données utilisées'); g.select_option('#eco', 'on')
        check('économie : flux léger', js(g, "urlOf(PRESETS[0]).includes('fip-lofi') && urlOf(PRESETS.find(s => s.name === 'Radio Paradise')).endsWith('aac-64')"))
        js(g, "noLow.add(PRESETS[0].stationuuid)")
        check('économie : repli sur le flux normal', js(g, "urlOf(PRESETS[0]).includes('fip-midfi')"))
        g.select_option('#eco', 'off')
        js(g, "usage[today()] = 600"); g.select_option('#cap', '500')
        check('alerte de données', g.locator('#toast').is_visible()); g.click('#toast')
        with g.expect_download() as d: g.click('#backup')
        saved = TMP / 'sauvegarde.json'; d.value.save_as(saved)
        data = json.loads(saved.read_text())['data']
        check('sauvegarde complète', len(data['favs']) == 3 and data['theme'] == 'dark' and 'likes' in data)
        js(g, "favs = []; store.set('favs', favs)")
        g.on('dialog', lambda x: x.accept())
        with g.expect_navigation(): g.set_input_files('#restoreFile', str(saved))
        check('restauration', js(g, 'favs.length === 3'))
        bad = TMP / 'faux.json'; bad.write_text('{"x":1}')
        g.set_input_files('#restoreFile', str(bad)); wait(g, 500)
        check('mauvais fichier refusé', g.locator('#toast').is_visible() and js(g, 'favs.length === 3'))
        c.close()

        # données d'une ancienne version, et données abîmées
        c, g = new_page("localStorage.setItem('favs', JSON.stringify([{stationuuid:'p-FIP',name:'FIP',url_resolved:'https://x.test/f.mp3'}]));"
                        "localStorage.setItem('likes', JSON.stringify([{t:'A – B',station:'FIP',at:1}]));"
                        "localStorage.setItem('hist', '{abîmé'); localStorage.setItem('recents', '42'); localStorage.setItem('last', '7')")
        check('anciennes données lues', js(g, 'favs.length === 1 && likes.length === 1'))
        check('données abîmées ignorées', js(g, 'hist.length === 0 && recents.length === 0 && last === null')); c.close()

        # hors ligne et mise à jour
        c, g = new_page(workers='allow'); js(g, 'navigator.serviceWorker.ready.then(() => 1)'); wait(g, 1500)
        g.click('#navSet'); wait(g, 800)
        check('pas de bouton si à jour', not g.locator('#upgrade').is_visible())
        js(g, "document.querySelector('.version').textContent = 'Version 0', checkUpdate()")
        check('bouton si nouvelle version', until(g, "!$('upgradeBox').hidden"))
        with g.expect_navigation(): g.click('#upgrade')
        check('mise à jour en un bouton', js(g, 'typeof upgrade') == 'function')
        c.set_offline(True); g.reload()
        check('ouverture hors ligne', g.locator('#list li:not(.sep)').count() == 27); c.close()

        check('aucune erreur JavaScript : ' + '; '.join(errors), not errors)
        browser.close()
finally:
    server.terminate()
print(f'\n{len(failures)} échec(s)')
sys.exit(1 if failures else 0)
