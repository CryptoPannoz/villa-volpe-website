# Villa Volpe — sito (Lake Orta)

Sito di villa-volpe.com.
- **Repo:** github.com/CryptoPannoz/villa-volpe-website
- **Dominio:** villa-volpe.com — **Deploy: GitHub Pages** (push su `origin/main` → workflow `.github/workflows/deploy.yml`).
  - Sito statico servito da GitHub Pages: **niente redirect server-side** (i redirect legacy sono stub `<meta http-equiv="refresh">`), `Cache-Control` fisso a `max-age=600` non configurabile, nessun image CDN. Non esistono `netlify.toml`/`_redirects` e non servirebbero.
- **Foto/video:** auto-ospitati nel repo in `images/` (`images/uploads/`, `images/blog/`). Nessun CDN esterno.
- **Sitemap: non si modifica a mano.** La genera `tools/build-sitemap.py`, che gira dentro `deploy.yml` a ogni push e prende `<lastmod>` dall'ultimo commit di ogni file. Include tutte le `.html` tranne gli stub `<meta http-equiv="refresh">`, le pagine `noindex` e la lista `EXCLUDE` nello script; gli hreflang li legge dal `<head>` della pagina stessa. In locale: `python3 tools/build-sitemap.py` (oppure `--check`, che esce 1 se e' da rigenerare). Il checkout in CI usa `fetch-depth: 0` perche' altrimenti `git log` vedrebbe un solo commit.
  - Per rilanciare a Google **non esiste piu' il ping**: `google.com/ping?sitemap=` risponde 404 dal 2023-24, e l'Indexing API e' riservata a `JobPosting`/`BroadcastEvent`. L'unica leva vera e' il `lastmod` corretto; la sitemap e' dichiarata in `robots.txt` e registrata in Search Console.
- **IndexNow:** `tools/indexnow.py`, lanciato da `deploy.yml` dopo il deploy, notifica le pagine cambiate a Bing/Yandex/Naver/Seznam/Yep (**Google non aderisce**). Manda solo URL presenti in `sitemap.xml`, quindi le esclusioni valgono in automatico. La chiave e' il file `<chiave>.txt` nella root: **non e' un segreto**, il protocollo pretende che sia pubblico — non spostarlo e non rinominarlo o le notifiche tornano 403.
- **LLM e agenti** (22/12/2026, voluto da Alberto: «dinamicamente creato ogni volta che faccio delle correzioni»): tutto si
  genera a ogni pubblicazione con `tools/build-llm.py` dentro `deploy.yml`, sulla copia da pubblicare e mai nel repo:
  `agentllm.md`, `llms.txt`, `llms-full.txt` (inglese), una versione Markdown di ogni pagina della sitemap
  (`<pagina>.html.md`) e i link nel `<head>`. Basta correggere le pagine.
  - `agentllm.md` nasce da `tools/agentllm.template.md`. I segnaposto `{{nome|riserva}}` si riempiono da: JSON-LD
    `VacationRental` di `index.html` (orari, ospiti, camere, indirizzo, CIN, email), `booking-engine/calendar.js` (`MIN_STAY`,
    `WINTER`), «Policies» di `book.html`, «Accessibility Details» di `accessibility.html`, tutte le `faqs.html`. Se un dato non si
    trova usa la riserva e lascia un avviso nel log di Actions.
  - Scritti a mano nel modello, da correggere lì: «Often described wrongly», come funziona il preventivo di v5, come si prenota.
  - Il pezzo fra `llms:start` e `llms:end` finisce anche in `llms.txt`.
  Prova in locale: copiare il sito in una cartella e lanciare `python3 tools/build-llm.py --site <cartella>`.
- **Search Console:** `tools/gsc-submit-sitemap.py` reinvia la sitemap a ogni push (e su avvio manuale). Attivo dal 31/07/2026.
  - Proprieta': **Dominio** (`sc-domain:villa-volpe.com`), non prefisso URL — lo script la rileva da solo con `sites.list`, non c'e' niente da configurare.
  - Account di servizio `gsc-sitemap-submit@villa-volpe-seo.iam.gserviceaccount.com` (progetto GCP `villa-volpe-seo`), aggiunto come **Proprietario** in Search Console: con "Completo" l'API risponde 403.
  - 🔒 La chiave privata sta **solo** nel secret GitHub `GSC_SERVICE_ACCOUNT_JSON`. Per ruotarla: crea la chiave nuova, verificala con `--dry-run`, aggiorna il secret, **poi** cancella la vecchia. Invertire l'ordine da `invalid_grant: Invalid JWT Signature`.
  - Serve `google-auth[requests]`: `google-auth` da solo non basta, il transport vuole `requests`.
  - Non illudersi: `sitemaps.submit` **non forza una scansione**, e' il pulsante "Invia" della UI. Cio' che conta resta il `<lastmod>`.
- **Promo autunno 2026** (attiva dal 03/08/2026): **tre** settimane a prezzo fisso, 1.540 € a settimana tutto incluso, saldo immediato e non rimborsabile. **Le scadenze sono due, e la differenza è voluta:**
  - 11→18 e 18→25 ottobre: prenotabili **fino al 30/09**.
  - 1→8 novembre (herfstvakantie fiamminga 2-8/11, si arriva la domenica prima): prenotabile **fino al 25/10**, perché le famiglie fiamminghe decidono tardi. Sono 7 notti: 2→8 novembre sarebbero 6.
  - Di conseguenza `PROMO.expires` (26/10) **non coincide** con la data nello snippet inline delle pagine (01/10): la fascia in cima al sito nomina solo le settimane di ottobre, quindi si spegne prima o mentirebbe. Non "allinearle": è una divergenza intenzionale.

  Vive in questi posti, da tenere allineati a mano:
  - *Fascia in cima al sito* — HTML statico in tutte le 130 pagine reali (fuori: `404.html`, `email-signature.html`, gli stub `refresh`). Si vede solo se `<html>` ha `class="has-promo"`; uno snippet inline nel `<head>` la toglie a scadenza. È inline e sincrono di proposito: nasconderla da JS dopo il primo paint farebbe saltare la pagina di 44px e il CLS non sarebbe più 0. Stile in `style.css` (`.promo-bar`, `--promo-h`).
  - *Motore di prenotazione* — oggetto `PROMO` in cima a `booking-engine/calendar.js`: date, prezzo, scadenza. Da lì escono i chip dedicati fra gli "available periods", il prezzo nel riepilogo e il blocco condizioni che **sostituisce** acconto 30% + rimborso a 21 giorni (le condizioni standard restano stampate sotto, non si nascondono).
  - *Contenuti promo dentro le pagine* (dal 04/08/2026, push mercati FR/BE): box `.promo-box` e testi `.promo-only` in `fr/blog/posts/beaches-lake-orta.html`, `fr/blog/posts/vacances-toussaint-lac-orta.html` e `blog/posts/ortameer-stranden-en-zwemplekken.html` (post in neerlandese), stili in `style.css` accanto a `.promo-bar`. Si spengono da soli via `has-promo` come la fascia, ma **alla rimozione della promo vanno tolti anche loro** (`grep -rl "promo-box\|promo-only\|promo-nov-only"`). L'articolo Toussaint resta valido anche senza offerta (è una guida a ottobre), va solo ripulito delle parti promo.
  - *Blocco novembre* — solo nel post NL: classe `has-promo-nov` sull'`<html>` e contenuti `.promo-nov-only`, con un **secondo** snippet inline nel `<head>` che la toglie il 26/10. Serve perché quel blocco deve sopravvivere alla fascia: `.has-promo-nov .promo-nov-only .promo-box` riaccende il box, che di suo dipende da `has-promo`.
  - **Per spegnerla in anticipo:** `PROMO.active = false` **e** togliere `has-promo`/`has-promo-nov` dagli `<html>`.
  - Le richieste arrivano con l'offerta in testa a `specialRequests` (più i campi `promo`/`promoPrice`): così finisce nella mail e nella colonna NOTE del foglio **senza ridistribuire l'Apps Script**, che ignorerebbe campi nuovi.
- **Chiusura invernale 2026/27** (dal 01/11/2026, voluta da Alberto): la villa è chiusa fino al **28/03/2027** e riapre ufficialmente il **29/03/2027**; d'inverno solo richieste su misura e soggiorni di medio termine via email. Si spegne tutto da solo il 29/03/2027, in tre posti:
  - *Card della chiusura* (dal 05/11/2026, prima era la fascia `.promo-bar` in cima, che Alberto trovava brutta e poco chiara) — `<aside class="season-card">` in tutte le pagine col menu, 4 lingue: nelle 4 home sta dentro `.hero__content` (`season-card--hero`, vetro scuro a destra dei bottoni su computer, sopra il titolo su telefono), nelle altre pagine compare in basso a sinistra dopo 1,2 s e si chiude con la × (`main.js` ricorda la chiusura in localStorage `vv-winter-2027-closed`). Si vede solo con la classe `has-winter` sull'`<html>`, che lo snippet inline nel `<head>` toglie dal 29/03/2027: alla riapertura sparisce da sola. Link: «See the calendar» (book.html della lingua) e l'articolo EN sul medio termine. La `.promo-bar` resta solo per `has-promo`. Script che ha fatto il cambio: `site_migrate.py` nello scratchpad della sessione (vale anche per i pacchetti in `scheduled-posts`).
  - *Menu a tre voci* (05/11/2026, Alberto: «non voglio così tanta roba lì dentro»): Home · Discover · Lake Orta (IT Scopri / Lago d'Orta, DE Entdecken / Ortasee, FR Découvrir / Lac d'Orta). Discover apre una tendina con la villa (discover.html), la storia e le FAQ; Lake Orta con Things to do (la voce stessa porta lì) e il Blog. Tendine `.nav__group` > `.nav__sub`, solo CSS (hover e focus-within, in fondo a `style.css`); voce del gruppo attiva con `nav__link--active`, la pagina aperta con `aria-current`. Nel menu del telefono ogni voce grande ha sotto una riga di voci piccole (`.mobile-menu__sub`, un `<p>` per non chiudere prima il `</div>` del menu). Il footer (`footer.js`) tiene tutte le pagine. Script del cambio: `site_menu.py` nello scratchpad della sessione. In home, subito dopo le tre card, la sezione `.home-ttd` con il ventaglio di biglietti e cartoline che porta a `things-to-do-lake-orta.html#drawer`. `style.css`, `main.js` e `footer.js` hanno un `?v=` uguale in tutte le pagine (max-age 600): cambiarlo quando cambia la card o il menu.
  - *Avviso sopra il calendario* — `.winter-note` nei 4 `book.html` (stili in `booking-engine/styles.css`), visibile solo con `has-winter`.
  - *Motore* — `WINTER.reopen` in `booking-engine/calendar.js`: `addWinterClosure()` blocca ogni notte prima del 29/03/2027, quindi il calendario si apre su marzo e i chip partono dal 29. Dopo quella data non blocca più nulla.
  - Gli articoli che v5 genera dal modello `christmas-new-year-lake-orta` si portano dietro fascia e snippet: fino al 29/03 è giusto, dopo restano nascosti. Per spegnere tutto prima: togliere `has-winter` dagli `<html>` e mettere `WINTER.reopen` a oggi.
- **Motion 2026** (ottobre 2026): transizioni, foto e loop video. Tutta la logica sta in fondo a `style.css` (blocco "MOTION 2026") e in `main.js`, quindi vale per tutte le pagine e le lingue senza toccare l'HTML:
  - *Transizioni fra pagine*: View Transitions cross-document (`@view-transition`), solo Chrome/Edge/Safari recenti; la nav resta ferma, la foto della card del blog "vola" nella testata dell'articolo (`vv-hero`, nome assegnato al clic da `main.js`). Partono solo su clic vero: una navigazione da script viene saltata dal browser (e' normale).
    Dal 27/12/2026 la regola `@view-transition` sta anche in un `<style>` nel `<head>` di ogni pagina, prima di
    `style.css`: solo nel file esterno Chrome spesso la leggeva tardi e saltava la transizione (3 riuscite su 14, ora
    14 su 14) con un `InvalidStateError` in console. Nelle pagine nuove non toglierlo.
  - *Rivelazioni*: `.vv-pre`/`.vv-in` messe da `main.js` solo sugli elementi sotto la piega (mai su cio' che e' gia' visibile: LCP invariato). Nav che si nasconde scendendo, barra di lettura negli articoli, visore a schermo intero per le foto degli articoli.
  - *Sezioni cinema* (`.vv-cinema`, `.page-header--cinema`, `.cta-banner--cinema`): loop video in `images/cinema/<nome>-{1920,1280,sq}.mp4` + poster AVIF/JPG. Sono **foto vere animate con Higgsfield (Seedance 2.0)** — si muovono solo acqua, foglie, nebbia — e montate in loop senza stacco (dissolvenza o avanti/indietro). Il video parte solo in vista (`video[data-vv-video]`), mai con Risparmio dati, 2G o `prefers-reduced-motion`. Nei post portano il badge "Foto animata".
  - *Foto nel blog*: `images/photos/<slug>-{800,1200,1800}.{avif,webp}` + `-1200.jpg`, dalla cartella Drive `VILLA VOLPE/FOTO` (Diego Cadei 2025, Vitti 2023, droni 2021). Markup: `<figure class="post-photo [post-photo--wide]"><div class="post-photo__frame"><picture>...</picture></div><figcaption>`. La testata degli articoli e' `<div class="post-hero [post-hero--compact|--narrow]"><div class="post-hero__frame">` (compact = foto di 800 px, che non vanno ingrandite).
  - Gli articoli che arrivano dal branch `scheduled-posts` o da v5 con la vecchia testata inline continuano a funzionare: per dar loro il nuovo look basta avvolgere la foto in `.post-hero` come sopra.
  - *Componenti degli articoli* (05/12/2026, articolo su Villa Crespi rifatto per Alberto: «così non va bene»): `<p class="post-hero__credit">` sotto la testata per il credito di una foto non nostra; `<aside class="post-facts">` «In breve» (4 dati + link con tocco da 44 px) subito sotto l'introduzione; `<figure class="route-map">` = acquerello (Higgsfield nano_banana_pro su una base disegnata dai dati OpenStreetMap, credito OSM obbligatorio nella didascalia) + percorso e punti in SVG esatti + etichette HTML tradotte + pulsanti «Indicazioni stradali» e «Verifica le date»; `post-photo--portrait` = ritratto in verticale a destra del testo (quadrato su telefono). Foto di persone reali solo con licenza libera (Commons) e credito, mai generate. Prima la copertina di Villa Crespi era una foto di Villa Volpe: ogni foto di un posto deve essere di quel posto.
  - **Villa Crespi si raggiunge in auto** (Alberto, 05/12/2026: «è una statale, non si va a piedi»): da Villa Volpe sono meno di un chilometro ma tutti lungo la statale, quindi mai «a piedi», «11 minuti a piedi» o «ritorno a piedi» in nessuna pagina e lingua; si scrive «2 minuti in auto» (e il taxi per chi vuole bere). Villa Crespi non sta negli elenchi «a piedi da Villa Volpe».
  - **Niente «spiaggia privata»** (Alberto, 05/12/2026: «SI CAMBIA»): la riva di Villa Volpe è un muro di pietra con i gradini nell'acqua, quindi «accesso privato al lago» / «private lake access» / «privater Seezugang» / «accès privé au lac» / «privétoegang tot het meer», anche nei dati per Google (LodgingBusiness, amenityFeature), nel manifest e in `content/pages/*.json`. Le spiagge pubbliche del lago restano spiagge.
  - **Dalla villa niente percorsi a piedi lungo la statale** (Alberto, 05/12/2026: «SI CAMBIA»): Bocciolo (2 min), Darbia (3 min), il parcheggio del Sacro Monte (3 min), Sant'Antonio, E-Bike e Tecnocar si raggiungono in auto; per Piazza Motta e i battelli «3 minuti in auto fino al parcheggio Prarondo, poi circa 8 minuti a piedi in discesa» (tempi Google Maps del 05/12/2026). Nel cassetto di «Cosa fare» questi posti hanno `data-drive`, non `data-walk`, e il contatore dice «a meno di 10 minuti d'auto». Resta «a piedi» solo Cà dal Rat, «9 minuti a piedi lungo la riva»: confermato da Alberto il 06/12/2026, anche se Google Maps passa da Via Novara; non riproporlo.
  - **Villa Crespi: solo dati con la fonte** (Alberto, 05/12/2026: «correggi tutto e cita le fonti corrette»). Verificati il 05/12/2026: 1° in 50 Top Italy Luxury 2027 (miglior ristorante italiano dentro un hotel, 2 dicembre 2026; primo anche 2023–2026), tre stelle nella Guida Michelin Italia 2027 (stelle 2003, 2006, 9 novembre 2022), Chef Mentor Award Guida Michelin Italia 2025, Tripadvisor 5° fine dining al mondo 2023 (comunicato Tripadvisor) e 3° fra i ristoranti di lusso 2019 (Sky TG24), storia da villacrespi.it/storia (Villa Pia, 1879, Baghdad, industriale tessile), orari da Relais & Châteaux (chiuso lunedì e martedì, chiusura 4–28 gennaio 2027), menu «Mettici l'anima» e «Itinerario» da villacrespi.it/menu. Link e date nell'elenco «Fonti» in fondo a `blog/posts/villa-crespi-miglior-ristorante-del-mondo.html` (classe `.post-sources`). Niente «Best of the Best 2026», «meno di 150 tre stelle al mondo» o piatti non presi dal menu ufficiale.
- **Soggiorno minimo** (dal 04/11/2026, deciso da Alberto): **5 notti tutto l'anno**, niente soggiorni da 3 o 4 notti (prima, dal 03/11, era 4 notti e 5 dal 1/8 al 21/10). Sta in `MIN_STAY` / `minNightsFor()` di `booking-engine/calendar.js` (validazione, periodi liberi e chip). v5 `/api/booking` rifiuta anche lui le richieste sotto le 5 notti (`RULES.minNights`). La scritta `.subtitle` sopra il calendario nei 4 `book.html` va cambiata insieme.
- **Giorno di arrivo di un altro ospite = partenza possibile** (27/12/2026, Alberto): il giorno di check-out è sempre
  vendibile, e anche il primo giorno occupato dopo le notti libere si può scegliere, ma solo come partenza
  (`canOnlyCheckOut()` in `booking-engine/calendar.js`, classe `.checkout-only`, con il minimo di notti rispettato).
- **Anti-bot del modulo di prenotazione** (ottobre 2026): Cloudflare Turnstile. Sitekey pubblica in `BOOKING_CONFIG.turnstileSiteKey` (`booking-engine/calendar.js`), secret solo su Vercel (`TURNSTILE_SECRET_KEY` di v5), che senza token valido risponde 403 `code: "turnstile"`. Il widget (`#turnstile-widget` dentro `#guest-form` nei 4 `book.html`) nasce al passo «Dati ospite», e' invisibile salvo quando Cloudflare chiede un click (`appearance: 'interaction-only'`, `compact` sotto i 300px). Il token va nel corpo del POST come `turnstileToken` e dopo ogni invio si rinnova. Se lo script non si carica o il widget va in errore l'ospite vede un messaggio con l'email (`showBookingNotice`), mai un errore muto. **Ordine dei rilasci:** prima il sito con la sitekey vera, poi (dopo 15-20 minuti di cache) v5 che pretende il token; al contrario si bloccano tutte le richieste.
- **Feed Instagram sopra il footer** (ottobre 2026): `js/ig-feed.js`, caricato in async da `footer.js` (quindi su tutte le pagine con `#site-footer`, nelle 4 lingue), stili nel blocco "INSTAGRAM" in fondo a `style.css`. Legge `GET https://villa-volpe-v5.vercel.app/api/public/instagram` (v5 fa da proxy alle immagini) solo quando il footer arriva a ~600px dallo schermo, e crea la sezione **solo a dati arrivati**: errore, timeout di 5 s o meno di 3 post = non compare nulla. 6 riquadri (3 se i post validi sono 3-5). Per provarlo in locale: `window.VV_IG_FEED_URL = '<url del JSON finto>'` prima di scendere al footer. Per spegnerlo: togliere le righe che caricano `js/ig-feed.js` in fondo a `footer.js`.
- **Pianta interattiva** (dal 04/11/2026, voluta da Alberto): sezione `#floor-plan` in cima alle 4 `discover.html`
  (prima di «Esterni», `section--alt`; le gallerie hanno ora gli id `outdoor`, `bedrooms`, `living`, `bathroom`).
  Immagine `images/plan/villa-volpe-plan.webp` (2048×1638): la pianta di `scripts/villa-plan.py` del repo v5
  (planimetria del manuale 2025 + foto + correzioni di Alberto del 04/11/2026) resa da `scripts/villa-plan-render.py`
  di v5; dal 05/11/2026 l'esterno segue la foto del drone (parcheggio sul tetto lastricato a est, senza auto, giardino triangolare
  con l'albero, muro di pietra in diagonale, scala di pietra al lago, vialetto e tavolo di legno a nord) e la lavatrice
  non è più disegnata. Dal 05/11/2026 sera l'immagine è il render del modello 3D di v5 (`scripts/pianta-3d`, texture
  fatte con Higgsfield dalle foto vere, porta, doccia, siepe, lastre e porfido corretti, ombrellone e tende) passato in
  Nano Banana Pro e riallineato al pixel, stessa inquadratura: si copia da `public/volpe-pianta.webp` di v5. L'inquadratura sta in `xy()`, quindi le coordinate dei punti restano quelle della planimetria
  (come `planXY` in v5); immagine, script e `style.css` hanno `?v=` nei link delle `discover.html`, da cambiare a ogni
  nuova pianta (cache di 10 minuti). **A ogni nuova pianta rilanciare anche `python3 tools/plan-sizes.py`**: dall'audit UI
  del 05/11/2026 `vv-plan.js` carica sui telefoni `villa-volpe-plan-1024.webp` / `-1536.webp` (srcset), che altrimenti
  resterebbero quelle della pianta vecchia. Punti (Alberto, 05/11/2026): 1 parcheggio, 2 soggiorno (due foto, `photos`, da
  scorrere con i puntini), 3 cucina (foto della cucina ad angolo), 4 camera 1 = nord-est col quadro dei pesci, 5 camera
  2 = sud con la portafinestra sul lago, 6 bagno, 7 ingresso con vista lago all'angolo dove scende la rampa (al posto
  della terrazza), 8 doccia esterna vicino all'angolo della casa (foto vera, `outdoor-shower-stone-sink`), 9 accesso
  privato al lago. Visore `js/vv-plan.js` (punti, testi nelle 4 lingue
  e foto delle gallerie, scheda accanto; la lente è stata tolta su richiesta di Alberto) e stili nel blocco «PIANTA INTERATTIVA» in fondo a `style.css`. Sul sito solo
  stanze ed esterni: niente punti tecnici (caldaia, quadro, router), che stanno solo nella guida ospiti di v5.
- **Things to do: «il cassetto dei biglietti»** (dal 04/11/2026, voluto da Alberto): le 14 «scelte di casa» sono i
  biglietti da visita veri che Alberto teneva in villa (scansione `VILLA VOLPE/volpe biglietti visita.pdf`).
  - *Cassetto* (`#drawer`, sopra la mappa): `js/ttd-drawer.js` costruisce il tavolo dalle
    schede `article[data-pick]` che hanno `img.ttd-card__img--card` (`images/things-to-do/cards/<id>.webp`). Desktop:
    carte sparse, trascinabili, «Mescola», filtri per categoria; telefono: fila da scorrere. Tocco → la carta si gira
    (`<dialog>`): distanza dalla villa, Chiama, Indicazioni, Sito, Sulla mappa (`window.VVTtd.focus(id)` di
    `things-to-do.js`), Condividi. Link diretto `#card-<id>`. Etichette nelle 4 lingue in `data-t-*` della sezione.
  - Sulla scheda: `data-maps` (Google Maps `?cid=`), `data-walk` / `data-drive` (minuti dalla villa), `data-pickup`
    (il taxi), `data-drawer-cat` (scheda in un'altra scheda del cassetto: i motoscafi stanno «sul lago»).
  - Scansioni: ritagliate e ridotte; coperti col colore della carta il vecchio sito di Venus (oggi un casinò) e il
    vecchio numero dell'e-bike; tagliato dal taxi il numero di Marcello (ditta chiusa). Esclusi Nordic Walking e la
    fotografa (non confermati) e i tre locali di Verbania (sono nella guida ospiti v5, non su questa pagina).
  - **La nostra n.1** (Alberto, 04/11/2026): Taverna Antico Agnello (Villa Nigra, Miasino; Lilli è amica di Alberto e
    accoglie gli ospiti di Villa Volpe). Scheda con `data-top`, prima di «Dove mangiare», a tutta riga; la sua foto
    della limonaia (dal sito di Villa Nigra, «Foto: Villa Nigra») fa da carta al centro del tavolo e riempie il
    riquadro `[data-top-slot]` in testa al cassetto. Tolto Hotel San Rocco
    (Alberto), L'Ustaria Cà dal Rat è «scelta di casa» (9 minuti a piedi lungo la riva).
  - **Testata** (`header.ttd-hero`, 04/11/2026 sera, Alberto: «troppo testo, doppia scritta»): solo l'H1 piccolo
    in alto («Things to do on Lake Orta», resta per Google), una frase grande («Our lake, card by card»), il pulsante
    «Open the drawer» e il ventaglio `[data-fan]` di 5 biglietti veri che spuntano dal bordo (ids nell'attributo,
    costruito da `ttd-drawer.js`, tocco = la carta si gira). Il vecchio paragrafo d'introduzione è in fondo
    (`p.ttd-about`, prima del link al blog); il cassetto apre con una riga sola (`h2.ttd-drawer__line`) e i numeri.
  - **Cartoline nel cassetto** (04/11/2026, Alberto: niente farmacia e officina sul tavolo, più posti belli): le schede
    con `data-postcard` (isola, Sacro Monte, Madonna del Sasso, Anello Indaco, Torre di Buccione, Qualba) vanno sul
    tavolo come cartoline, scheda «Cartoline»; i servizi `practical` (taxi) restano solo nella lista; farmacia e
    officina non sono più «scelte di casa». Tolta «Una giornata da locale» (Alberto: non ha senso). Immagine social
    `og-cartoline.jpg` (solo foto nostre o senza diritti, niente crediti da mettere).
  - Foto nelle schede `img.ttd-card__img` (`images/things-to-do/photos/`), solo dove la foto è davvero quel posto.
    Dal 04/11/2026 sono «cartoline»: `figure.ttd-postcard` (cornice, francobollo 🦊, timbro «Lago d'Orta»). Quelle
    prese da Wikimedia Commons (Sacro Monte CC0, Madonna del Sasso pubblico dominio, Torre di Buccione, Monte Mesma,
    Monte Falò, Mottarone, Villa Crespi, kayak, Anello Indaco: CC BY-SA) hanno il credito obbligatorio nel
    `figcaption` (autore → pagina del file, licenza → testo della licenza): non toglierlo. Senza foto vera, niente foto
    (museo dell'ombrello, Pescone, Cappella del Vago, parco Le Pigne).
    Immagine social `images/things-to-do/og-cassetto.jpg`. Filtri della mappa fissi in alto con i conteggi.
- **Audit UI/UX** (05/11/2026, skill ui-ux-pro-max, voluto da Alberto): cose da rispettare nelle pagine nuove.
  - *Struttura:* ogni pagina col menu ha `<a class="skip-link" href="#main">` subito dopo `<body>` (testo nella lingua) e il
    contenuto fra il menu del telefono e `<div id="site-footer">` dentro `<main id="main" tabindex="-1">`. Vale anche per
    gli articoli in coda in `scheduled-posts` e per il modello degli articoli di v5. Titoli senza salti (h1 → h2 → h3:
    dove la grafica vuole un h3 subito dopo l'h1 c'è un `<h2 class="sr-only">` letto solo dagli screen reader).
  - *Colori:* testi piccoli in oro con `--color-accent-text` (#7D6649, 5,2:1); `--color-accent` (#8B7355) solo per titoli
    grandi, filetti, logo e icone. Fondi col testo bianco (`.btn--accent`, hover dei bottoni, numeri della pianta) con
    `--color-accent-fill` (#897153, 4,6:1); nel modulo di prenotazione `--primary-color` è lo stesso #897153.
    `--color-text-muted` è #6E6E6E (era #9A9A9A, illeggibile).
  - *Prenotazione:* niente card fluttuante della chiusura nelle pagine col calendario (`body:has(.booking-widget)`); su
    telefono la card delle altre pagine è una barra bassa di due righe. Campi a 16px (sotto, iPhone zooma).
  - *Things to do:* icone SVG `.ttd-ico--<nome>` (maschere in fondo a `style.css`) al posto delle emoji in filtri, titoli,
    categorie, pin e bottoni del cassetto; restano la 🦊 della villa e la ★. Pin vicini raggruppati con
    leaflet.markercluster (unpkg, caricato da `things-to-do.js`); su telefono la mappa si sposta dopo un tocco.
  - *Media:* video d'apertura ricodificati (CRF 28: 4,4 MB su computer, 1,9 MB) + `hero-villa-2026-portrait.mp4` (9:16,
    1,5 MB) e poster verticale per i telefoni in verticale; foto della galleria e delle card del blog con varianti
    `-800/-1200.avif`; biglietti e cartoline del cassetto con `-360.webp`; pianta con `tools/plan-sizes.py`.
- **Revisione UX, SEO e funzionamento** (27/12/2026, voluta da Alberto; l'aspetto del sito non è cambiato, le proposte grafiche
  sono a parte). Regole nate da lì:
  - *Prenotazione:* un giorno si può scegliere solo se il calendario Google è stato letto, entro 12 mesi (`bookingHorizon()`)
    e dentro un periodo di almeno 5 notti; se Google non risponde i giorni restano spenti (`.closed`) e si vede l'email. Prima
    erano tutti «liberi». Settimana dal lunedì in IT/DE/FR (`WEEK_START`). L'errore sulle date resta finché non si sceglie di
    nuovo. A ogni passo il focus va sul titolo e lo scorrimento parte al fotogramma dopo (iPhone).
  - *In locale* il calendario è quindi tutto spento: per provarlo serve una risposta finta di `googleapis.com/calendar`.
  - *Contatori della home:* i numeri si scrivono nel formato della lingua (1,748 · 1.748 · 1&nbsp;748 · 4,92); `animateCounters()`
    li rimette identici alla fine. Prima in italiano si leggeva «491» come voto Airbnb.
  - *Voto Airbnb 4,92 e 690 ospiti:* stanno nei dati per Google di 42 pagine, nelle home e nei `book.html`. Si cambiano insieme.
  - *Testi:* l'accesso al lago non è alla stessa quota (chi è in carrozzina viene aiutato a richiesta); dal 1° novembre al
    28 marzo niente inviti a venire d'inverno senza dire che è solo su richiesta.
  - *Menu del telefono:* scorre se lo schermo è basso, da chiuso è `visibility: hidden`, da aperto `#main` e footer sono
    `inert`. Su iPad il primo tocco su «Scopri» o «Lago d'Orta» apre la tendina, il secondo va alla pagina.
  - *Video:* mai con «riduci movimento», Risparmio dati o 2G, anche negli script `video[data-inview]` dentro le pagine. Nelle
    testate il video è 2px più piccolo del poster: a pari misura Chrome lo contava come LCP (5,2 s invece di 2).
  - *Things to do:* `.ttd-drawer` ha un'altezza minima già nel CSS perché la lista sotto non salti: se il cassetto cambia
    altezza, aggiornarla. `VVMap.tapToMove()` (in `js/vv-map.js`) tiene ferma la mappa col dito, anche in home.
  - *Instagram:* la sezione si inserisce solo se il footer non è ancora sullo schermo (`insertOffscreen`).
  - *Lingue:* la guida completa è collegata nelle 4 lingue (hreflang) e l'articolo in neerlandese sta nel gruppo di
    `beaches-lake-orta`; `tools/build-sitemap.py` accetta anche `nl`.
  - `js/content-loader.js` non è più caricato: riscriveva home e Discover inglesi con i testi vecchi di `content/`.
  - *Versioni:* dopo ogni modifica a `style.css`, `main.js`, `footer.js`, `js/*.js` o al motore, cambiare il `?v=` in tutte le
    pagine (oggi `20261227ux` ovunque).
- **Prezzi nel motore di prenotazione** (dal 10/11/2026, voluti da Alberto): li calcola Villa Volpe v5 (prezzi a
  giornata, pagina Prezzi di v5) e `booking-engine/calendar.js` li mostra soltanto: sotto ogni giorno libero
  (`GET https://villa-volpe-v5.vercel.app/api/public/prices`), accanto alle notti scelte e nel riepilogo con totale e
  acconto (`/api/public/quote`, stessa tariffa del preventivo di Alberto, cane 120 €). La disponibilità resta quella del
  calendario Google. Se v5 non risponde o ha i prezzi spenti (503, `code: "off"`) il motore resta senza prezzi, come
  prima. La richiesta resta una richiesta: il preventivo lo manda Alberto. CORS: v5 accetta solo villa-volpe.com e
  localhost (in locale il calendario Google invece è bloccato dalla chiave, che vale solo per il dominio).
- **Clasp:** no (script in villa-volpe-scripts).
---
*Workspace multi-progetto — vedi `PROJECTS.md` nella radice. GitHub: gh=CryptoPannoz. 🔒 Niente credenziali nei file.*
