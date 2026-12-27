/* ============================================
   VILLA VOLPE — Main JavaScript
   ============================================ */

(function () {
  'use strict';

  // ---------- Navigation scroll effect ----------
  const nav = document.getElementById('nav');
  let lastScroll = 0;

  function handleScroll() {
    const currentScroll = window.scrollY;
    if (currentScroll > 50) {
      nav.classList.add('nav--scrolled');
    } else {
      nav.classList.remove('nav--scrolled');
    }
    lastScroll = currentScroll;
  }

  window.addEventListener('scroll', handleScroll, { passive: true });

  // ---------- Tendine del menu su tablet Android ----------
  // Senza mouse il primo tocco su «Scopri» apriva subito la pagina e le voci
  // della tendina restavano irraggiungibili (Safari su iPad fa gia' da solo:
  // primo tocco apre, secondo naviga). Qui lo stesso per tutti i tablet.
  if (window.matchMedia('(hover: none)').matches) {
    document.querySelectorAll('.nav__group > .nav__link').forEach(function (link) {
      const sub = link.nextElementSibling;
      let wasOpen = false;
      link.addEventListener('touchstart', function () {
        wasOpen = !!sub && getComputedStyle(sub).visibility === 'visible';
      }, { passive: true });
      link.addEventListener('click', function (event) {
        if (!sub || wasOpen || event.detail === 0) return;   // detail 0 = tastiera
        event.preventDefault();
        link.focus();
      });
    });
  }

  // ---------- Mobile menu ----------
  const navToggle = document.getElementById('navToggle');
  const mobileMenu = document.getElementById('mobileMenu');
  const mobileClose = document.getElementById('mobileClose');

  if (navToggle && mobileMenu) {
    navToggle.setAttribute('aria-controls', mobileMenu.id || 'mobileMenu');
    navToggle.setAttribute('aria-expanded', 'false');
    mobileMenu.setAttribute('aria-hidden', 'true');

    // A menu aperto la nav sta sopra il menu e copre la sua ×: l'hamburger
    // diventa la × (style.css) e prende l'etichetta «Chiudi» della lingua.
    const openLabel = navToggle.getAttribute('aria-label');
    const closeLabel = mobileClose ? mobileClose.getAttribute('aria-label') : openLabel;

    // A menu aperto la pagina coperta non riceve tocchi, Tab ne' lettore di schermo
    function setPageInert(on) {
      document.querySelectorAll('#main, #site-footer, .season-card').forEach(function (el) { el.inert = on; });
    }

    function openMobileMenu() {
      mobileMenu.classList.add('mobile-menu--open');
      setPageInert(true);
      mobileMenu.setAttribute('aria-hidden', 'false');
      navToggle.setAttribute('aria-expanded', 'true');
      navToggle.setAttribute('aria-label', closeLabel);
      document.body.style.overflow = 'hidden';
    }

    function closeMobileMenu() {
      mobileMenu.classList.remove('mobile-menu--open');
      setPageInert(false);
      mobileMenu.setAttribute('aria-hidden', 'true');
      navToggle.setAttribute('aria-expanded', 'false');
      navToggle.setAttribute('aria-label', openLabel);
      document.body.style.overflow = '';
      navToggle.focus();
    }

    navToggle.addEventListener('click', function () {
      if (mobileMenu.classList.contains('mobile-menu--open')) closeMobileMenu();
      else openMobileMenu();
    });

    if (mobileClose) {
      mobileClose.addEventListener('click', function () {
        closeMobileMenu();
      });
    }

    // Close mobile menu when a link is clicked
    mobileMenu.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        closeMobileMenu();
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && mobileMenu.classList.contains('mobile-menu--open')) {
        closeMobileMenu();
      }
    });
  }

  // ---------- FAQ Accordion ----------
  document.querySelectorAll('.faq-item__question').forEach(function (button) {
    button.addEventListener('click', function () {
      const item = this.closest('.faq-item');
      const isOpen = item.classList.contains('faq-item--open');

      // Close all other items in the same list
      const faqList = item.closest('.faq-list');
      if (faqList) {
        faqList.querySelectorAll('.faq-item--open').forEach(function (openItem) {
          openItem.classList.remove('faq-item--open');
          openItem.querySelector('.faq-item__question').setAttribute('aria-expanded', 'false');
        });
      }

      // Toggle this item
      if (!isOpen) {
        item.classList.add('faq-item--open');
        this.setAttribute('aria-expanded', 'true');
      }
    });
  });

  // ---------- Scroll Reveal Animation ----------
  function initReveal() {
    const reveals = document.querySelectorAll('.reveal, .reveal-stagger');

    if (!reveals.length) return;

    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            if (entry.target.classList.contains('reveal-stagger')) {
              entry.target.classList.add('reveal-stagger--visible');
            } else {
              entry.target.classList.add('reveal--visible');
            }
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.15,
        rootMargin: '0px 0px -50px 0px',
      }
    );

    reveals.forEach(function (el) {
      observer.observe(el);
    });
  }

  // ---------- Smooth scroll for anchor links ----------
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
      const targetId = this.getAttribute('href');
      if (targetId === '#') return;

      const target = document.querySelector(targetId);
      if (target) {
        e.preventDefault();
        const navHeight = nav ? nav.offsetHeight : 0;
        const targetPosition = target.getBoundingClientRect().top + window.scrollY - navHeight;
        window.scrollTo({
          top: targetPosition,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
        // «Salta al contenuto» (#main, tabindex=-1): anche il focus deve arrivarci
        if (target.hasAttribute('tabindex')) target.focus({ preventScroll: true });
      }
    });
  });

  // ---------- Animated counters (stats) ----------
  function animateCounters() {
    const stats = document.querySelectorAll('.stat__number');
    if (!stats.length || reduceMotion || !hasIO) return;

    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            const el = entry.target;
            // Il numero e' gia' scritto nella lingua della pagina (1,748 · 1.748 · 1 748 · 4,92): si conta fino li' con
            // gli stessi separatori e alla fine si rimette il testo di partenza. Prima «4,92» diventava «492».
            const text = el.textContent.trim();
            const parts = text.match(/^(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:([.,])(\d{1,2}))?(\D*)$/);
            observer.unobserve(el);
            if (!parts) return;
            const thousands = (parts[1].match(/\D/) || [''])[0];
            const decimals = (parts[3] || '').length;
            const target = parseFloat(parts[1].replace(/\D/g, '') + '.' + (parts[3] || '0'));
            const duration = 2000;
            const startTime = performance.now();

            function update(currentTime) {
              const progress = Math.min((currentTime - startTime) / duration, 1);
              if (progress >= 1) { el.textContent = text; return; }
              // Ease out cubic
              const eased = 1 - Math.pow(1 - Math.max(progress, 0), 3);
              const now = (decimals ? target * eased : Math.floor(target * eased)).toFixed(decimals).split('.');
              el.textContent = now[0].replace(/\B(?=(\d{3})+(?!\d))/g, thousands)
                + (decimals ? parts[2] + now[1] : '') + parts[4];
              requestAnimationFrame(update);
            }

            requestAnimationFrame(update);
          }
        });
      },
      { threshold: 0.5 }
    );

    stats.forEach(function (stat) {
      observer.observe(stat);
    });
  }

  // =====================================================================
  // MOTION 2026 — vedi il blocco omonimo in fondo a style.css
  // =====================================================================
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasIO = 'IntersectionObserver' in window;
  if (!hasIO) document.documentElement.classList.add('no-io');

  // ---------- Nav: si nasconde scendendo, torna risalendo ----------
  function initSmartNav() {
    if (!nav || reduceMotion) return;
    let last = window.scrollY;
    let ticking = false;
    function update() {
      ticking = false;
      const y = window.scrollY;
      const menuOpen = mobileMenu && mobileMenu.classList.contains('mobile-menu--open');
      if (menuOpen || y < 400 || y < last - 4) nav.classList.remove('nav--hidden');
      else if (y > last + 4) nav.classList.add('nav--hidden');
      last = y;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    // Un focus da tastiera dentro la nav la riporta sempre in vista.
    nav.addEventListener('focusin', function () { nav.classList.remove('nav--hidden'); });
  }

  // ---------- Immagini: sipario + zoom all'ingresso in vista ----------
  const REVEAL_SELECTOR = [
    '.post-photo .post-photo__frame', '.post-content figure:not(.post-photo)',
    '.gallery__item', '.feature-card', '.two-col__img', '.blog-card__img',
    '.ttd-card__img', '.divider'
  ].join(',');
  function initImageReveal() {
    if (reduceMotion || !hasIO) return;
    const els = document.querySelectorAll(REVEAL_SELECTOR);
    if (!els.length) return;
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        io.unobserve(el);
        el.classList.add('vv-in');
        setTimeout(function () { el.classList.remove('vv-pre', 'vv-in'); }, 2000);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.1 });
    const fold = window.innerHeight * 0.95;
    els.forEach(function (el) {
      // Mai nascondere cio' che e' gia' sullo schermo al caricamento.
      if (el.getBoundingClientRect().top < fold) return;
      el.classList.add('vv-pre');
      io.observe(el);
    });
  }

  // ---------- Sezioni cinema: titolo a righe + video solo quando in vista ----------
  function splitLines(el) {
    // Le righe sono marcate a mano con <br> nell'HTML: nessuna misura del
    // testo, quindi niente salti di layout e traduzioni libere di andare a capo.
    const parts = el.innerHTML.split(/<br\s*\/?>/i);
    el.innerHTML = parts.map(function (p) {
      return '<span class="vv-line"><span>' + p.trim() + '</span></span>';
    }).join('');
  }
  function canAutoplay() {
    const c = navigator.connection || {};
    return !reduceMotion && !c.saveData && !/(^|-)2g$/.test(c.effectiveType || '');
  }
  function initCinema() {
    const sections = document.querySelectorAll('.vv-cinema, .page-header--cinema, .cta-banner--cinema');
    sections.forEach(function (s) {
      const t = s.querySelector('.vv-cinema__title[data-lines]');
      if (t && !reduceMotion && hasIO) splitLines(t);
    });
    if (!hasIO) { sections.forEach(function (s) { s.classList.add('is-inview'); }); return; }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) entry.target.classList.add('is-inview');
      });
    }, { threshold: 0.25 });
    sections.forEach(function (s) { io.observe(s); });
  }
  function initLoopVideos() {
    const vids = document.querySelectorAll('video[data-vv-video]');
    if (!vids.length || !canAutoplay()) return;
    function play(v) {
      if (!v.dataset.vvLoaded) {
        v.dataset.vvLoaded = '1';
        v.addEventListener('playing', function () { v.classList.add('is-playing'); });
        v.addEventListener('canplay', function () { v.play().catch(function () {}); }, { once: true });
        v.load();
      }
      v.play().catch(function () {});
    }
    if (!hasIO) { vids.forEach(play); return; }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        const v = entry.target;
        if (entry.isIntersecting) play(v);
        else if (v.dataset.vvLoaded) { try { v.pause(); } catch (e) {} }
      });
    }, { rootMargin: '200px 0px', threshold: 0.01 });
    vids.forEach(function (v) { io.observe(v); });
  }

  // ---------- Barra di avanzamento della lettura (articoli) ----------
  function initReadingProgress() {
    const article = document.querySelector('.post-content');
    if (!article) return;
    const bar = document.createElement('div');
    bar.className = 'vv-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    let ticking = false;
    function update() {
      ticking = false;
      const r = article.getBoundingClientRect();
      const total = r.height - window.innerHeight * 0.6;
      const p = Math.min(Math.max(-r.top / (total > 0 ? total : 1), 0), 1);
      bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  // ---------- Volo della foto: card del blog -> testata dell'articolo ----------
  function clearHeroNames() {
    document.querySelectorAll('.blog-card__img').forEach(function (el) {
      el.style.viewTransitionName = '';
    });
  }
  function initHeroFlight() {
    if (reduceMotion) return;
    document.addEventListener('click', function (e) {
      const link = e.target.closest && e.target.closest('a[href]');
      if (!link) return;
      const card = link.closest('.blog-card');
      clearHeroNames();
      if (!card || e.metaKey || e.ctrlKey || e.shiftKey || link.target === '_blank') return;
      const img = card.querySelector('.blog-card__img');
      const ownHero = document.querySelector('.post-hero');
      if (ownHero) ownHero.style.viewTransitionName = 'none';
      if (img) img.style.viewTransitionName = 'vv-hero';
    });
    // Tornando indietro (bfcache) i nomi restano appesi: li azzero.
    window.addEventListener('pageshow', function () {
      clearHeroNames();
      const ownHero = document.querySelector('.post-hero');
      if (ownHero) ownHero.style.viewTransitionName = '';
    });
  }

  // Una transizione saltata (navigazione senza gesto dell'utente, scheda in
  // background...) rifiuta le sue promise: e' normale, non e' un errore.
  function quietTransition(e) {
    const vt = e.viewTransition;
    if (!vt) return;
    [vt.updateCallbackDone, vt.ready, vt.finished].forEach(function (p) {
      if (p && p.catch) p.catch(function () {});
    });
  }
  window.addEventListener('pageswap', quietTransition);
  window.addEventListener('pagereveal', quietTransition);

  // ---------- Visore a schermo intero per le foto degli articoli ----------
  function initPhotoViewer() {
    const photos = document.querySelectorAll('.post-photo img');
    if (!photos.length) return;
    const lang = (document.documentElement.lang || 'en').slice(0, 2);
    const closeText = { it: 'Chiudi', de: 'Schließen', fr: 'Fermer', nl: 'Sluiten' }[lang] || 'Close';
    let viewer = null;
    let opener = null;
    function close() {
      if (!viewer) return;
      viewer.remove();
      viewer = null;
      document.body.style.overflow = '';
      if (opener) opener.focus({ preventScroll: true });
    }
    function open(img) {
      opener = img;
      viewer = document.createElement('div');
      viewer.className = 'vv-viewer';
      viewer.setAttribute('role', 'dialog');
      viewer.setAttribute('aria-modal', 'true');
      viewer.setAttribute('aria-label', img.alt || '');
      const big = document.createElement('img');
      big.src = img.dataset.full || img.currentSrc || img.src;
      big.alt = img.alt || '';
      viewer.appendChild(big);
      const fig = img.closest('figure');
      const cap = fig && fig.querySelector('figcaption');
      if (cap) {
        const c = document.createElement('div');
        c.className = 'vv-viewer__cap';
        c.textContent = cap.textContent;
        viewer.appendChild(c);
      }
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'vv-viewer__close';
      x.setAttribute('aria-label', closeText);
      x.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
      viewer.appendChild(x);
      viewer.addEventListener('click', close);
      // un solo comando nel visore: il Tab ci resta sopra invece di finire sulla pagina dietro
      viewer.addEventListener('keydown', function (e) { if (e.key === 'Tab') { e.preventDefault(); x.focus(); } });
      document.body.appendChild(viewer);
      document.body.style.overflow = 'hidden';
      x.focus({ preventScroll: true });
    }
    photos.forEach(function (img) {
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-haspopup', 'dialog');
      img.addEventListener('click', function () { open(img); });
      img.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(img); }
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') close();
    });
  }

  // ---------- Initialize ----------
  let started = false;
  function init() {
    if (started) return;
    started = true;
    initReveal();
    animateCounters();
    initSmartNav();
    initImageReveal();
    initCinema();
    initLoopVideos();
    initReadingProgress();
    initHeroFlight();
    initPhotoViewer();
  }

  if (document.readyState !== 'loading') init();
  else document.addEventListener('DOMContentLoaded', init);
})();

/* Chiusura invernale (style.css, .season-card): la card in basso si chiude e resta chiusa in questo browser. */
(function () {
  var card = document.querySelector('.season-card:not(.season-card--hero)');
  if (!card) return;
  var KEY = 'vv-winter-2027-closed';
  try { if (localStorage.getItem(KEY)) card.classList.add('is-closed'); } catch (e) { /* niente storage: resta aperta */ }
  var btn = card.querySelector('.season-card__close');
  if (btn) btn.addEventListener('click', function () {
    card.classList.add('is-closed');
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* va bene anche così */ }
  });
})();
