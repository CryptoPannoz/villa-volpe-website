/**
 * ═══════════════════════════════════════════════════════════
 * 🌐 calendar.js — Booking Engine v2 (Villa Volpe)
 * ═══════════════════════════════════════════════════════════
 *
 * Widget unificato: Calendario + Form ospiti + Policy + Conferma
 * Legge disponibilità da Google Calendar API,
 * evidenzia periodi liberi (soggiorno minimo, vedi MIN_STAY),
 * invia richieste a BookingRequest.gs via doPost.
 *
 * Flusso: Calendar → Guests → Policy/Summary → Confirmation
 *
 * Fix inclusi:
 *   - CORS risolto con fetch/text-plain
 *   - Checkout day disponibile (checkout avviene la mattina)
 *   - Giorno di arrivo di un altro ospite selezionabile come partenza (27/12/2026)
 *   - Gap liberi evidenziati visivamente
 * ═══════════════════════════════════════════════════════════
 */

// ── CONFIG (lato browser) ───────────────────────────────────
const BOOKING_CONFIG = {
  calendarId: 'be5a630aebb1f10d8e8bee8144948cda4b8227517394f8ff109a17c9424b6e57@group.calendar.google.com',
  apiKey: 'AIzaSyDkmWoTVEgonSPPTYrKIY9SuoodIVO4lpQ',
  // Accensione Villa Volpe v5: le richieste vanno a Neon (stesso doPost del v4, portato identico)
  webAppUrl: 'https://villa-volpe-v5.vercel.app/api/booking',
  // Prezzi a giornata calcolati da v5 (pagina Prezzi, dal 10/11/2026): /prices e /quote. Qui si mostrano soltanto.
  pricesApi: 'https://villa-volpe-v5.vercel.app/api/public',
  maxNightsToShow: 29,  // Gap > 29 notti non vengono mostrati nella lista
  maxGuests: 4,
  email: 'booking@villa-volpe.com',
  // Cloudflare Turnstile (anti-bot, vedi sotto): sitekey PUBBLICA del widget
  // "Villa Volpe prenotazioni" (account Cloudflare di Alberto, hostname
  // villa-volpe.com e www). Il secret sta solo su Vercel (TURNSTILE_SECRET_KEY di v5).
  // In locale la sitekey vera non funziona: per provare usare 1x00000000000000000000AA.
  turnstileSiteKey: '0x4AAAAAAFdxlq4pZgnIZlwS'
};


// ── SOGGIORNO MINIMO ────────────────────────────────────────
// Dal 04/11/2026 (deciso da Alberto): 5 notti tutto l'anno, niente soggiorni
// da 3 o 4 notti. Uguale in v5 (RULES.minNights), che rifiuta anche lui le
// richieste più corte. La scritta sopra il calendario nei 4 book.html va
// tenuta uguale.
var MIN_STAY = { nights: 5 };

function minNightsFor(checkIn) {
  return MIN_STAY.nights;
}


// ── PROMO ───────────────────────────────────────────────────
// Offerta autunno 2026: tre settimane a prezzo fisso, saldo immediato e
// nessun rimborso. Sostituisce le condizioni standard (acconto 30% + saldo
// 21 giorni prima) per queste sole date — vedi renderPromoPolicy().
//
// Ogni settimana ha la **sua** scadenza: le due di ottobre chiudono il
// 30/09, quella di novembre resta prenotabile fino al 25/10 perche' le
// famiglie fiamminghe decidono tardi. Quella settimana e' 1->8 novembre
// (domenica-domenica, come le altre due): la herfstvakantie fiamminga e'
// 2-8/11, quindi si arriva la domenica prima e si riparte l'ultimo giorno,
// a scuola il lunedi'. Da 2 a 8 novembre sarebbero 6 notti, non 7.
// `PROMO.expires` e' quindi la piu' lontana delle tre: spegne il motore
// quando non c'e' piu' nulla da vendere.
//
// Per spegnere tutto in anticipo: `active: false`.
// ⚠️ La fascia in cima al sito ha una scadenza **diversa e voluta**: lo
// snippet inline nell'<head> la toglie il 01/10, perche' il suo testo
// statico nomina solo le due settimane di ottobre e dopo sarebbe falso.
// La settimana di novembre vive nei chip del motore e nel post NL, che ha
// un suo interruttore (`has-promo-nov`). Vedi CLAUDE.md.
var PROMO = {
  active: true,
  expires: '2026-10-26T00:00:00+01:00',   // fine 25/10/2026 (CET, dopo il cambio ora)
  price: 1540,
  weeks: [
    { start: '2026-10-11', end: '2026-10-18', expires: '2026-10-01T00:00:00+02:00' },
    { start: '2026-10-18', end: '2026-10-25', expires: '2026-10-01T00:00:00+02:00' },
    { start: '2026-11-01', end: '2026-11-08', expires: '2026-10-26T00:00:00+01:00' }
  ]
};

function promoIsRunning() {
  return PROMO.active && Date.now() < Date.parse(PROMO.expires);
}

/** Una singola settimana e' ancora vendibile in promo? Le scadenze sono
 *  per-settimana; `PROMO.expires` resta il fallback se una non ce l'ha. */
function promoWeekLive(w) {
  return Date.now() < Date.parse(w.expires || PROMO.expires);
}

/** '2026-10-11' → Date locale a mezzanotte (evita lo shift UTC di new Date(str)) */
function promoParseDate(iso) {
  var p = iso.split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
}

/** Prezzo nel formato della lingua: €1,540 in EN, 1.540 € in IT/DE, 1 540 € in FR.
 *  `useGrouping: 'always'` non e' un vezzo: in italiano e tedesco il CLDR non
 *  raggruppa i numeri di quattro cifre, quindi verrebbe "1540 €" mentre la
 *  fascia in cima al sito scrive "1.540 €". Due prezzi scritti diversi nella
 *  stessa pagina sembrano due prezzi. */
function promoPrice() {
  try {
    return new Intl.NumberFormat(BOOKING_LOCALE, {
      style: 'currency', currency: 'EUR',
      minimumFractionDigits: 0, maximumFractionDigits: 0,
      useGrouping: 'always'
    }).format(PROMO.price);
  } catch (e) {
    return PROMO.price.toLocaleString(BOOKING_LOCALE) + ' €';
  }
}

/** La settimana promo che corrisponde esattamente alle date scelte, o null. */
function promoWeekFor(checkIn, checkOut) {
  if (!promoIsRunning() || !checkIn || !checkOut) return null;
  for (var i = 0; i < PROMO.weeks.length; i++) {
    var w = PROMO.weeks[i];
    if (!promoWeekLive(w)) continue;
    if (promoParseDate(w.start).toDateString() === checkIn.toDateString() &&
        promoParseDate(w.end).toDateString() === checkOut.toDateString()) {
      return w;
    }
  }
  return null;
}

/** Settimane promo ancora future e con tutte le notti libere. */
function promoBookableWeeks() {
  if (!promoIsRunning()) return [];
  var today = new Date();
  today.setHours(0, 0, 0, 0);

  return PROMO.weeks.filter(function(w) {
    if (!promoWeekLive(w)) return false;
    var start = promoParseDate(w.start);
    var end = promoParseDate(w.end);
    if (start < today) return false;
    // Stesso criterio della selezione manuale: check-in libero e nessuna
    // notte bloccata in mezzo (il giorno di check-out non conta, si libera
    // la mattina).
    return !isDateBlocked(start) && !hasBlockedDatesInRange(start, end);
  });
}


// ── CHIUSURA INVERNALE ──────────────────────────────────────
// Inverno 2026/27: la villa e' chiusa e riapre ufficialmente il 29/03/2027.
// Tutte le notti prima di `reopen` sono bloccate, quindi il primo check-in
// possibile e' il giorno di riapertura e il calendario si apre su marzo
// (jumpToFirstAvailableMonth). Dal 29/03 la funzione non blocca piu' nulla e
// resta solo Google Calendar. Avviso sopra il calendario e fascia in cima al
// sito si spengono da soli lo stesso giorno (classe `has-winter`).
// Richieste su misura e medio termine passano dall'email, non dal calendario.
var WINTER = { reopen: '2027-03-29' };

function addWinterClosure() {
  var reopen = dateFromISO(WINTER.reopen);
  var d = new Date();
  d.setHours(0, 0, 0, 0);
  while (d < reopen) {
    var dateStr = formatLocalISO(d);
    if (state.blockedDates.indexOf(dateStr) === -1) state.blockedDates.push(dateStr);
    d.setDate(d.getDate() + 1);
  }
}

// ── I18N (booking widget) ───────────────────────────────────
var BOOKING_LANG = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
if (['en', 'fr', 'de', 'it'].indexOf(BOOKING_LANG) === -1) BOOKING_LANG = 'en';
var WEEK_START = BOOKING_LANG === 'en' ? 0 : 1;   // in Italia, Germania e Francia la settimana parte dal lunedi'
var BOOKING_LOCALE = { en: 'en-US', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' }[BOOKING_LANG];

var I18N = {
  en: {
    noGaps: 'No available periods found. Please contact us directly.',
    gapsLoadError: 'Availability could not be loaded. Please email us directly at',
    dayHeaders: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    rangeUnavailable: 'Your selection includes unavailable dates. Please choose dates within the same available period.',
    selectDate: 'Select date',
    selectCheckout: 'Select checkout',
    hintCheckin: 'Select your check-in date',
    hintCheckout: 'Now select your check-out date',
    loadError: 'Unable to load availability. Please try again later.',
    connError: 'Connection error. Please refresh the page.',
    sending: 'Sending...',
    sendError: function(email) { return 'Error sending request. Please contact us at ' + email; },
    minStay: function(min, sel) { return 'Minimum stay: ' + min + ' nights. You selected ' + sel + '.'; },
    nightsAvailable: function(n) { return n + ' nights available'; },
    nights: function(n) { return n + ' night' + (n > 1 ? 's' : ''); },
    guests: function(a, c) {
      var s = a + ' adult' + (a > 1 ? 's' : '');
      if (c > 0) s += ', ' + c + ' child' + (c > 1 ? 'ren' : '');
      return s;
    },
    petsYes: 'Yes (€120 cleaning fee applies)',
    petsNo: 'No',
    ariaUnavailable: 'unavailable',
    ariaAvailable: 'available',
    ariaCheckin: 'selected as check-in',
    ariaCheckout: 'selected as check-out',
    ariaCheckoutOnly: 'available as check-out only',
    ariaInRange: 'part of the selected stay',
    checkoutOnly: function(d) { return d + ': check-out only'; },
    ariaGapSelect: function(from, to) { return 'Select availability from ' + from + ' to ' + to; },
    promoTag: 'Offer',
    promoNights: function(p) { return '7 nights · ' + p + ' all included'; },
    promoTerms: 'Pay in full on booking · non-refundable',
    promoSummaryLabel: 'Offer price',
    promoSummaryValue: function(p) { return p + ' — all included'; },
    promoPolicyTitle: 'Autumn offer — terms',
    promoPolicyIntro: 'For these dates the following terms apply instead of the standard payment and cancellation policy below.',
    promoPolicyItems: function(p) { return [
      '<strong>Price:</strong> ' + p + ' for 7 nights, cleaning and linen included',
      '<strong>Payment:</strong> full amount due on booking, not a 30% deposit',
      '<strong>Cancellation:</strong> non-refundable — no refund if you cancel or change dates',
      '<strong>Tourist tax:</strong> €1.00 per night per guest, still payable on arrival'
    ]; },
    promoRequestNote: function(p) { return 'AUTUMN OFFER — ' + p + ' for 7 nights, all included. Pay in full on booking, non-refundable.'; },
    mailSubject: 'Booking request',
    botCheckFailed: function(email) { return 'Our anti-spam check could not load (an ad blocker or a strict network can stop it). You can still book: write to us at ' + email + ' with your dates and number of guests.'; },
    botCheckRejected: function(email) { return 'The security check expired or did not succeed. Please send the request again; if it keeps failing, write to us at ' + email + '.'; },
    perNight: function(p) { return p + ' per night'; },
    priceLegend: 'Price per night for the whole villa',
    stayPrice: function(total, nightly) { return total + ' · ' + nightly + '/night'; },
    priceLabel: 'Price',
    priceDetail: function(n, nightly, dog) { return n + ' nights × ' + nightly + (dog ? ' + ' + dog + ' pet fee' : ''); },
    depositLabel: 'Deposit to confirm (30%)',
    fullLabel: 'Due on confirmation',
    botCheckInteract: 'Please complete the short security check below, then continue.'
  },
  fr: {
    noGaps: 'Aucune période disponible trouvée. Merci de nous contacter directement.',
    gapsLoadError: 'Impossible de charger les disponibilités. Écrivez-nous directement à',
    dayHeaders: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
    rangeUnavailable: 'Votre sélection inclut des dates indisponibles. Veuillez choisir des dates au sein d’une même période disponible.',
    selectDate: 'Choisir une date',
    selectCheckout: 'Choisir le départ',
    hintCheckin: 'Sélectionnez votre date d’arrivée',
    hintCheckout: 'Sélectionnez maintenant votre date de départ',
    loadError: 'Impossible de charger les disponibilités. Veuillez réessayer plus tard.',
    connError: 'Erreur de connexion. Veuillez actualiser la page.',
    sending: 'Envoi en cours...',
    sendError: function(email) { return 'Erreur lors de l’envoi de la demande. Merci de nous contacter à ' + email; },
    minStay: function(min, sel) { return 'Séjour minimum : ' + min + ' nuits. Vous en avez sélectionné ' + sel + '.'; },
    nightsAvailable: function(n) { return n + ' nuits disponibles'; },
    nights: function(n) { return n + ' nuit' + (n > 1 ? 's' : ''); },
    guests: function(a, c) {
      var s = a + ' adulte' + (a > 1 ? 's' : '');
      if (c > 0) s += ', ' + c + ' enfant' + (c > 1 ? 's' : '');
      return s;
    },
    petsYes: 'Oui (frais de ménage de 120 €)',
    petsNo: 'Non',
    ariaUnavailable: 'indisponible',
    ariaAvailable: 'disponible',
    ariaCheckin: 'sélectionné comme arrivée',
    ariaCheckout: 'sélectionné comme départ',
    ariaCheckoutOnly: 'disponible uniquement comme départ',
    ariaInRange: 'compris dans le séjour choisi',
    checkoutOnly: function(d) { return d + ' : départ uniquement'; },
    ariaGapSelect: function(from, to) { return 'Sélectionner la disponibilité du ' + from + ' au ' + to; },
    promoTag: 'Offre',
    promoNights: function(p) { return '7 nuits · ' + p + ' tout compris'; },
    promoTerms: 'Paiement intégral à la réservation · non remboursable',
    promoSummaryLabel: 'Prix de l’offre',
    promoSummaryValue: function(p) { return p + ' — tout compris'; },
    promoPolicyTitle: 'Offre d’automne — conditions',
    promoPolicyIntro: 'Pour ces dates, les conditions suivantes remplacent la politique de paiement et d’annulation standard ci-dessous.',
    promoPolicyItems: function(p) { return [
      '<strong>Prix :</strong> ' + p + ' pour 7 nuits, ménage et linge inclus',
      '<strong>Paiement :</strong> intégralité due à la réservation, et non un acompte de 30 %',
      '<strong>Annulation :</strong> non remboursable — aucun remboursement en cas d’annulation ou de changement de dates',
      '<strong>Taxe de séjour :</strong> 1,00 € par nuit et par personne, à régler sur place'
    ]; },
    promoRequestNote: function(p) { return 'OFFRE AUTOMNE — ' + p + ' pour 7 nuits, tout compris. Paiement intégral à la réservation, non remboursable.'; },
    mailSubject: 'Demande de réservation',
    botCheckFailed: function(email) { return 'Notre contrôle anti-spam n’a pas pu se charger (un bloqueur de publicité ou un réseau strict peut l’empêcher). Vous pouvez quand même réserver : écrivez-nous à ' + email + ' en indiquant vos dates et le nombre de personnes.'; },
    botCheckRejected: function(email) { return 'La vérification de sécurité a expiré ou n’a pas abouti. Veuillez renvoyer la demande ; si le problème persiste, écrivez-nous à ' + email + '.'; },
    perNight: function(p) { return p + ' la nuit'; },
    priceLegend: 'Prix par nuit pour toute la villa',
    stayPrice: function(total, nightly) { return total + ' · ' + nightly + '/nuit'; },
    priceLabel: 'Prix',
    priceDetail: function(n, nightly, dog) { return n + ' nuits × ' + nightly + (dog ? ' + ' + dog + ' animal' : ''); },
    depositLabel: 'Acompte pour confirmer (30 %)',
    fullLabel: 'À payer à la confirmation',
    botCheckInteract: 'Veuillez compléter la courte vérification de sécurité ci-dessous, puis continuer.'
  },
  de: {
    noGaps: 'Keine verfügbaren Zeiträume gefunden. Bitte kontaktieren Sie uns direkt.',
    gapsLoadError: 'Verfügbarkeit konnte nicht geladen werden. Schreiben Sie uns direkt an',
    dayHeaders: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    rangeUnavailable: 'Ihre Auswahl enthält nicht verfügbare Daten. Bitte wählen Sie Daten innerhalb desselben verfügbaren Zeitraums.',
    selectDate: 'Datum wählen',
    selectCheckout: 'Abreise wählen',
    hintCheckin: 'Wählen Sie Ihr Anreisedatum',
    hintCheckout: 'Wählen Sie nun Ihr Abreisedatum',
    loadError: 'Verfügbarkeit konnte nicht geladen werden. Bitte versuchen Sie es später erneut.',
    connError: 'Verbindungsfehler. Bitte laden Sie die Seite neu.',
    sending: 'Wird gesendet...',
    sendError: function(email) { return 'Fehler beim Senden der Anfrage. Bitte kontaktieren Sie uns unter ' + email; },
    minStay: function(min, sel) { return 'Mindestaufenthalt: ' + min + ' Nächte. Sie haben ' + sel + ' gewählt.'; },
    nightsAvailable: function(n) { return n + ' Nächte verfügbar'; },
    nights: function(n) { return n + (n > 1 ? ' Nächte' : ' Nacht'); },
    guests: function(a, c) {
      var s = a + (a > 1 ? ' Erwachsene' : ' Erwachsener');
      if (c > 0) s += ', ' + c + (c > 1 ? ' Kinder' : ' Kind');
      return s;
    },
    petsYes: 'Ja (120 € Reinigungsgebühr)',
    petsNo: 'Nein',
    ariaUnavailable: 'nicht verfügbar',
    ariaAvailable: 'verfügbar',
    ariaCheckin: 'als Anreise ausgewählt',
    ariaCheckout: 'als Abreise ausgewählt',
    ariaCheckoutOnly: 'nur als Abreise verfügbar',
    ariaInRange: 'im gewählten Aufenthalt',
    checkoutOnly: function(d) { return d + ': nur Abreise'; },
    ariaGapSelect: function(from, to) { return 'Verfügbarkeit vom ' + from + ' bis ' + to + ' auswählen'; },
    promoTag: 'Angebot',
    promoNights: function(p) { return '7 Nächte · ' + p + ' alles inklusive'; },
    promoTerms: 'Vollständige Zahlung bei Buchung · nicht erstattbar',
    promoSummaryLabel: 'Angebotspreis',
    promoSummaryValue: function(p) { return p + ' — alles inklusive'; },
    promoPolicyTitle: 'Herbst-Angebot — Bedingungen',
    promoPolicyIntro: 'Für diese Daten gelten die folgenden Bedingungen anstelle der unten stehenden Standard-Zahlungs- und Stornierungsbedingungen.',
    promoPolicyItems: function(p) { return [
      '<strong>Preis:</strong> ' + p + ' für 7 Nächte, Endreinigung und Wäsche inklusive',
      '<strong>Zahlung:</strong> Gesamtbetrag bei Buchung fällig, keine Anzahlung von 30 %',
      '<strong>Stornierung:</strong> nicht erstattbar — keine Rückerstattung bei Stornierung oder Datumsänderung',
      '<strong>Kurtaxe:</strong> 1,00 € pro Nacht und Person, weiterhin vor Ort zu zahlen'
    ]; },
    promoRequestNote: function(p) { return 'HERBST-ANGEBOT — ' + p + ' für 7 Nächte, alles inklusive. Vollständige Zahlung bei Buchung, nicht erstattbar.'; },
    mailSubject: 'Buchungsanfrage',
    botCheckFailed: function(email) { return 'Unsere Anti-Spam-Prüfung konnte nicht geladen werden (ein Werbeblocker oder ein strenges Netzwerk kann sie verhindern). Sie können trotzdem buchen: Schreiben Sie uns an ' + email + ' mit Ihren Reisedaten und der Anzahl der Gäste.'; },
    botCheckRejected: function(email) { return 'Die Sicherheitsprüfung ist abgelaufen oder fehlgeschlagen. Bitte senden Sie die Anfrage erneut; wenn es weiterhin nicht klappt, schreiben Sie uns an ' + email + '.'; },
    perNight: function(p) { return p + ' pro Nacht'; },
    priceLegend: 'Preis pro Nacht für die ganze Villa',
    stayPrice: function(total, nightly) { return total + ' · ' + nightly + '/Nacht'; },
    priceLabel: 'Preis',
    priceDetail: function(n, nightly, dog) { return n + ' Nächte × ' + nightly + (dog ? ' + ' + dog + ' Haustier' : ''); },
    depositLabel: 'Anzahlung zur Bestätigung (30 %)',
    fullLabel: 'Fällig bei Bestätigung',
    botCheckInteract: 'Bitte schließen Sie die kurze Sicherheitsprüfung unten ab und fahren Sie dann fort.'
  },
  it: {
    noGaps: 'Nessun periodo disponibile trovato. Contattaci direttamente.',
    gapsLoadError: 'Impossibile caricare le disponibilità. Scrivici direttamente a',
    dayHeaders: ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'],
    rangeUnavailable: 'La tua selezione include date non disponibili. Scegli date all\u2019interno dello stesso periodo disponibile.',
    selectDate: 'Seleziona la data',
    selectCheckout: 'Seleziona il check-out',
    hintCheckin: 'Seleziona la data di check-in',
    hintCheckout: 'Ora seleziona la data di check-out',
    loadError: 'Impossibile caricare le disponibilit\u00e0. Riprova pi\u00f9 tardi.',
    connError: 'Errore di connessione. Ricarica la pagina.',
    sending: 'Invio in corso...',
    sendError: function(email) { return 'Errore nell\u2019invio della richiesta. Contattaci a ' + email; },
    minStay: function(min, sel) { return 'Soggiorno minimo: ' + min + ' notti. Ne hai selezionate ' + sel + '.'; },
    nightsAvailable: function(n) { return n + ' notti disponibili'; },
    nights: function(n) { return n + (n > 1 ? ' notti' : ' notte'); },
    guests: function(a, c) {
      var s = a + (a > 1 ? ' adulti' : ' adulto');
      if (c > 0) s += ', ' + c + (c > 1 ? ' bambini' : ' bambino');
      return s;
    },
    petsYes: 'S\u00ec (supplemento pulizie di 120 \u20ac)',
    petsNo: 'No',
    ariaUnavailable: 'non disponibile',
    ariaAvailable: 'disponibile',
    ariaCheckin: 'selezionato come check-in',
    ariaCheckout: 'selezionato come check-out',
    ariaCheckoutOnly: 'disponibile solo come check-out',
    ariaInRange: 'nel soggiorno scelto',
    checkoutOnly: function(d) { return d + ': solo check-out'; },
    ariaGapSelect: function(from, to) { return 'Seleziona la disponibilit\u00e0 dal ' + from + ' al ' + to; },
    promoTag: 'Offerta',
    promoNights: function(p) { return '7 notti \u00b7 ' + p + ' tutto incluso'; },
    promoTerms: 'Saldo immediato alla prenotazione \u00b7 non rimborsabile',
    promoSummaryLabel: 'Prezzo offerta',
    promoSummaryValue: function(p) { return p + ' \u2014 tutto incluso'; },
    promoPolicyTitle: 'Offerta autunno \u2014 condizioni',
    promoPolicyIntro: 'Per queste date valgono le condizioni qui sotto, al posto della politica standard di pagamento e cancellazione riportata pi\u00f9 in basso.',
    promoPolicyItems: function(p) { return [
      '<strong>Prezzo:</strong> ' + p + ' per 7 notti, pulizie finali e biancheria incluse',
      '<strong>Pagamento:</strong> saldo dell\u2019intero importo alla prenotazione, non l\u2019acconto del 30%',
      '<strong>Cancellazione:</strong> non rimborsabile \u2014 nessun rimborso in caso di disdetta o cambio date',
      '<strong>Tassa di soggiorno:</strong> 1,00 \u20ac a notte a persona, comunque da versare in loco'
    ]; },
    promoRequestNote: function(p) { return 'OFFERTA AUTUNNO \u2014 ' + p + ' per 7 notti, tutto incluso. Saldo immediato alla prenotazione, non rimborsabile.'; },
    mailSubject: 'Richiesta di prenotazione',
    botCheckFailed: function(email) { return 'Il controllo anti-spam non si \u00e8 caricato (pu\u00f2 bloccarlo un ad blocker o una rete aziendale). Puoi prenotare lo stesso: scrivici a ' + email + ' con le date e il numero di ospiti.'; },
    botCheckRejected: function(email) { return 'La verifica di sicurezza \u00e8 scaduta o non \u00e8 riuscita. Invia di nuovo la richiesta; se non funziona, scrivici a ' + email + '.'; },
    perNight: function(p) { return p + ' a notte'; },
    priceLegend: 'Prezzo a notte per tutta la villa',
    stayPrice: function(total, nightly) { return total + ' · ' + nightly + '/notte'; },
    priceLabel: 'Prezzo',
    priceDetail: function(n, nightly, dog) { return n + ' notti × ' + nightly + (dog ? ' + ' + dog + ' animale' : ''); },
    depositLabel: 'Acconto per confermare (30%)',
    fullLabel: 'Da pagare alla conferma',
    botCheckInteract: 'Completa la breve verifica di sicurezza qui sotto, poi continua.'
  }
};
var T = I18N[BOOKING_LANG];


// ── STATE ───────────────────────────────────────────────────

var state = {
  currentMonth: new Date(),
  checkInDate: null,
  checkOutDate: null,
  blockedDates: [],
  availableGaps: [],   // Array di { start: Date, end: Date, nights: number }
  calendarLoaded: false,
  hasAutoJumpedToAvailability: false,
  prices: {},          // 'AAAA-MM-GG' → € a notte (solo le notti libere e in vendita, da v5)
  quotes: {},          // preventivi già chiesti a v5, per chiave date+ospiti+animale
  guestData: {
    name: '',
    email: '',
    phone: '',
    adults: 2,
    children: 0,
    pets: 'no',
    requests: ''
  }
};


// ── INIT ────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', function() {
  addWinterClosure();
  renderCalendar();
  setupEventListeners();
  loadBlockedDates();
  loadPrices();
  loadTurnstile();
});


// ═══════════════════════════════════════════════════════════
// PREZZI (Villa Volpe v5)
// ═══════════════════════════════════════════════════════════
// Dal 10/11/2026 i prezzi a giornata li decide v5 (pagina Prezzi): il sito li
// mostra soltanto, sotto ogni giorno libero e nel riepilogo. La richiesta resta
// una richiesta: il preventivo lo manda Alberto, con la stessa tariffa.
// Se v5 non risponde, o ha i prezzi spenti (503, code «off»), il motore resta
// com'era: niente prezzi, nessun errore per l'ospite.

function priceText(eur) {
  return new Intl.NumberFormat(BOOKING_LOCALE, { style: 'currency', currency: 'EUR', maximumFractionDigits: eur % 1 ? 2 : 0, useGrouping: 'always' }).format(eur);
}

function loadPrices() {
  var from = new Date();
  var to = new Date();
  to.setDate(to.getDate() + 399); // v5 ne da' al massimo 400 per volta
  fetch(BOOKING_CONFIG.pricesApi + '/prices?from=' + formatLocalISO(from) + '&to=' + formatLocalISO(to))
    .then(function(r) { return r.ok ? r.json() : null; })
    .then(function(data) {
      if (!data || !data.ok || !data.days) return;
      data.days.forEach(function(d) { if (d.free && d.p) state.prices[d.d] = d.p; });
      addPriceLegend();
      renderCalendar();
      updateDateDisplay();
    })
    .catch(function() { /* senza prezzi il motore funziona come prima */ });
}

function addPriceLegend() {
  var legend = document.querySelector('.calendar-legend');
  if (!legend || document.getElementById('legend-price')) return;
  var item = document.createElement('div');
  item.className = 'legend-item legend-item--price';
  item.id = 'legend-price';
  item.innerHTML = '<span class="legend-price">€</span> ' + T.priceLegend;
  legend.appendChild(item);
}

/** Il preventivo di v5 per date, ospiti e animale (una sola richiesta per combinazione). */
function fetchQuote(checkIn, checkOut, guests, dog) {
  var key = formatLocalISO(checkIn) + '_' + formatLocalISO(checkOut) + '_' + guests + '_' + (dog ? 1 : 0);
  if (!state.quotes[key]) {
    state.quotes[key] = fetch(BOOKING_CONFIG.pricesApi + '/quote?checkin=' + formatLocalISO(checkIn) + '&checkout=' + formatLocalISO(checkOut) + '&guests=' + guests + '&dog=' + (dog ? 1 : 0))
      .then(function(r) { return r.json(); })
      .then(function(q) { return q && q.ok ? q : null; })
      .catch(function() { return null; });
  }
  return state.quotes[key];
}

/** Accanto alle notti scelte: prezzo del soggiorno e a notte. */
function renderStayPrice() {
  var box = document.getElementById('nights-display');
  if (!box) return;
  var el = document.getElementById('nights-price');
  if (!el) {
    el = document.createElement('div');
    el.id = 'nights-price';
    el.className = 'nights-price';
    box.appendChild(el);
  }
  el.textContent = '';
  if (!state.checkInDate || !state.checkOutDate || !Object.keys(state.prices).length) return;
  if (promoWeekFor(state.checkInDate, state.checkOutDate)) return;
  var ci = state.checkInDate, co = state.checkOutDate;
  fetchQuote(ci, co, 2, false).then(function(q) {
    if (!q || state.checkInDate !== ci || state.checkOutDate !== co) return;
    el.textContent = T.stayPrice(priceText(q.stay), priceText(q.nightly));
  });
}

/** Nel riepilogo: prezzo del soggiorno (con l'animale) e acconto, da v5. */
function renderQuoteSummary() {
  ['v5-price-row', 'v5-deposit-row'].forEach(function(id) { var r = document.getElementById(id); if (r) r.remove(); });
  var card = document.querySelector('.summary-card');
  if (!card || !Object.keys(state.prices).length) return;
  if (promoWeekFor(state.checkInDate, state.checkOutDate)) return;
  var g = state.guestData;
  var guests = (Number(g.adults) || 0) + (Number(g.children) || 0);
  fetchQuote(state.checkInDate, state.checkOutDate, guests || 2, g.pets === 'yes').then(function(q) {
    if (!q || document.getElementById('v5-price-row')) return;
    var row = document.createElement('div');
    row.id = 'v5-price-row';
    row.className = 'summary-row summary-row--price';
    row.innerHTML = '<span>' + T.priceLabel + '</span><strong>' + priceText(q.total)
      + '<small>' + T.priceDetail(q.nights, priceText(q.nightly), q.dog ? priceText(q.dog) : '') + '</small></strong>';
    var dep = document.createElement('div');
    dep.id = 'v5-deposit-row';
    dep.className = 'summary-row';
    dep.innerHTML = '<span>' + (q.payment.kind === 'deposit' ? T.depositLabel : T.fullLabel) + '</span><strong>' + priceText(q.payment.now) + '</strong>';
    var note = card.querySelector('.summary-row--note');
    card.insertBefore(row, note);
    card.insertBefore(dep, note);
  });
}


// ═══════════════════════════════════════════════════════════
// ANTI-BOT (Cloudflare Turnstile)
// ═══════════════════════════════════════════════════════════
//
// v5 rifiuta (403) le richieste senza un token Turnstile valido: prima un
// curl qualsiasi creava righe, email e notifiche. Widget "managed" con
// appearance 'interaction-only': di solito non si vede e non chiede nulla;
// compare nel form dei dati ospite (#turnstile-widget) solo se Cloudflare
// vuole un click. Lo disegniamo quando l'ospite arriva a quel passo, cosi'
// e' visibile se serve.
//
// Il token dura 5 minuti e vale una volta: Turnstile lo rinnova da solo quando
// scade, e dopo ogni invio ne chiediamo uno nuovo. Se lo script non si carica
// (ad blocker, rete aziendale, Cloudflare giu') l'ospite vede un messaggio con
// l'email, mai un errore muto.
// Niente formStartedAt del v4: confronta l'orologio del browser con quello del
// server e scarterebbe in silenzio le richieste vere.

var turnstileState = {
  status: 'loading',    // loading → ready, oppure failed (lo script non arriva)
  widgetId: null,
  wanted: false,        // l'ospite e' arrivato al form: disegnare appena pronto
  error: null,          // errore del widget (Turnstile riprova da solo)
  interactive: false,   // Cloudflare chiede un click nel widget
  waiters: []
};

function loadTurnstile() {
  var s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=vvTurnstileReady';
  s.async = true;
  s.onerror = function() {
    turnstileState.status = 'failed';
    turnstileProblem();
  };
  document.head.appendChild(s);
}

window.vvTurnstileReady = function() {
  turnstileState.status = 'ready';
  if (turnstileState.wanted) renderTurnstile();
};

function renderTurnstile() {
  turnstileState.wanted = true;
  if (turnstileState.status === 'failed') return turnstileProblem();
  if (turnstileState.status !== 'ready' || turnstileState.widgetId !== null) return;
  try {
    turnstileState.widgetId = window.turnstile.render('#turnstile-widget', {
      sitekey: BOOKING_CONFIG.turnstileSiteKey,
      action: 'booking',   // v5 lo controlla in siteverify
      language: BOOKING_LANG,
      theme: 'light',
      // 'flexible' vuole almeno 300px: sul telefono il form e' piu' stretto e lo taglierebbe
      size: document.getElementById('turnstile-widget').offsetWidth < 300 ? 'compact' : 'flexible',
      appearance: 'interaction-only',
      callback: function(token) {
        turnstileState.error = null;
        turnstileState.interactive = false;
        hideBookingNotice('guests');
        var waiters = turnstileState.waiters;
        turnstileState.waiters = [];
        waiters.forEach(function(fn) { fn(token); });
      },
      'before-interactive-callback': function() {
        // serve un click: il widget compare nel form, e chi aspetta il token (l'invio) non deve aspettare per niente
        turnstileState.interactive = true;
        document.getElementById('turnstile-widget').classList.add('turnstile-widget--shown');
        var waiters = turnstileState.waiters;
        turnstileState.waiters = [];
        waiters.forEach(function(fn) { fn(''); });
      },
      'after-interactive-callback': function() { turnstileState.interactive = false; },
      'error-callback': function(code) {
        turnstileState.error = String(code || 'error');
        turnstileProblem();
        return true;   // gestito: Turnstile riprova da solo (retry 'auto')
      },
      'unsupported-callback': function() {
        turnstileState.error = 'unsupported';
        turnstileProblem();
      }
    });
  } catch (e) {
    console.error('Turnstile:', e);
    turnstileState.status = 'failed';
    turnstileProblem();
  }
}

/** Lo script o il widget non funzionano: messaggio con l'email nel form, e chi aspetta un token riceve ''. */
function turnstileProblem() {
  if (turnstileState.wanted) showBookingNotice('guests', T.botCheckFailed(bookingMailLink()));
  var waiters = turnstileState.waiters;
  turnstileState.waiters = [];
  waiters.forEach(function(fn) { fn(''); });
}

/** Token valido adesso, o '' se non c'e' (ancora in corso, scaduto, errore). */
function currentTurnstileToken() {
  if (!window.turnstile || turnstileState.widgetId === null) return '';
  try {
    return window.turnstile.isExpired(turnstileState.widgetId) ? '' : (window.turnstile.getResponse(turnstileState.widgetId) || '');
  } catch (e) {
    return '';
  }
}

/** Promise con il token: subito se c'e', altrimenti aspetta il widget fino a timeoutMs ('' se non arriva). */
function getTurnstileToken(timeoutMs) {
  return new Promise(function(resolve) {
    var token = currentTurnstileToken();
    if (token) return resolve(token);
    // script assente, widget in errore o in attesa di un click: inutile aspettare
    if (turnstileState.status === 'failed' || turnstileState.error || turnstileState.interactive) return resolve('');
    renderTurnstile();
    var done = false;
    var timer = setTimeout(function() { finish(''); }, timeoutMs);
    function finish(t) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(t);
    }
    turnstileState.waiters.push(finish);
  });
}

/** Il token e' stato usato (o rifiutato): se ne chiede uno nuovo per il prossimo invio. */
function resetTurnstile() {
  if (!window.turnstile || turnstileState.widgetId === null) return;
  try { window.turnstile.reset(turnstileState.widgetId); } catch (e) { /* al prossimo invio si riprova */ }
}

/** Link all'email della villa, con oggetto e date gia' scritti. */
function bookingMailLink() {
  var subject = T.mailSubject;
  if (state.checkInDate && state.checkOutDate) {
    subject += ' ' + formatDateForSheet(state.checkInDate) + ' - ' + formatDateForSheet(state.checkOutDate);
  }
  return '<a href="mailto:' + BOOKING_CONFIG.email + '?subject=' + encodeURIComponent(subject) + '">' + BOOKING_CONFIG.email + '</a>';
}

/** Messaggio dentro un passo: nel form sopra il widget, nel riepilogo sopra il pulsante di invio. */
function showBookingNotice(stepName, html) {
  var anchor = document.getElementById(stepName === 'guests' ? 'turnstile-widget' : 'send-request');
  if (!anchor) return;
  var id = 'booking-notice-' + stepName;
  var el = document.getElementById(id);
  if (!el) {
    el = document.createElement('p');
    el.id = id;
    el.className = 'booking-notice';
    el.setAttribute('role', 'alert');
    anchor.parentNode.insertBefore(el, anchor);
  }
  el.innerHTML = html;
  el.hidden = false;
}

function hideBookingNotice(stepName) {
  var el = document.getElementById('booking-notice-' + stepName);
  if (el) el.hidden = true;
}


// ═══════════════════════════════════════════════════════════
// AVAILABLE GAPS CALCULATION
// ═══════════════════════════════════════════════════════════

/**
 * Dopo aver caricato le date bloccate, calcola i periodi
 * consecutivi liberi abbastanza lunghi per il soggiorno minimo del loro
 * primo giorno (minNightsFor): se non basta arrivare il primo giorno, non
 * basta nessun altro, perche' le notti che restano sono di meno.
 * Guarda avanti 12 mesi da oggi.
 */
function calculateAvailableGaps() {
  var today = new Date();
  today.setHours(0, 0, 0, 0);

  var endDate = bookingHorizon();

  state.availableGaps = [];
  var gapStart = null;

  var current = new Date(today);
  while (current <= endDate) {
    var dateStr = formatLocalISO(current);
    var blocked = state.blockedDates.indexOf(dateStr) >= 0;

    if (!blocked) {
      if (!gapStart) {
        gapStart = new Date(current);
      }
    } else {
      if (gapStart) {
        var gapEnd = new Date(current);
        var nights = Math.round((gapEnd - gapStart) / (1000 * 60 * 60 * 24));
        if (nights >= minNightsFor(gapStart)) {
          state.availableGaps.push({
            start: new Date(gapStart),
            end: new Date(gapEnd),
            nights: nights
          });
        }
        gapStart = null;
      }
    }
    current.setDate(current.getDate() + 1);
  }

  // Chiudi l'ultimo gap se aperto
  if (gapStart) {
    var nights = Math.round((endDate - gapStart) / (1000 * 60 * 60 * 24));
    if (nights >= minNightsFor(gapStart)) {
      state.availableGaps.push({
        start: new Date(gapStart),
        end: new Date(endDate),
        nights: nights
      });
    }
  }

  renderAvailableGapsList();
}

/**
 * Verifica se una data è dentro un gap disponibile (≥ soggiorno minimo)
 */
function isInAvailableGap(date) {
  var d = new Date(date);
  d.setHours(0, 0, 0, 0);
  for (var i = 0; i < state.availableGaps.length; i++) {
    var gap = state.availableGaps[i];
    if (d >= gap.start && d < gap.end) {
      return true;
    }
  }
  return false;
}

/**
 * Renderizza la lista dei prossimi periodi disponibili
 * sotto il calendario
 */
function renderAvailableGapsList() {
  var container = document.getElementById('available-gaps');
  if (!container) return;

  if (state.availableGaps.length === 0) {
    container.innerHTML = '<p class="no-gaps">' + T.noGaps + '</p>';
    return;
  }

  // Le settimane in offerta vanno in cima, con il loro chip dedicato: sono da
  // 7 notti e quindi non coincidono mai con i blocchi da 5 generati sotto.
  var promoWeeks = promoBookableWeeks();

  // Spezza i gap in blocchi da suggestedNights (5). Con l'offerta attiva ne
  // mostriamo meno, altrimenti la lista diventa una colonna di sei bottoni.
  var suggestedNights = 5;
  var maxBlocks = promoWeeks.length ? 2 : 3;
  var blocks = [];
  var today = new Date();
  today.setHours(0, 0, 0, 0);

  for (var i = 0; i < state.availableGaps.length && blocks.length < maxBlocks; i++) {
    var gap = state.availableGaps[i];
    if (gap.end <= today) continue;

    // Punto di partenza: oggi se il gap è già iniziato, altrimenti inizio gap
    var blockStart = gap.start < today ? new Date(today) : new Date(gap.start);

    while (blocks.length < maxBlocks) {
      var blockEnd = new Date(blockStart);
      blockEnd.setDate(blockEnd.getDate() + suggestedNights);

      // Se il blocco sfora il gap, prendi quello che resta (solo se basta per il minimo)
      if (blockEnd > gap.end) {
        var remainingNights = Math.round((gap.end - blockStart) / (1000 * 60 * 60 * 24));
        if (remainingNights >= minNightsFor(blockStart)) {
          blocks.push({ start: new Date(blockStart), end: new Date(gap.end), nights: remainingNights, gapIndex: i });
        }
        break;
      }

      blocks.push({ start: new Date(blockStart), end: new Date(blockEnd), nights: suggestedNights, gapIndex: i });
      blockStart = new Date(blockEnd);
    }
  }

  var html = '';
  for (var w = 0; w < promoWeeks.length; w++) {
    var ps = promoParseDate(promoWeeks[w].start);
    var pe = promoParseDate(promoWeeks[w].end);
    html += '<button type="button" class="gap-chip gap-chip--promo" data-start="' + ps.toISOString() + '" data-end="' + pe.toISOString() + '" aria-label="' + T.ariaGapSelect(formatDateDisplay(ps), formatDateDisplay(pe)) + '">'
      + '<span class="gap-chip__body">'
      + '<span class="gap-dates">' + formatDateShort(ps) + ' → ' + formatDateShort(pe) + '</span>'
      + '<span class="gap-nights">' + T.promoNights(promoPrice()) + '</span>'
      + '<span class="gap-promo-terms">' + T.promoTerms + '</span>'
      + '</span>'
      + '<span class="gap-promo-tag">' + T.promoTag + '</span>'
      + '</button>';
  }

  for (var b = 0; b < blocks.length; b++) {
    var block = blocks[b];
    html += '<button type="button" class="gap-chip" data-gap-index="' + block.gapIndex + '" data-start="' + block.start.toISOString() + '" data-end="' + block.end.toISOString() + '">'
      + '<span class="gap-dates">'
      + formatDateShort(block.start) + ' → ' + formatDateShort(block.end)
      + '</span>'
      + '<span class="gap-nights">' + T.nightsAvailable(block.nights) + '</span>'
      + '</button>';
  }

  container.innerHTML = html;

  // Click su un blocco: naviga al mese corrispondente
  container.querySelectorAll('.gap-chip').forEach(function(chip) {
    chip.addEventListener('click', function() {
      var startDate = new Date(this.dataset.start);
      var endDate = new Date(this.dataset.end);
      state.currentMonth = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
      state.checkInDate = startDate;
      state.checkOutDate = endDate;
      hideDateError();
      updateDateDisplay();
      renderCalendar();
    });
  });
}


// ═══════════════════════════════════════════════════════════
// CALENDAR RENDERING
// ═══════════════════════════════════════════════════════════

function renderCalendar() {
  var grid = document.getElementById('calendar-grid');
  var monthDisplay = document.getElementById('current-month');

  var year = state.currentMonth.getFullYear();
  var month = state.currentMonth.getMonth();

  // #current-month e' aria-live: si riscrive solo se il mese cambia, o si ripeterebbe a ogni giorno scelto
  var monthText = state.currentMonth.toLocaleDateString(BOOKING_LOCALE, { month: 'long', year: 'numeric' });
  if (monthDisplay.textContent !== monthText) monthDisplay.textContent = monthText;
  updateMonthButtons();

  // La griglia si ricostruisce a ogni scelta: chi usa la tastiera deve ritrovarsi sullo stesso giorno
  var focusedDate = grid.contains(document.activeElement) ? document.activeElement.dataset.date : null;
  grid.innerHTML = '';

  // Day headers
  var dayHeaders = T.dayHeaders.slice(WEEK_START).concat(T.dayHeaders.slice(0, WEEK_START));
  dayHeaders.forEach(function(day) {
    var header = document.createElement('div');
    header.className = 'calendar-day header';
    header.textContent = day;
    grid.appendChild(header);
  });

  var firstDay = (new Date(year, month, 1).getDay() - WEEK_START + 7) % 7;
  var daysInMonth = new Date(year, month + 1, 0).getDate();

  // Empty cells before month starts
  for (var i = 0; i < firstDay; i++) {
    var empty = document.createElement('div');
    empty.className = 'calendar-day empty';
    grid.appendChild(empty);
  }

  var today = new Date();
  today.setHours(0, 0, 0, 0);

  var checkoutOnlyDay = null;

  // Day cells
  for (var day = 1; day <= daysInMonth; day++) {
    var date = new Date(year, month, day);
    var dayCell = document.createElement('button');
    dayCell.className = 'calendar-day';
    dayCell.type = 'button';
    dayCell.textContent = day;
    dayCell.dataset.date = formatLocalISO(date);

    var isPast = date < today;
    var isBlocked = isDateBlocked(date);
    // Libero davvero solo a calendario letto e dentro un periodo di almeno il soggiorno minimo: se Google non
    // risponde, o il buco e' di 2-3 notti, il giorno resta spento (prima si sceglieva e falliva dopo).
    var isClosed = !(state.calendarLoaded && isInAvailableGap(date));

    if (canOnlyCheckOut(date)) {
      // Giorno di arrivo di un altro ospite: la notte e' presa, ma la mattina si puo' partire
      checkoutOnlyDay = date;
      dayCell.classList.add('checkout-only');
      dayCell.setAttribute('aria-label', formatDateDisplay(date) + ' ' + T.ariaCheckoutOnly);
      dayCell.addEventListener('click', (function(d) {
        return function() { selectDate(d); };
      })(new Date(date)));
    } else if (isPast || isBlocked || isClosed) {
      // gia' scelto come partenza: resta spento (non puo' diventare un arrivo) ma non barrato
      var isChosenCheckout = state.checkOutDate && date.toDateString() === state.checkOutDate.toDateString();
      if (!isChosenCheckout) dayCell.classList.add(isPast || isDateBooked(date) ? 'blocked' : 'closed');
      dayCell.disabled = true;
      dayCell.setAttribute('aria-label', formatDateDisplay(date) + ' ' + T.ariaUnavailable);
    } else {
      dayCell.classList.add('available');
      dayCell.setAttribute('aria-label', formatDateDisplay(date) + ' ' + T.ariaAvailable);

      // prezzo a notte di v5 sotto il numero del giorno
      var nightPrice = state.prices[dayCell.dataset.date];
      if (nightPrice) {
        dayCell.classList.add('has-price');
        dayCell.innerHTML = '<span class="day-num">' + day + '</span><span class="day-price">' + priceText(nightPrice) + '</span>';
        dayCell.setAttribute('aria-label', formatDateDisplay(date) + ' ' + T.ariaAvailable + ', ' + T.perNight(priceText(nightPrice)));
      }

      dayCell.classList.add('in-gap');

      dayCell.addEventListener('click', (function(d) {
        return function() { selectDate(d); };
      })(new Date(date)));
    }

    if (date.toDateString() === today.toDateString()) {
      dayCell.classList.add('today');
    }

    // Selected dates
    if (state.checkInDate && date.toDateString() === state.checkInDate.toDateString()) {
      dayCell.classList.add('selected', 'checkin-selected');
      dayCell.setAttribute('aria-pressed', 'true');
      dayCell.setAttribute('aria-label', formatDateDisplay(date) + ' ' + T.ariaCheckin);
    }
    if (state.checkOutDate && date.toDateString() === state.checkOutDate.toDateString()) {
      dayCell.classList.add('selected', 'checkout-selected');
      dayCell.setAttribute('aria-pressed', 'true');
      dayCell.setAttribute('aria-label', formatDateDisplay(date) + ' ' + T.ariaCheckout);
    }

    // Range between check-in and check-out
    if (state.checkInDate && state.checkOutDate) {
      if (date > state.checkInDate && date < state.checkOutDate) {
        dayCell.classList.add('in-range');
        dayCell.setAttribute('aria-label', formatDateDisplay(date) + ' ' + T.ariaInRange);
      }
    }

    grid.appendChild(dayCell);
  }

  if (focusedDate) {
    var focusTarget = grid.querySelector('[data-date="' + focusedDate + '"]');
    // una partenza «solo check-out» si spegne appena scelta: il focus passa al pulsante per continuare
    if (!focusTarget || focusTarget.disabled) focusTarget = document.getElementById('continue-to-guests');
    if (focusTarget && !focusTarget.disabled) focusTarget.focus({ preventScroll: true });
  }

  // Scelto l'arrivo, il suggerimento dice quale giorno vale solo come partenza
  var hint = document.getElementById('selection-hint');
  if (hint && state.checkInDate && !state.checkOutDate) {
    hint.textContent = T.hintCheckout + (checkoutOnlyDay ? ' · ' + T.checkoutOnly(formatDateDisplay(checkoutOnlyDay)) : '');
  }

  // Se il calendario è caricato, aggiorna il loading state
  if (state.calendarLoaded) {
    var loader = document.getElementById('calendar-loader');
    if (loader) loader.style.display = 'none';
  }
}


/** Avanti e indietro solo fra il mese di oggi e l'ultimo che si puo' vendere. */
function updateMonthButtons() {
  var prev = document.getElementById('prev-month');
  var next = document.getElementById('next-month');
  function index(d) { return d.getFullYear() * 12 + d.getMonth(); }
  var hadFocus = document.activeElement;
  prev.disabled = index(state.currentMonth) <= index(new Date());
  next.disabled = index(state.currentMonth) >= index(bookingHorizon());
  if (hadFocus === prev && prev.disabled) next.focus({ preventScroll: true });
  if (hadFocus === next && next.disabled) prev.focus({ preventScroll: true });
}

function changeMonth(step) {
  // sempre dal primo del mese: dal 31 gennaio, setMonth(+1) saltava a marzo
  state.currentMonth = new Date(state.currentMonth.getFullYear(), state.currentMonth.getMonth() + step, 1);
  renderCalendar();
}


// ═══════════════════════════════════════════════════════════
// DATE SELECTION
// ═══════════════════════════════════════════════════════════

function selectDate(date) {
  hideDateError();

  if (!state.checkInDate || (state.checkInDate && state.checkOutDate)) {
    // Primo click o reset: setta check-in
    state.checkInDate = date;
    state.checkOutDate = null;
  } else if (state.checkInDate && !state.checkOutDate) {
    // Secondo click: setta check-out
    if (date < state.checkInDate) {
      state.checkOutDate = state.checkInDate;
      state.checkInDate = date;
    } else if (date.toDateString() === state.checkInDate.toDateString()) {
      // Click sulla stessa data: reset
      state.checkInDate = null;
      updateDateDisplay();
      renderCalendar();
      return;
    } else {
      state.checkOutDate = date;
    }

    // Validazione: minimo notti (dipende dal giorno di arrivo)
    var nights = calculateNights(state.checkInDate, state.checkOutDate);
    var minNights = minNightsFor(state.checkInDate);
    if (nights < minNights) {
      showDateError(T.minStay(minNights, nights));
      state.checkOutDate = null;
    }

    // Validazione: nessuna data bloccata nel range
    if (state.checkOutDate && hasBlockedDatesInRange(state.checkInDate, state.checkOutDate)) {
      showDateError(T.rangeUnavailable);
      state.checkInDate = null;
      state.checkOutDate = null;
    }
  }

  updateDateDisplay();
  renderCalendar();
}

function showDateError(message) {
  var errorEl = document.getElementById('date-error');
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.style.display = 'flex';
  }
}

// Niente timer: spariva dopo 5 secondi, a volte prima che si riuscisse a leggerlo. Si toglie alla scelta successiva.
function hideDateError() {
  var errorEl = document.getElementById('date-error');
  if (errorEl) errorEl.style.display = 'none';
}

function updateDateDisplay() {
  var checkInDisplay = document.getElementById('checkin-display');
  var checkOutDisplay = document.getElementById('checkout-display');
  var nightsDisplay = document.getElementById('nights-display');
  var nightsCount = document.getElementById('nights-count');
  var continueBtn = document.getElementById('continue-to-guests');

  checkInDisplay.textContent = state.checkInDate
    ? formatDateDisplay(state.checkInDate)
    : T.selectDate;

  if (state.checkOutDate) {
    checkOutDisplay.textContent = formatDateDisplay(state.checkOutDate);
    nightsCount.textContent = calculateNights(state.checkInDate, state.checkOutDate);
    nightsDisplay.style.display = 'block';
    renderStayPrice();
    continueBtn.disabled = false;
  } else {
    checkOutDisplay.textContent = state.checkInDate ? T.selectCheckout : T.selectDate;
    nightsDisplay.style.display = 'none';
    continueBtn.disabled = true;
  }

  // Hint sotto il calendario
  var hint = document.getElementById('selection-hint');
  if (hint) {
    if (!state.checkInDate) {
      hint.textContent = T.hintCheckin;
    } else if (!state.checkOutDate) {
      hint.textContent = T.hintCheckout;
    } else {
      hint.textContent = '';
    }
  }
}


// ═══════════════════════════════════════════════════════════
// BLOCKED DATES (Google Calendar API)
// ═══════════════════════════════════════════════════════════

function loadBlockedDates() {
  var timeMin = new Date().toISOString();
  var timeMax = new Date();
  timeMax.setMonth(timeMax.getMonth() + 12);   // lo stesso limite di bookingHorizon()

  var url = 'https://www.googleapis.com/calendar/v3/calendars/'
    + encodeURIComponent(BOOKING_CONFIG.calendarId)
    + '/events?key=' + BOOKING_CONFIG.apiKey
    + '&timeMin=' + timeMin
    + '&timeMax=' + timeMax.toISOString()
    + '&singleEvents=true'
    + '&orderBy=startTime';

  // Mostra loader
  var loader = document.getElementById('calendar-loader');
  if (loader) loader.style.display = 'flex';

  fetch(url)
    .then(function(response) { return response.json(); })
    .then(function(data) {
      if (data.error || !data.items) {
        console.error('Calendar API Error:', data.error);
        showCalendarError(T.loadError);
        return;
      }

      if (data.items) {
        data.items.forEach(function(event) {
          var startDate, endDate;

          if (event.start.date) {
            // giorni interi: data locale, non mezzanotte UTC (che in America cade il giorno prima)
            startDate = dateFromISO(event.start.date);
            endDate = dateFromISO(event.end.date);
          } else if (event.start.dateTime) {
            startDate = new Date(event.start.dateTime);
            endDate = new Date(event.end.dateTime);
          }

          if (startDate && endDate) {
            startDate.setHours(0, 0, 0, 0);
            endDate.setHours(0, 0, 0, 0);

            // Block from check-in to day BEFORE checkout
            // Checkout day is available (checkout happens in the morning)
            var currentDate = new Date(startDate);
            while (currentDate < endDate) {
              var dateStr = formatLocalISO(currentDate);
              if (state.blockedDates.indexOf(dateStr) === -1) {
                state.blockedDates.push(dateStr);
              }
              currentDate.setDate(currentDate.getDate() + 1);
            }
          }
        });
      }

      state.calendarLoaded = true;
      calculateAvailableGaps();
      jumpToFirstAvailableMonth();
      renderCalendar();
    })
    .catch(function(error) {
      console.error('Error loading availability:', error);
      showCalendarError(T.connError);
    });
}

function showCalendarError(message) {
  var loader = document.getElementById('calendar-loader');
  if (loader) {
    loader.innerHTML = '<span class="loader-error">' + message + '</span>';
  }

  var gaps = document.getElementById('available-gaps');
  if (gaps) {
    gaps.innerHTML = '<p class="no-gaps">' + T.gapsLoadError + ' <a href="mailto:' + BOOKING_CONFIG.email + '">' + BOOKING_CONFIG.email + '</a>.</p>';
  }
}

function jumpToFirstAvailableMonth() {
  if (state.hasAutoJumpedToAvailability || !state.availableGaps.length) return;

  var firstGap = state.availableGaps[0];
  state.currentMonth = new Date(firstGap.start.getFullYear(), firstGap.start.getMonth(), 1);
  state.hasAutoJumpedToAvailability = true;
}


// ═══════════════════════════════════════════════════════════
// SEND BOOKING REQUEST
// ═══════════════════════════════════════════════════════════

function sendBookingRequest() {
  var nights = calculateNights(state.checkInDate, state.checkOutDate);
  var totalGuests = state.guestData.adults + state.guestData.children;

  var sendButton = document.getElementById('send-request');
  var originalText = sendButton.textContent;
  sendButton.textContent = T.sending;
  sendButton.disabled = true;

  // L'offerta viaggia dentro specialRequests, non in un campo suo: cosi'
  // finisce nella mail e nella colonna NOTE del foglio senza dover
  // ridistribuire l'Apps Script (BookingHandler.gs ignorerebbe un campo nuovo).
  var promoWeek = promoWeekFor(state.checkInDate, state.checkOutDate);
  var requests = state.guestData.requests || '';
  if (promoWeek) {
    requests = T.promoRequestNote(promoPrice()) + (requests ? '\n\n' + requests : '');
  }

  var bookingData = {
    guestName: state.guestData.name,
    guestEmail: state.guestData.email,
    guestPhone: state.guestData.phone,
    checkIn: formatDateForSheet(state.checkInDate),
    checkOut: formatDateForSheet(state.checkOutDate),
    nights: nights,
    adults: state.guestData.adults,
    children: state.guestData.children,
    totalGuests: totalGuests,
    pets: state.guestData.pets,
    promo: promoWeek ? 'autumn-2026' : '',
    promoPrice: promoWeek ? PROMO.price : '',
    specialRequests: requests,
    // lingua della pagina (en/it/de/fr): v5 la mette in maiuscolo; senza, ogni richiesta risultava in inglese
    language: BOOKING_LANG
  };

  hideBookingNotice('policy');
  function restoreButton() {
    sendButton.textContent = originalText;
    sendButton.disabled = false;
  }

  // Prima il token Turnstile (di solito e' gia' pronto): senza, v5 risponde 403.
  getTurnstileToken(15000).then(function(token) {
    if (!token) {
      restoreButton();
      if (turnstileState.interactive) {
        // Cloudflare vuole un click: il widget sta nel form dei dati, si torna li'
        goToStep('guests');
        showBookingNotice('guests', T.botCheckInteract);
      } else {
        showBookingNotice('policy', T.botCheckFailed(bookingMailLink()));
      }
      return;
    }
    bookingData.turnstileToken = token;

    // v5 risponde con CORS: leggiamo l'esito invece di mostrare sempre la conferma (con l'Apps Script e
    // mode 'no-cors' la risposta era illeggibile, anche quando le date non erano piu' disponibili).
    return fetch(BOOKING_CONFIG.webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bookingData)
    })
    .then(function(res) { return res.json(); })
    .then(function(out) {
      resetTurnstile();   // il token vale una volta: un nuovo invio ne usa uno fresco
      if (out && out.code === 'turnstile') {
        restoreButton();
        showBookingNotice('policy', T.botCheckRejected(bookingMailLink()));
        return;
      }
      if (!out || out.result !== 'success') throw new Error((out && out.error) || 'Booking request failed');
      // Google Analytics 4: la richiesta di prenotazione inviata è l'evento chiave del sito (key event in GA4).
      // Solo dati del soggiorno, niente nome o email dell'ospite.
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'generate_lead', {
          lead_source: 'booking_form',
          currency: 'EUR',
          nights: nights,
          guests: totalGuests,
          pets: state.guestData.pets === 'yes' ? 'yes' : 'no',
          promo: promoWeek ? 'autumn-2026' : 'none',
          check_in_month: formatLocalISO(state.checkInDate).slice(0, 7),
          language: BOOKING_LANG
        });
      }
      document.getElementById('confirmation-email').textContent = state.guestData.email;
      restoreButton();   // per «Fai un'altra prenotazione»: restava «Invio in corso...»
      goToStep('confirmation');
    });
  })
  .catch(function(error) {
    resetTurnstile();
    console.error('Error:', error);
    restoreButton();
    showBookingNotice('policy', T.sendError(bookingMailLink()));
  });
}


// ═══════════════════════════════════════════════════════════
// EVENT LISTENERS
// ═══════════════════════════════════════════════════════════

function setupEventListeners() {
  // Calendar navigation
  document.getElementById('prev-month').addEventListener('click', function() {
    changeMonth(-1);
  });

  document.getElementById('next-month').addEventListener('click', function() {
    changeMonth(1);
  });

  // Step 1 → Step 2: Continue to guests
  document.getElementById('continue-to-guests').addEventListener('click', function() {
    goToStep('guests');
  });

  // Guest count validation
  var adultsSelect = document.getElementById('num-adults');
  var childrenSelect = document.getElementById('num-children');
  var warningDiv = document.getElementById('guest-limit-warning');

  function validateGuestCount() {
    var total = (parseInt(adultsSelect.value) || 0) + (parseInt(childrenSelect.value) || 0);
    warningDiv.style.display = total > BOOKING_CONFIG.maxGuests ? 'flex' : 'none';
    return total <= BOOKING_CONFIG.maxGuests;
  }

  adultsSelect.addEventListener('change', validateGuestCount);
  childrenSelect.addEventListener('change', validateGuestCount);

  // Step 2 → Step 3: Continue to policy
  document.getElementById('continue-to-policy').addEventListener('click', function() {
    var guestForm = document.getElementById('guest-form');
    if (!guestForm.checkValidity()) { guestForm.reportValidity(); return; }
    if (!validateGuestCount()) {
      // sul telefono l'avviso era fuori schermo e il pulsante sembrava non fare nulla
      adultsSelect.focus({ preventScroll: true });
      warningDiv.scrollIntoView({ block: 'center' });
      return;
    }

    state.guestData = {
      name: document.getElementById('guest-name').value,
      email: document.getElementById('guest-email').value,
      phone: document.getElementById('guest-phone').value,
      adults: parseInt(document.getElementById('num-adults').value),
      children: parseInt(document.getElementById('num-children').value),
      pets: document.getElementById('pets').value,
      requests: document.getElementById('special-requests').value
    };

    updateSummary();
    goToStep('policy');
  });

  // Policy acceptance
  document.getElementById('accept-policy').addEventListener('change', function(e) {
    document.getElementById('send-request').disabled = !e.target.checked;
  });

  // Send request
  document.getElementById('send-request').addEventListener('click', sendBookingRequest);
}


// ═══════════════════════════════════════════════════════════
// STEP NAVIGATION & SUMMARY
// ═══════════════════════════════════════════════════════════

function goToStep(stepName) {
  document.querySelectorAll('.step').forEach(function(step) {
    step.classList.remove('active');
  });
  document.getElementById('step-' + stepName).classList.add('active');
  // il widget anti-bot nasce nel form dei dati ospite, quando e' visibile
  if (stepName === 'guests') renderTurnstile();

  // Update progress indicator
  var steps = ['calendar', 'guests', 'policy', 'confirmation'];
  var currentIndex = steps.indexOf(stepName);
  document.querySelectorAll('.progress-step').forEach(function(el, idx) {
    el.classList.remove('active', 'completed');
    if (idx < currentIndex) el.classList.add('completed');
    if (idx === currentIndex) el.classList.add('active');
  });

  // Il focus va sul titolo del passo (altrimenti restava sul pulsante sparito) e la pagina torna in cima al modulo.
  // Lo scorrimento parte al fotogramma dopo: su iPhone, chiesto insieme al cambio di altezza, non si muoveva.
  var heading = document.querySelector('#step-' + stepName + ' h2');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  var widget = document.querySelector('.booking-widget');
  if (widget) {
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(function() {
      widget.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    });
  }
}

function updateSummary() {
  document.getElementById('summary-checkin').textContent = formatDateDisplay(state.checkInDate);
  document.getElementById('summary-checkout').textContent = formatDateDisplay(state.checkOutDate);

  var nights = calculateNights(state.checkInDate, state.checkOutDate);
  document.getElementById('summary-nights').textContent = T.nights(nights);

  document.getElementById('summary-guests').textContent = T.guests(state.guestData.adults, state.guestData.children);
  document.getElementById('summary-name').textContent = state.guestData.name;
  document.getElementById('summary-email').textContent = state.guestData.email;
  document.getElementById('summary-pets').textContent =
    state.guestData.pets === 'yes' ? T.petsYes : T.petsNo;

  renderPromoTerms();
  renderQuoteSummary();
}


/**
 * Se le date scelte sono una settimana in offerta, il riepilogo mostra il
 * prezzo fisso e le condizioni dell'offerta.
 *
 * Le condizioni promo (saldo subito, niente rimborso) contraddicono quelle
 * standard stampate nella pagina (acconto 30%, rimborso fino a 21 giorni
 * prima): il blocco va quindi in cima a .policy-section e dice a chiare
 * lettere che sostituisce quelle sotto. Non le nascondiamo, cosi' l'ospite
 * vede entrambe e non puo' dire di non essere stato avvisato.
 */
function renderPromoTerms() {
  var week = promoWeekFor(state.checkInDate, state.checkOutDate);
  var price = promoPrice();

  // Il riquadro va rifatto a ogni passaggio: l'ospite puo' tornare indietro
  // e cambiare le date, e allora l'offerta non vale piu'.
  var oldRow = document.getElementById('promo-summary-row');
  if (oldRow) oldRow.remove();
  var oldBlock = document.getElementById('promo-policy-block');
  if (oldBlock) oldBlock.remove();

  var note = document.getElementById('summary-pricing-note');
  if (note) {
    if (!note.dataset.standardText) note.dataset.standardText = note.textContent;
    note.textContent = week ? T.promoSummaryValue(price) : note.dataset.standardText;
  }

  if (!week) return;

  var card = document.querySelector('.summary-card');
  if (card) {
    var row = document.createElement('div');
    row.id = 'promo-summary-row';
    row.className = 'summary-row summary-row--promo';
    row.innerHTML = '<span>' + T.promoSummaryLabel + '</span><strong>' + price + '</strong>';
    card.appendChild(row);
  }

  var policy = document.querySelector('.policy-section');
  if (policy) {
    var items = T.promoPolicyItems(price).map(function(li) { return '<li>' + li + '</li>'; }).join('');
    var block = document.createElement('div');
    block.id = 'promo-policy-block';
    block.className = 'promo-policy';
    block.innerHTML = '<h3>' + T.promoPolicyTitle + '</h3>'
      + '<p class="promo-policy__intro">' + T.promoPolicyIntro + '</p>'
      + '<ul>' + items + '</ul>';
    policy.insertBefore(block, policy.firstChild);
  }
}

function resetWidget() {
  state.checkInDate = null;
  state.checkOutDate = null;
  state.guestData = { name: '', email: '', phone: '', adults: 2, children: 0, pets: 'no', requests: '' };
  document.getElementById('guest-form').reset();
  document.getElementById('accept-policy').checked = false;
  document.getElementById('send-request').disabled = true;
  document.getElementById('guest-limit-warning').style.display = 'none';
  hideDateError();
  updateDateDisplay();
  goToStep('calendar');
  renderCalendar();
}


// ═══════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════

function formatDateDisplay(date) {
  return date.toLocaleDateString(BOOKING_LOCALE, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateShort(date) {
  return date.toLocaleDateString(BOOKING_LOCALE, { month: 'short', day: 'numeric' });
}

function formatDateForSheet(date) {
  var dd = String(date.getDate()).padStart(2, '0');
  var mm = String(date.getMonth() + 1).padStart(2, '0');
  return dd + '/' + mm + '/' + date.getFullYear();
}

// Date come giorni del calendario, nel fuso del visitatore. toISOString() le convertiva in UTC: in Italia la
// mezzanotte locale è ancora il giorno prima in UTC, e ogni soggiorno risultava spostato indietro di un giorno
// (bloccato il giorno prima dell'arrivo, libera l'ultima notte).
function formatLocalISO(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

function dateFromISO(value) {
  var parts = value.split('-');
  return new Date(+parts[0], +parts[1] - 1, +parts[2]);
}

function calculateNights(checkIn, checkOut) {
  // Math.round e non Math.ceil: la notte del cambio d'ora (ultima domenica di ottobre) dura 25 ore e con ceil
  // 25→28 ottobre risultava 4 notti invece di 3 (a marzo, 23 ore, ceil andava bene per caso)
  return Math.round(Math.abs(checkOut - checkIn) / (1000 * 60 * 60 * 24));
}

/** Fin dove si leggono le date occupate: 12 mesi da oggi. Dopo non si sa se una notte e' libera, quindi non si vende. */
function bookingHorizon() {
  var d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() + 12);
  return d;
}

function isDateBooked(date) {
  return state.blockedDates.indexOf(formatLocalISO(date)) >= 0;
}

/** Notte che non si puo' vendere: occupata, oppure oltre il limite letto dal calendario. */
function isDateBlocked(date) {
  return isDateBooked(date) || date >= bookingHorizon();
}

/**
 * Il primo giorno occupato dopo le notti libere: ci arriva un altro ospite, quindi non ci si dorme, ma ci si puo'
 * fermare fino alla mattina. Vale solo mentre si sceglie la partenza, e solo se il soggiorno raggiunge il minimo.
 */
function canOnlyCheckOut(date) {
  if (!state.checkInDate || state.checkOutDate || date <= state.checkInDate || !isDateBlocked(date)) return false;
  return calculateNights(state.checkInDate, date) >= minNightsFor(state.checkInDate)
    && !hasBlockedDatesInRange(state.checkInDate, date);
}

function hasBlockedDatesInRange(startDate, endDate) {
  var current = new Date(startDate);
  current.setDate(current.getDate() + 1);
  while (current < endDate) {
    if (isDateBlocked(current)) return true;
    current.setDate(current.getDate() + 1);
  }
  return false;
}
