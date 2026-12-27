#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Prepara il sito per LLM e agenti. Gira dentro deploy.yml, sulla copia da pubblicare: nel repo non resta niente di
generato, e gli articoli nuovi (anche quelli automatici di v5) ci entrano da soli.

    python3 tools/build-llm.py --site <cartella>

Scrive in <cartella>:
  <pagina>.html.md   versione Markdown di ogni pagina della sitemap (convenzione llmstxt.org: indirizzo + «.md»)
  agentllm.md        guida per gli agenti: tools/agentllm.template.md riempito con i dati letti dalle pagine
  llms.txt           indice del sito con i dati essenziali
  llms-full.txt      agentllm.md + tutte le pagine inglesi in un file solo
e mette nel <head> delle pagine pubblicate il link alla loro versione Markdown.

Orari, notti minime, ospiti, regole, cancellazione, accessibilita' e FAQ di agentllm.md si leggono dalle pagine inglesi e
dal motore di prenotazione (site_values): basta correggere quelle. Nel modello, {{nome|valore}} ha dopo la barra la riserva
usata, con un avviso nel log di Actions, se il dato non si trova piu'.
Le pagine sono le stesse della sitemap: le esclusioni di build-sitemap.py valgono anche qui. Solo libreria standard.
"""
import argparse, datetime, html, importlib.util, json, os, re, sys
from html.parser import HTMLParser
from urllib.parse import urljoin

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location("build_sitemap", os.path.join(ROOT, "tools", "build-sitemap.py"))
sitemap = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sitemap)
BASE = sitemap.BASE

VOID = {"img", "br", "source", "meta", "link", "input", "hr", "wbr", "path", "rect", "circle", "line", "polyline"}
SKIP_TAGS = {"script", "style", "svg", "form", "select", "textarea", "label", "nav", "noscript", "video"}
# Contenuti che non sono la pagina: avvisi a tempo (vivono in agentllm.md), modulo, visori, inviti ripetuti.
SKIP_CLASSES = {"season-card", "winter-note", "promo-bar", "promo-box", "promo-only", "promo-nov-only", "booking-widget",
                "lightbox", "carousel__dots", "carousel__btn", "post-nav", "cta-banner", "skip-link", "mobile-menu",
                "ttd-drawer__stats"}
BLOCKS = {"p", "div", "section", "article", "header", "figure", "aside", "ul", "ol", "table", "blockquote", "main",
          "dl", "dt", "dd", "footer", "thead", "tbody"}


class Markdown(HTMLParser):
    """HTML del <main> -> Markdown. Tiene titoli, paragrafi, elenchi, tabelle, link e foto con testo alternativo."""

    def __init__(self, url):
        super().__init__(convert_charrefs=True)
        self.url, self.out, self.buf = url, [], ""
        self.stack = []            # (tag, chiusura) degli elementi aperti
        self.main = self.skip = 0  # profondita' dentro <main> / dentro un pezzo da saltare
        self.prefix, self.lists, self.row, self.links, self.seen = "", [], None, [], set()
        self.head_done = False

    def flush(self):
        text = re.sub(r"\s+", " ", self.buf).strip()
        self.buf = ""
        if text and text not in ("****", "**"):
            self.out.append(self.prefix + text)
        self.prefix = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = set((a.get("class") or "").split())
        if tag in VOID:
            if self.main and not self.skip:
                self.void(tag, a)
            return
        faq = tag == "button" and "faq-item__question" in classes
        skip = tag in SKIP_TAGS or (tag == "button" and not faq) or bool(classes & SKIP_CLASSES)
        self.stack.append((tag, "main" if tag == "main" else "skip" if skip else "faq" if faq else a))
        if tag == "main":
            self.main += 1
        if skip:
            self.skip += 1
        if not self.main or self.skip:
            return
        if re.fullmatch(r"h[1-6]", tag) or faq:
            self.flush()
            self.prefix = "#" * (3 if faq else int(tag[1])) + " "
        elif tag in ("ul", "ol"):
            self.flush()
            self.lists.append([tag, 0])
        elif tag == "li":
            self.flush()
            kind = self.lists[-1] if self.lists else ["ul", 0]
            kind[1] += 1
            self.prefix = "  " * (len(self.lists) - 1) + (f"{kind[1]}. " if kind[0] == "ol" else "- ")
        elif tag == "tr":
            self.flush()
            self.row = []
        elif tag in ("td", "th"):
            self.buf = ""
        elif tag in ("strong", "b"):
            self.buf += "**"
        elif tag == "em":
            self.buf += "*"
        elif tag == "a":
            self.links.append((a.get("href") or "", len(self.buf)))
        elif tag == "iframe" and a.get("src"):
            self.flush()
            self.out.append(f"[{a.get('title') or 'Embedded content'}]({urljoin(self.url, a['src'])})")
        elif tag in BLOCKS and self.row is None and not (self.prefix and not self.buf.strip()):
            self.flush()

    def void(self, tag, a):
        if tag == "br":
            self.buf += " "
        elif tag == "img" and a.get("alt") and a.get("src") and self.row is None:
            src = urljoin(self.url, a["src"])
            if src not in self.seen:
                self.seen.add(src)
                self.flush()
                self.out.append(f"![{a['alt'].strip()}]({src})")

    def handle_endtag(self, tag):
        if tag in VOID or not any(t == tag for t, _ in self.stack):
            return
        while self.stack:
            t, info = self.stack.pop()
            self.close(t, info)
            if t == tag:
                break

    def close(self, tag, info):
        live = self.main and not self.skip
        if info == "skip":
            self.skip -= 1
            return
        if tag == "main":
            self.flush()
            self.main -= 1
            return
        if not live:
            return
        if tag in ("strong", "b", "em"):
            mark = "*" if tag == "em" else "**"
            body = self.buf.rstrip()
            # niente «****» quando il grassetto era vuoto; gli spazi vanno fuori dai marcatori
            self.buf = body[:-len(mark)] if body.endswith(mark) else body + mark + self.buf[len(body):]
        elif tag == "a" and self.links:
            href, at = self.links.pop()
            text = re.sub(r"\s+", " ", self.buf[at:]).strip()
            if text and href and not href.startswith(("javascript:",)):
                self.buf = self.buf[:at] + f"[{text}]({urljoin(self.url, href)})"
        elif tag == "span":
            self.buf += " "
        elif tag in ("td", "th") and self.row is not None:
            self.row.append(re.sub(r"\s+", " ", self.buf).strip().replace("|", "\\|"))
            self.buf = ""
        elif tag == "tr" and self.row is not None:
            row, self.row = self.row, None
            first = not (self.out and self.out[-1].startswith("| "))
            self.out.append("| " + " | ".join(row) + " |" + ("\n|" + " --- |" * len(row) if first else ""))
        elif tag in ("ul", "ol"):
            self.flush()
            if self.lists:
                self.lists.pop()
        elif tag == "article" and isinstance(info, dict) and "data-poi" in info:
            self.flush()
            self.place(info)
        elif tag in BLOCKS or tag == "li" or tag == "button" or re.fullmatch(r"h[1-6]", tag):
            if self.row is None:
                self.flush()

    def place(self, a):
        """Scheda di «Cosa fare»: distanza e posizione stanno solo negli attributi, letti dalla mappa."""
        facts = []
        if a.get("data-drive"):
            facts.append(f"{a['data-drive']} min by car from Villa Volpe")
        if a.get("data-walk"):
            facts.append(f"{a['data-walk']} min on foot from Villa Volpe")
        if a.get("data-lat") and a.get("data-lng"):
            facts.append(f"coordinates {a['data-lat']}, {a['data-lng']}")
        if a.get("data-maps"):
            facts.append(f"[Google Maps]({a['data-maps']})")
        if facts:
            self.out.append("- " + " · ".join(facts))

    def handle_data(self, data):
        if self.main and not self.skip:
            self.buf += data

    def text(self):
        lines = []
        for x in self.out:
            tight = lines and ((x.lstrip().startswith(("- ", "| ")) or re.match(r"\s*\d+\. ", x))
                               and (lines[-1].lstrip().startswith(("- ", "| ")) or re.match(r"\s*\d+\. ", lines[-1])))
            if lines and not tight:
                lines.append("")
            lines.append(x)
        return re.sub(r" +([.,;:!?)])(?=\s|$)", r"\1", "\n".join(lines))


def head_of(page):
    head = page[:page.find("</head>")]
    def get(rx):
        m = re.search(rx, head, re.S)
        return html.unescape(m.group(1)).strip() if m else ""
    return get(r"<title>(.*?)</title>"), get(r'<meta name="description" content="([^"]*)"')


def md_url(url):
    return (url + "index.html" if url.endswith("/") else url) + ".md"


def demote(text):
    """Un livello di titolo in meno, per mettere piu' pagine in un file solo."""
    return re.sub(r"^(#{1,5}) ", r"#\1 ", text, flags=re.M)


def site_values(docs):
    """I dati per agentllm.md, letti da dove li legge anche chi visita il sito. Quello che non si trova resta fuori."""
    def read(rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
            return f.read()
    body = {d["key"]: d["body"] for d in docs if d["lang"] == "en"}
    out = {"built": datetime.date.today().isoformat()}

    def grab(name, fn):
        try:
            value = fn()
        except (AttributeError, KeyError, IndexError, ValueError, StopIteration, OSError):
            value = None
        if value not in (None, ""):
            out[name] = str(value).strip()

    def rental():
        for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', read("index.html"), re.S):
            data = json.loads(block)
            if data.get("@type") == "VacationRental":
                return data
        raise KeyError("VacationRental")

    def address():
        a = rental()["address"]
        return f"{a['streetAddress']}, {a['postalCode']} {a['addressLocality']} (NO), Italy"

    def winter():
        reopen = datetime.date.fromisoformat(re.search(r"WINTER = \{ reopen: '([\d-]+)'", engine()).group(1))
        if reopen <= datetime.date.today():
            return "- Open: see the calendar on the booking page for free dates."
        last = reopen - datetime.timedelta(days=1)
        return f"- Closed for winter until {last.day} {last:%B %Y}; open again from {reopen.day} {reopen:%B %Y}."

    def faq():
        text = body["faqs.html"]
        text = text[text.index("### "):]
        text = re.split(r"^## ", text, flags=re.M)[0]
        # via le etichette dei gruppi («House Rules»): righe corte senza punteggiatura finale
        rows = [x for x in text.strip().split("\n\n") if x.startswith("#") or len(x) > 40 or x.endswith((".", "!", "?"))]
        return "\n\n".join(rows)

    def accessibility():
        rows = re.search(r"^## Accessibility Details\n\n(.*?)^## ", body["accessibility.html"], re.S | re.M).group(1).strip().split("\n\n")
        pairs = list(zip(rows[::2], rows[1::2]))  # titolo, testo; l'ultima riga spaiata e' l'etichetta della sezione dopo
        if not pairs or any(len(t) > 60 or len(x) < 40 for t, x in pairs):
            raise ValueError("struttura cambiata")
        return "\n".join(f"- {t}: {x}" for t, x in pairs)

    engine = lambda: read("booking-engine/calendar.js")
    grab("min_nights", lambda: re.search(r"MIN_STAY = \{ nights: (\d+)", engine()).group(1))
    grab("winter", winter)
    grab("checkin", lambda: rental()["checkinTime"])
    grab("checkout", lambda: rental()["checkoutTime"])
    grab("guests", lambda: rental()["occupancy"]["maxValue"])
    grab("bedrooms", lambda: rental()["numberOfBedrooms"])
    grab("address", address)
    grab("geo", lambda: "{latitude}, {longitude}".format(**rental()["geo"]))
    grab("cin", lambda: rental()["identifier"]["value"])
    grab("email", lambda: rental()["email"])
    grab("size", lambda: re.search(r"(\d+) m²", body["discover.html"]).group(1))
    grab("discount", lambda: re.search(r"(\d+)% discount", body["book.html"]).group(1))
    grab("distances", lambda: re.search(r"located (\d+ km from [^.]+)\.", body["index.html"]).group(1))
    grab("policies", lambda: re.search(r"^### Policies\n\n((?:- .+\n?)+)", body["book.html"], re.M).group(1))
    grab("accessibility", accessibility)
    grab("faq", faq)
    # le FAQ ripetono gli orari a parole: se non coincidono con i dati della home, meglio saperlo
    for name in ("checkin", "checkout"):
        if name in out and out[name] not in out.get("faq", out[name]):
            print(f"::warning::{name} {out[name]} (JSON-LD della home) non compare nelle FAQ: correggere una delle due pagine")
    return out


def fill(template, values):
    missing = set()
    def one(m):
        name, _, spare = m.group(1).partition("|")
        if name not in values:
            missing.add(name)
        return values.get(name, spare)
    text = re.sub(r"\{\{(.+?)\}\}", one, template)
    if missing:
        print("::warning::agentllm.md: dati non trovati sulle pagine, uso la riserva del modello: " + ", ".join(sorted(missing)))
    return text


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--site", required=True, help="copia del sito da pubblicare (mai la radice del repo)")
    site = os.path.abspath(ap.parse_args().site)
    if site == ROOT:
        sys.exit("--site deve essere una copia: qui dentro si riscrivono le pagine")

    names = {"en": "English", "fr": "Français", "de": "Deutsch", "it": "Italiano"}
    docs, empty = [], []
    for key, langs in sitemap.collect().items():
        for lang, (rel, url, lastmod) in langs.items():
            page = open(os.path.join(ROOT, rel), encoding="utf-8").read()
            # gli articoli in una lingua sola stanno in blog/posts/ con il loro lang
            m = re.search(r'<html[^>]*\blang="([a-z]{2})', page)
            real = m.group(1) if m else lang
            title, desc = head_of(page)
            p = Markdown(url)
            # gli articoli automatici di v5 possono nascere senza <main>: si legge il <body> (menu e footer si saltano)
            p.feed(page if "<main" in page else re.sub(r"<body[^>]*>", "<main>", page, count=1).replace("</body>", "</main>"))
            p.flush()
            body = p.text()
            if len(body) < 200:
                empty.append(rel)
                continue
            others = [f"[{names.get(l, l)}]({md_url(v[1])})" for l, v in langs.items() if l != lang]
            meta = [f"> {desc}", "", f"- Page: {url}", f"- Language: {real}", f"- Last updated: {lastmod}",
                    f"- Booking rules and facts for agents: {BASE}/agentllm.md"]
            if others:
                meta.append("- Other languages: " + ", ".join(others))
            docs.append(dict(key=key, lang=lang, real=real, rel=rel, url=url, title=title, desc=desc, lastmod=lastmod,
                             body=body, text="\n".join(meta) + "\n\n" + body + "\n"))
    if empty:
        print("::warning::pagine senza testo leggibile (struttura cambiata?): " + ", ".join(empty))
    if not docs:
        sys.exit("nessuna pagina convertita")

    values = site_values(docs)
    # chi legge una pagina sola (l'avviso della chiusura e il calendario nel Markdown non ci sono) sa subito se puo' prenotare
    guide = f"- Booking rules and facts for agents: {BASE}/agentllm.md"
    rules = "\n".join([guide, f"- Minimum stay: {values.get('min_nights', 5)} nights"] + ([values["winter"]] if "winter" in values else []))
    for d in docs:
        out = os.path.join(site, d["rel"] + ".md")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(d["text"].replace(guide, rules, 1))

    template = open(os.path.join(ROOT, "tools", "agentllm.template.md"), encoding="utf-8").read()
    agent = fill(template, values).strip()
    summary = re.search(r"<!-- llms:start -->(.*?)<!-- llms:end -->", agent, re.S).group(1).strip()
    agent = re.sub(r"<!-- llms:(start|end) -->\n?", "", agent)
    open(os.path.join(site, "agentllm.md"), "w", encoding="utf-8").write(agent + "\n")

    en = [d for d in docs if d["lang"] == "en"]
    pages = sorted((d for d in en if not d["key"].startswith("blog/posts/")), key=lambda d: (d["key"] != "index.html", d["key"]))
    posts = sorted((d for d in en if d["key"].startswith("blog/posts/")), key=lambda d: d["title"])
    def line(d):
        tag = "" if d["real"] == "en" else f" ({names.get(d['real'], 'Nederlands' if d['real'] == 'nl' else d['real'])})"
        return f"- [{d['title']}]({md_url(d['url'])}){tag}: {d['desc']}"

    index = ["# Villa Volpe", "", summary, "",
             "## Start here", "",
             f"- [Guide for agents]({BASE}/agentllm.md): facts, rules, prices, availability and how to book for a guest",
             f"- [Everything in one file]({BASE}/llms-full.txt): the guide plus every page in English",
             f"- [Sitemap]({BASE}/sitemap.xml): all pages in all languages, with dates",
             "", "Every page has a Markdown version at the same address plus `.md`.", "",
             "## The villa", ""] + [line(d) for d in pages] + ["", "## Lake Orta guides", ""] + [line(d) for d in posts]
    for lg in ("it", "de", "fr"):
        rows = sorted((d for d in docs if d["lang"] == lg), key=lambda d: (d["key"].startswith("blog/posts/"), d["key"] != "index.html", d["title"]))
        index += ["", f"## {names[lg]}", ""] + [f"- [{d['title']}]({md_url(d['url'])})" for d in rows]
    open(os.path.join(site, "llms.txt"), "w", encoding="utf-8").write("\n".join(index) + "\n")

    full = [agent] + [f"# {d['title']}\n\n{demote(d['text'])}" for d in pages + posts if d["key"] != "blog.html"]
    open(os.path.join(site, "llms-full.txt"), "w", encoding="utf-8").write("\n\n---\n\n".join(x.strip() for x in full) + "\n")

    # Per ultimo le pagine: se qualcosa sopra si rompe, l'HTML pubblicato resta quello di sempre.
    for d in docs:
        path = os.path.join(site, d["rel"])
        page = open(path, encoding="utf-8").read()
        link = (f'  <link rel="alternate" type="text/markdown" href="{md_url(d["url"])}">\n'
                f'  <link rel="help" type="text/markdown" href="{BASE}/agentllm.md">\n')
        open(path, "w", encoding="utf-8").write(page.replace("</head>", link + "</head>", 1))
    print(f"{len(docs)} pagine in Markdown, llms.txt, llms-full.txt")


if __name__ == "__main__":
    main()
