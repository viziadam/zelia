# Romániai táska- és utazási webshop – fejlesztési specifikáció (Codex)

> Verzió: 2.0 · 2026-12-11 · tiszta indulás, kiadásokra (R0–R4) és szeletekre bontva
> Kapcsolódó fájlok: `AGENTS.md` (munkaszabályok és munkamódszer), `PLAN.md` (szeletek állapota), `PROGRESS.md` (fejlesztési napló), `design-terv.pdf` (vizuális terv), `design-tokens.json` (színek, betűk, méretek).
> A `{{BRAND}}`, `{{DOMAIN}}` és hasonló helyőrzőket ne találd ki: konfigurációs értékként kezeld őket (`.env` / admin beállítás).

---

## 0. Üzleti háttér (kötelező olvasni, mert több követelmény ebből következik)

- **Eladó:** magyar egyéni vállalkozó (átalányadózó, alanyi áfamentes). Romániában nincs cége, raktára vagy telephelye.
- **Vevők:** kizárólag **romániai magánszemélyek (B2C)**. Céges vásárlás (B2B, céges számla) **nem támogatott**, és ennek így is kell maradnia. Az adózási forma csak kiskereskedelmi, magánszemélyeknek történő értékesítést enged.
- **Termékek:** a Zellia márka (zellia.hu) táska- és utazási termékei. A beszállító a magyar Zellia Bag Store Kft. Ő csomagol, és naponta Magyarországról adja fel a csomagokat közvetlenül a román vásárlónak (dropshipping).
- **Beszállító platformja:** a zellia.hu **Shoprenter** alapú (a CDN `zelliabag.cdn.shoprenter.hu`). A végleges összekötés módja még nem ismert. Lehet API, termékfeed vagy kézi, illetve e-mailes továbbítás. Ezért az integrációt **cserélhető adapterekkel** kell előkészíteni (6. fejezet).
- **Pénznem és nyelv:** a bolt **lejben (RON)** árul. A vásárlói felület **három nyelvű: román (alapértelmezett), magyar és angol** (3.3 fejezet). Az admin felület **magyar**, angolra váltható. A kód, az azonosítók és a kommentek **angolul** készülnek.
- **Áfa:** a bolt három áfa-módot ismer, ezek között az adminban lehet váltani (8.2 fejezet). Ez határozza meg az árfeltüntetést és a számlák szövegét.
- **Csomagolási EPR (Románia):** az eladó jogilag „gyártónak” számít a csomagolásra. A havi bejelentéshez termékenként rögzíteni kell a csomagolás anyagát és súlyát, és havi riportot kell tudni kiadni (5.13 fejezet).
- **Költségérzékenység:** a cél a legolcsóbb üzemeltetés. Ne használj fizetős SaaS-t ott, ahol egy nyílt forráskódú vagy saját megoldás elég. Redis-t se igényelj, ha Postgres-alapú sor is megfelel.

## 1. Hatókör

**Benne van**
- **Háromnyelvű (RO / HU / EN)** webáruház két főkategóriával: **Genți / Táskák / Bags** és **Călătorie / Utazás / Travel**. Minden vásárlói felület, termékadat, e-mail és statikus oldal mindhárom nyelven elérhető.
- UNAS-szerű adminfelület (magyar, angolra váltható): termékek, kategóriák, rendelések, vásárlók, marketing, akciók, hűségpontok, tartalom, beállítások, integrációk, riportok.
- Beszállítói integráció **keretrendszere**: rendelés-továbbítás és készletszinkron adapterekkel, egy működő kézi/CSV adapterrel és egy előkészített (mockolt) Shoprenter API adapterrel.
- Számlázó integráció előkészítése (Számlázz.hu vagy Billingo adapter, a választás később dől el).
- Fizetés: bankkártya (Stripe, RON) és utánvét (ramburs).

**Nincs benne**
- A zellia.hu nem táska jellegű kategóriái: pénztárcák, övek, műköröm-alapanyagok, ruházat, parfüm.
- Más pénznem a RON-on kívül (az ár minden nyelven lejben jelenik meg).
- Automatikus gépi fordítás (opcionális segédként később jöhet, lásd 3.3).
- Saját raktárkezelés, csomagcímke-nyomtatás (ezt a beszállító végzi).
- Jogi szövegek megírása. Csak helyőrzőt hozz létre, a tartalmat jogász adja (lásd 8. fejezet).

## 2. Technológia és architektúra

| Réteg | Választás | Megjegyzés |
| --- | --- | --- |
| Keretrendszer | **Next.js (legfrissebb stabil, App Router) + TypeScript (strict)** | Storefront és admin egy alkalmazásban, külön route-csoportokban: `(shop)` és `admin` |
| Adatbázis | **PostgreSQL 16** + **Prisma** | `unaccent` és `pg_trgm` kiterjesztés a román ékezetes kereséshez |
| Háttérfeladatok | **pg-boss** (Postgres alapú job queue) | Külön `worker` folyamat ugyanabból a kódbázisból; nincs Redis |
| UI | **Tailwind CSS v4** + a `design-tokens.json` tokenjei; adminhoz **shadcn/ui** + **TanStack Table** | A storefront komponensek saját fejlesztésűek, a design terv szerint |
| Űrlapok, validáció | React Hook Form + **Zod** | A Zod sémák a szerver és a kliens között közösek |
| i18n | **next-intl** | Storefront: `ro` (alap), `hu`, `en`; admin: `hu` (alap), `en`. Részletek: 3.3 fejezet |
| Auth | **Auth.js** | Admin: e-mail + jelszó + kötelező TOTP 2FA (tulajdonos). Vásárló: e-mail + jelszó, vendégvásárlás is |
| Fizetés | **Stripe** (Payment Element, RON) + utánvét | Webhook alapú fizetésmegerősítés |
| E-mail | Nodemailer (SMTP) | Sablonok: React Email, a vásárló nyelvén (ro / hu / en) |
| Fájlok | S3-kompatibilis tároló (pl. Cloudflare R2), helyi fallback fejlesztéshez | Képek: Next/Image, WebP/AVIF |
| Csomagkezelő | **pnpm** | Verziók rögzítve (`packageManager`, lockfile) |
| Telepítés | **Docker Compose** (app, worker, postgres, caddy) egy olcsó VPS-en | `docker compose up` indítsa el az egészet; napi `pg_dump` mentés a tárolóba |
| Minőség | ESLint, Prettier, Vitest (unit), **Playwright** (e2e), GitHub Actions CI | |

**Mappaszerkezet (javaslat)**
```
/app/[locale]/(shop)/[...] storefront oldalak (ro / hu / en)
/app/admin/[...]           admin (hu, angolra váltható)
/app/api/[...]             route handlerek (webhookok, feedek)
/src/domain/               üzleti logika (árazás, akciók, pontok, áfa) – keretrendszer-független, unit tesztelt
/src/integrations/supplier/  SupplierAdapter + implementációk
/src/integrations/invoicing/ InvoicingAdapter + implementációk
/src/jobs/                 pg-boss jobok (sync, forward, emails)
/prisma/                   séma, migrációk, seed
/messages/shop/ro.json, hu.json, en.json   storefront fordítások
/messages/admin/hu.json, en.json           admin fordítások
```

## 3. Információs architektúra (storefront)

### 3.1 URL-ek (alapértelmezett román slugokkal; a magyar és angol változat a 3.3 szerint)

| Oldal | URL |
| --- | --- |
| Főoldal | `/` |
| Kategória | `/genti`, `/genti/genti-de-umar`, `/calatorie/trolere/bagaj-de-cabina` stb. |
| Termék | `/p/{slug}` |
| Akciók | `/promotii` |
| Keresés | `/cautare?q=` |
| Kosár | `/cos` |
| Pénztár | `/finalizare-comanda` |
| Visszaigazolás | `/comanda/{publicId}/confirmare` |
| Fiók | `/cont`, `/cont/comenzi`, `/cont/puncte`, `/cont/adrese`, `/cont/favorite` |
| Kívánságlista | `/favorite` |
| Statikus oldalak | `/pagini/{slug}`: `termeni-si-conditii`, `politica-de-confidentialitate`, `politica-cookies`, `livrare-si-plata`, `retur-si-rambursare`, `formular-de-retragere`, `contact`, `despre-noi` |

### 3.2 Kategóriafa (kiinduló seed; az adminban szerkeszthető)

A forrásoszlop a zellia.hu megfelelő kategóriája. Ez csak a termékek besorolásához segít, nem kell vele automatikusan szinkronizálni.

| Magyar név | Román név | Angol név | Román slug | Forrás a zellia.hu-n |
| --- | --- | --- | --- | --- |
| **Táskák** | **Genți** | **Bags** | `genti` | `/taska` |
| Női válltáska | Genți de umăr | Shoulder bags | `genti-de-umar` | `/taska/noi-valltaska` |
| Női oldaltáska | Genți crossbody | Crossbody bags | `genti-crossbody` | `/taska/noi-oldaltaska` |
| Női kézitáska | Genți de mână | Handbags | `genti-de-mana` | `/taska/noi-kezitaska` |
| Női alkalmi táska | Genți de ocazie | Evening bags | `genti-de-ocazie` | `/taska/noi-alkalmi-taska` |
| Női hátizsák | Rucsacuri damă | Women's backpacks | `rucsacuri-dama` | `/taska/noi-hatizsak` |
| Női laptoptáska | Genți laptop | Laptop bags | `genti-laptop` | `/taska/noi-laptop-taska` |
| Férfi táskák (opcionális, alapból kikapcsolva) | Genți bărbați | Men's bags | `genti-barbati` | `/ferfi` (ruházat nélkül) |
| **Utazás** | **Călătorie** | **Travel** | `calatorie` | `/travel-479` |
| Bőrönd | Trolere | Suitcases | `trolere` | `/travel-479/borond-472` |
| – Bőrönd szettek | Seturi trolere | Luggage sets | `seturi-trolere` | `…/borond-szettek-482` |
| – Kézipoggyász | Bagaj de cabină | Cabin luggage | `bagaj-de-cabina` | `…/kezipoggyasz-475` |
| – Közepes méret | Mărime medie | Medium size | `marime-medie` | `…/kozepes-meret-487` |
| – Nagy méret | Mărime mare | Large size | `marime-mare` | `…/nagy-meret-484` |
| Hátizsák | Rucsacuri | Backpacks | `rucsacuri` | `/travel-479/hatizsak-463` |
| Kozmetikai táska | Genți cosmetice | Toiletry bags | `genti-cosmetice` | `/travel-479/kozmetikai-taska-632` |
| Sporttáska | Genți sport | Sports bags | `genti-sport` | `/travel-479/sporttaska-466` |

A seed mindhárom nyelvű nevet tartalmazza; a magyar és angol slugot a névből generáld (pl. `/hu/taskak/valltaskak`, `/en/bags/shoulder-bags`), az adminban felülírható.

A zellia.hu-n a „Fekete táska”, illetve a „Ryanair” és „Wizz Air” méretű alkategóriák külön kategóriák. Nálunk ezek **szűrők** legyenek (szín, illetve „kompatibil cu bagajul de cabină”), ne külön kategóriák.

### 3.3 Többnyelvűség (RO / HU / EN)

**Nyelvek:** `ro` (alapértelmezett, jogilag irányadó), `hu`, `en`. Az ár, a pénznem (RON), a címformátum és a szállítási ország (Románia) minden nyelven azonos; csak a szövegek változnak.

**URL-szerkezet**
- Román: előtag nélkül (`/genti/genti-de-umar`, `/p/{slug-ro}`).
- Magyar: `/hu/...` (`/hu/taskak/valltaskak`, `/hu/p/{slug-hu}`).
- Angol: `/en/...` (`/en/bags/shoulder-bags`, `/en/p/{slug-en}`).
- A statikus oldalak és a fiók-, kosár-, pénztár-útvonalak is lefordított slugot kapnak (pl. `/hu/kosar`, `/en/cart`). Az útvonal-fordítást a next-intl `pathnames` beállítása kezelje.
- Minden oldalon `hreflang` alternatívák (`ro-RO`, `hu-RO`, `en`, `x-default` → román), nyelvenkénti canonical és nyelvenkénti `sitemap.xml`.

**Nyelvválasztás**
- Nyelvváltó a fejlécben (asztali: „RO ▾” a fiók ikon mellett; mobil: a menüfiók alján) és a láblécben. Nyelvváltáskor ugyanannak az oldalnak a megfelelő nyelvű változatára visz (nem a főoldalra).
- A választás sütiben (`NEXT_LOCALE`) és bejelentkezett vásárlónál a profilban (`Customer.locale`) tárolódik.
- Első látogatáskor **nincs automatikus átirányítás** (SEO). Ha a böngésző nyelve `hu` vagy `en`, és a vásárló a román oldalon van, egy diszkrét sáv ajánlja fel a váltást („Magyarul is elérhető – átváltás”).

**Lefordítandó tartalmak (mindegyik nyelvenként tárolva)**
- Storefront fix szövegek: `messages/shop/{ro,hu,en}.json`. Mindhárom fájl kulcskészlete azonos; CI-teszt ellenőrzi, hogy nincs hiányzó kulcs.
- Termék: név, slug, rövid és hosszú leírás, SEO mezők, képek alt szövege, GPSR figyelmeztetések.
- Kategória, tulajdonság és tulajdonságérték (pl. szín: negru / fekete / black), variáns-tengely neve.
- Statikus oldalak, főoldali blokkok, bannerek, felső sáv üzenetei, USP-elemek, hírlevél-szövegek.
- E-mail-sablonok (rendelés-visszaigazolás, feladás, kosárelhagyás, jelszó, értékelés-kérés stb.).
- Akciók jelvényszövege, kupon-leírások, hűségprogram szövegei, áfa-megjegyzések (8.2), szállítási és fizetési módok neve és leírása.

**Hiányzó fordítás:** ha egy mező magyarul vagy angolul üres, a román változat jelenik meg (fallback), és a termék nem kerül ki a magyar/angol sitemapből, amíg a név és a leírás nincs lefordítva.

**Admin támogatás**
- Minden fordítható mező mellett nyelvi fülek: **RO | HU | EN**, a fül mellett jelzés, ha hiányzik a fordítás.
- Terméklistában „Fordítás” oszlop (pl. RO ✓ HU ✓ EN –) és szűrő a hiányos fordításokra.
- Tömeges CSV import/export nyelvenkénti oszlopokkal (`name_ro`, `name_hu`, `name_en` …).
- Gépi fordítás gomb **nem** kell az első verzióba; legyen egy `TranslationProvider` interfész előkészítve (Noop implementációval), hogy később (pl. DeepL) bekapcsolható legyen.

**Rendelés és kommunikáció**
- A rendelés elmenti a vásárló nyelvét (`Order.locale`); minden e-mail és a visszaigazoló oldal ezen a nyelven megy.
- A jogi oldalak mindhárom nyelven elérhetők, de mindegyik tetején jelzés: „A román nyelvű változat az irányadó.” (helyőrző, a jogász véglegesíti).
- Számla: magyar–román kétnyelvű marad (az eladó magyar, a teljesítés helye Románia); angol nyelvű vásárlónál is ez megy.

**Formázás:** a pénz minden nyelven lejben, de nyelvenkénti számformátummal: `ro` → `1.249,99 lei`, `hu` → `1 249,99 lej`, `en` → `RON 1,249.99`. Dátum és munkanap-nevek a nyelv szerint (`Intl` API).

**Keresés:** nyelvenként külön keresési index (Postgres `tsvector` nyelvenként, `unaccent`-tel), a találatok az aktuális nyelv mezőiben keresnek, fallback a románra.

## 4. Storefront – oldalak és funkciók

**Kiindulópont:** a zellia.hu felépítése, vagyis a fejléc, a menü, a szűrők és a termékoldal adatai **megmaradnak**. A vizuális megjelenés viszont teljesen új, a `design-terv.pdf` szerint: letisztult, sok fehér tér, meleg semleges színek, nagy termékképek. Ne másold a zellia.hu színeit, betűit, ikonjait vagy szövegeit.

### 4.1 Globális elemek
- **Felső sáv:** egy sorban egy adminból szerkeszthető üzenet. Például: „Livrare gratuită peste {{FREE_SHIPPING_THRESHOLD}} lei”. Több üzenet esetén forognak.
- **Fejléc:** bal oldalt logó, középen menü (Genți, Călătorie, Promoții – az aktuális nyelven), jobb oldalt keresés, **nyelvváltó (RO / HU / EN)**, fiók, kívánságlista és kosár (darabszámmal). Görgetéskor ragadós, kompakt változatra vált.
- **Menü:** asztali nézetben megamenü a kategóriafa 2. szintjével és egy kiemelt képes kártyával (adminból). Mobilon teljes képernyős fiók harmonika-szerkezettel.
- **Lábléc:** cégadatok (egyéni vállalkozó neve, címe, adószáma; adminból), linkek a statikus oldalakra, fizetési és szállítási logók, hírlevél-feliratkozás, ANPC SAL piktogram link (helyőrzőként, jogász ellenőrzi), szerzői jogi sor.
- **Cookie-banner:** Google Consent Mode v2 kompatibilis; kategóriák: szükséges, statisztika, marketing. Alapértelmezésben csak a szükséges van bekapcsolva.

### 4.2 Főoldal (a blokkok sorrendje az adminban állítható)
1. Hero (1–3 diás, kép + cím + CTA).
2. Kategória-csempék (Genți, Trolere, Rucsacuri, Genți cosmetice…).
3. „Noutăți” – új termékek karuszel.
4. „Promoții” – akciós termékek, visszaszámlálóval, ha az akciónak van vége.
5. Utazási blokk: „Ce încape în bagajul de cabină?” rövid útmutató a légitársaságok méreteihez, link a szűrt kategóriára. A méreteket adminból lehet szerkeszteni, nem beégetve.
6. USP-sáv 4 elemmel (adminból): pl. szállítási idő, 14 napos visszaküldés, utánvét, garancia.
7. Hírlevél-blokk (dupla opt-in).

### 4.3 Kategóriaoldal
- Morzsamenü (a zellia.hu-n nincs, nálunk kell), H1, rövid leírás, legfeljebb 2 sorban, „mai mult” lenyitással.
- Alkategória „chipek” vízszintesen görgethető sorban.
- **Szűrők:** ár (csúszka + mezők), szín (színminták), anyag, méret vagy űrtartalom (bőröndnél), márka, „csak raktáron lévő”, kabinbőrönd-kompatibilitás (légitársaságonként). Asztali nézetben bal oldalsáv, mobilon alsó lap. Az aktív szűrők chipként jelennek meg, egyenként törölhetők. A szűrő az URL-ben is megjelenik (megosztható, SEO-barát `?culoare=negru`).
- **Rendezés** (a zellia.hu opciói alapján): Recomandate (alap), Cele mai noi, Preț crescător, Preț descrescător, Nume A–Z, Cele mai bine evaluate.
- **Termékrács:** asztali nézetben az oldalsáv mellett 3 oszlop (oldalsáv nélküli listákban, pl. főoldal, 4), tableten 3, mobilon 2 oszlop. Oldalanként 24 termék, alatta „Încarcă mai multe” gomb és lapozás is (SEO miatt valódi `?pagina=` linkekkel).
- **Termékkártya:** 4:5 arányú kép, egérrel fölé állva második kép; jelvények (−X%, Nou, Stoc limitat); név (legfeljebb 2 sor); ár; régi ár áthúzva; kívánságlista-szív; színminták, ha a termék variánscsoport tagja; gyors „Adaugă în coș” gomb egyvariánsos terméknél.

### 4.4 Termékoldal
- **Galéria:** fő kép + bélyegképek; nagyítás asztali nézetben, lapozás (swipe) mobilon, teljes képernyős nézet. A Zellia termékeinek 5–11 képe van.
- **Fő adatok:** márka, név, cikkszám, értékelés-csillagok, ár, régi ár, kedvezmény %, és akció esetén visszaszámláló.
- **Áfa-megjegyzés az ár alatt** az aktuális áfa-mód szerint (8.2 fejezet).
- **Variánsválasztó:** a Zellia minden színt és méretet külön termékként árul (pl. „Ppb088 – Kék S”, „Ppb088 – Fekete M”). Nálunk ezeket egy **variánscsoportba** kell vonni (közös `groupCode`, pl. `PPB088`), és a termékoldalon szín- és méretválasztóként jelenjenek meg. Minden variáns külön URL, külön készlet és külön cikkszám marad.
- **Elérhetőség és várható kézbesítés:** a „În stoc / Stoc limitat / Stoc epuizat” állapot és a kiszámolt dátum. A számítás: beszállítói feladási idő + szállítási napok, munkanapokkal, az adminban beállítható zárási időponttal (pl. 12:00 után +1 nap).
- Mennyiség, **„Adaugă în coș”**, kívánságlista.
- **Hűségpont:** „Câștigi {X} puncte de fidelitate” (a zellia.hu is mutatja a szerezhető pontokat).
- **Mennyiségi kedvezmény táblázat**, ha aktív (a zellia.hu-n: 30 000 Ft felett 3%, 40 000 Ft felett 4%, 50 000 Ft felett 6%; nálunk RON-ban, adminból).
- **Lenyíló panelek:** Descriere; Specificații (dimenziók cm-ben, súly kg-ban, űrtartalom literben, anyag, kerekek, zár, pánt hossza); Livrare și retur; **Siguranța produsului** (GPSR: gyártó neve, címe, elérhetősége, figyelmeztetések); Recenzii.
- **Bőröndöknél:** „Kabin-ellenőrző”: a termék méreteit összeveti az adminban tárolt légitársasági méretekkel, és zöld vagy piros jelzést ad.
- Kapcsolódó termékek (azonos kategória vagy variánscsoport), utoljára megtekintett termékek.
- **Strukturált adatok:** JSON-LD `Product` (offers, availability, price RON), `BreadcrumbList`; Open Graph.

### 4.5 Kosár
- Tételek variánsadatokkal, mennyiségmódosítás, törlés, mentés a kívánságlistára.
- Kuponkód-mező; hűségpont-beváltás (bejelentkezett vásárlónak, a szabályok szerint).
- **Ingyenes szállítás sáv:** „Mai adaugă {X} lei pentru livrare gratuită”.
- Összesítő: részösszeg, kedvezmények (soronként, névvel), szállítás, utánvét díja, végösszeg, áfa-megjegyzés.

### 4.6 Pénztár (egy oldalas)
- Vendégként és bejelentkezve is működik.
- **Román címmezők:** Nume, Prenume, Telefon (+40 formátum validálással), E-mail, **Județ** (legördülő, 41 megye + București), Localitate, Stradă și număr, Bloc / Scară / Apartament (opcionális), Cod poștal (6 számjegy).
- **Számlázási adatok:** csak magánszemély. **Ne legyen „persoană juridică”, cégnév vagy CUI mező.** Az ÁSZF-ben rögzítjük, hogy a bolt kizárólag fogyasztóknak értékesít.
- Szállítási mód(ok) az adminból, díjjal és várható idővel.
- Fizetési mód: kártya (Stripe Payment Element) vagy utánvét (adminban beállítható díjjal; adminból kikapcsolható).
- **Kötelező jelölőnégyzet:** ÁSZF és adatkezelési tájékoztató elfogadása (linkkel). **Nem kötelező, alapból üres:** hírlevél-feliratkozás.
- A gomb felirata egyértelműen fizetési kötelezettséget jelez: „Plasează comanda cu obligație de plată”.
- **Visszaigazoló oldal és e-mail:** rendelésszám, tételek, összeg, fizetési mód, várható kézbesítés, elállási tájékoztató és a `formular-de-retragere` linkje.

### 4.7 Fiók
Rendelések (állapottal, követési linkkel), címek, hűségpont-egyenleg és -történet, kívánságlista, hírlevél-beállítás, GDPR adatletöltés (JSON) és fióktörlés-kérés.

### 4.8 Keresés
Fejlécben azonnali javaslatok (termék + kategória), találati oldal szűrőkkel. Postgres full-text keresés `unaccent`-tel, hogy a „geanta” is megtalálja a „geantă”-t, plusz `pg_trgm` az elgépelésekre.

## 5. Adminfelület (magyar nyelvű, angolra váltható, UNAS-szerű)

**Elrendezés:** bal oldali, csoportosított menü; felső sávban keresés (termék, rendelés, vásárló), értesítések és felhasználói menü. Minden lista: szűrés, rendezés, oszlopválasztás, tömeges műveletek, CSV export. A szerepköröket és a jogosultságokat lásd az 5.11 pontban.

### 5.1 Irányítópult
- Bevétel (RON), rendelésszám, átlagos kosárérték: ma, 7 nap, 30 nap, idén; grafikon.
- Teendők: új rendelések, továbbításra váró rendelések, sikertelen szinkronok, alacsony készlet, moderálásra váró értékelések.
- **Adózási határfigyelő** (fontos, az eladó adózása miatt):
  - Idei **uniós távértékesítés EUR-ban** a 10 000 EUR-s határhoz képest.
  - Idei román forgalom a **395 000 RON**-os román SME-határhoz képest.
  - Idei teljes uniós forgalom a **100 000 EUR**-s SME-határhoz képest.
  - Idei bevétel **HUF-ban** az adminban megadott átalányadós határhoz képest (2026-ban 19 368 000 Ft; az érték beállítás, ne legyen beégetve).
  - 80%-nál sárga, 95%-nál piros figyelmeztetés.
  - Az átváltáshoz napi árfolyam kell: BNR (bnr.ro XML) és MNB, vagy kézi érték.

### 5.2 Termékek
- **Lista:** kép, név, cikkszám, variánscsoport, kategória, ár, készlet (saját és beszállítói), állapot, utolsó szinkron.
- **Tömeges műveletek:** ár-, kategória- és állapotmódosítás, akcióhoz adás, export.
- **Szerkesztő fülek:**
  1. Alapadatok: név (RO), slug, márka, cikkszám, gyártói cikkszám, variánscsoport-kód, variáns-tulajdonságok (szín, méret), állapot (piszkozat, aktív, archivált).
  2. Leírás: rövid és hosszú leírás (rich text), **RO | HU | EN fülekkel**.
  3. Tulajdonságok: az 5.4 pontban definiált attribútumok kitöltése.
  4. Képek: feltöltés, sorrend húzással, alt szöveg (RO), első kép = fő kép.
  5. Árazás: eladási ár RON-ban, régi ár; beszállítói nettó és bruttó ár HUF-ban; **árrés-kalkulátor** (árfolyammal); figyelmeztetés, ha az árrés a beállított minimum alatt van.
  6. Készlet: beszállítói készlet (szinkronból, csak olvasható), biztonsági puffer, készleten kívüli viselkedés (elrejt / látható „Stoc epuizat” / előrendelhető).
  7. SEO: meta cím és leírás, canonical, OG-kép.
  8. Beszállító: beszállító, beszállítói termékazonosító, beszállítói SKU, forrás-URL, a leképezés állapota.
  9. **Jogi adatok:** GPSR (gyártó neve, címe, e-mail, figyelmeztetések RO) és **csomagolás EPR-hez** (anyagok és súly gramm/db, pl. karton 300 g, műanyag 20 g).
- **Árazási szabályok (globális, termékre felülírható):** HUF→RON árfolyam (kézi vagy napi BNR), árrés %, kerekítés (pl. ,99 végződés), minimum árrés.
- **CSV import/export** oszlop-leképezéssel és próbafuttatással (dry-run).

### 5.3 Kategóriák
Fa nézet húzd-és-ejtsd rendezéssel; név, slug, leírás és SEO nyelvenként (RO | HU | EN), kép; a kategóriában használt szűrők (attribútumkészlet) kiválasztása; megjelenítés a menüben (be/ki).

### 5.4 Tulajdonságok (attribútumok)
Típus (szöveg, szám + mértékegység, választólista, szín), megjelenítési név és értékek nyelvenként, szűrhető-e, sorrend. Seed: Culoare, Material, Dimensiuni (Î × L × A cm), Greutate (kg), Volum (l), Tip roți, Lacăt TSA, Lungime curea (cm), Compartiment laptop (inch).

### 5.5 Rendelések
- **Állapotok:**
  1. Új
  2. Fizetésre vár (kártya)
  3. Fizetve / Utánvétes – visszaigazolva
  4. Beszállítónak továbbítva
  5. Beszállító visszaigazolta
  6. Feladva (követőszám)
  7. Kézbesítve
  8. Lezárva (elállási idő után)

  Mellékágak: Lemondva, Visszaküldés folyamatban, Visszatérítve.
- **Részletek:** tételek, árak, kedvezmények, pontok, címek, fizetés (Stripe azonosító), **idővonal** (minden állapotváltás, e-mail, integrációs hívás), belső megjegyzés.
- **Műveletek:**
  - „Továbbítás a beszállítónak”: az aktív adapterrel, illetve automatikusan a beállítás szerint.
  - Követőszám rögzítése, ami e-mailt küld a vásárlónak.
  - Számla kiállítása (számlázó adapter).
  - Visszatérítés (Stripe, részleges is).
  - Lemondás.
- **Visszaküldések (RMA):** igény rögzítése, állapotok, visszatérítés; a pontok visszavonása.

### 5.6 Vásárlók
Lista és adatlap: rendelések, összes költés, pontegyenleg, hírlevél-állapot, címkék; GDPR-műveletek (export, anonimizálás).

### 5.7 Marketing
- **Kuponok:** kód, típus (%, fix RON, ingyenes szállítás), minimum kosárérték, érvényesség, felhasználási limit (összes és vásárlónkénti), termék- és kategóriaszűkítés, kombinálható-e más kedvezménnyel.
- **Akciók (automatikus):** termékekre, kategóriákra vagy variánscsoportokra; % vagy fix akciós ár; kezdés és vége; visszaszámláló megjelenítése (be/ki); jelvény szövege. A zellia.hu-n is van ilyen („Akcióból hátralévő idő”).
- **Mennyiségi (kosárérték-alapú) kedvezmény:** sávok RON-ban, %.
- **Ingyenes szállítás küszöb.**
- **Főoldal és bannerek:** hero diák, csempék, termékblokkok szabállyal (új, akciós, kategória, kézi válogatás), USP-elemek, felső sáv üzenetei. Ütemezés kezdés és vége dátummal.
- **Hírlevél:** feliratkozók, dupla opt-in, CSV export; szolgáltató-adapter előkészítve (pl. Brevo), egyelőre csak tárolás és export.
- **Kosárelhagyás:** e-mail X óra után, opcionális kuponnal; ki- és bekapcsolható.
- **Termékfeedek:** Google Merchant (XML), Meta katalógus (CSV), compari.ro (XML). Automatikusan frissülő URL-ek, token védelemmel.
- **Követőkódok:** GA4, Meta Pixel; csak hozzájárulás után töltődnek.

**Kedvezmények számítási sorrendje** (a `src/domain/pricing` modulban, unit tesztekkel):
1. Akciós ár
2. Mennyiségi kedvezmény
3. Kupon
4. Hűségpont-beváltás
5. Szállítás és utánvét

A kombinálhatóság szabályai az adminban állíthatók.

### 5.8 Hűségprogram
- Be- és kikapcsolható.
- **Gyűjtés:** pont / 1 RON (alap: a fizetett összeg 2%-a pontban; a zellia.hu 18 990 Ft-os termékre 380 pontot ad, ez 2%).
- **Beváltás:** pont értéke RON-ban, minimum beváltható pont, a kosár legfeljebb X%-a fizethető pontból.
- **Jóváírás:** a pontok „függőben” állapotban keletkeznek, és a kézbesítés után **14 nap elteltével** válnak beválthatóvá (elállási idő). Visszaküldéskor visszavonódnak.
- **Lejárat:** X hónap (beállítható).
- **Bónuszpontok:** regisztráció, értékelés írása, születésnap (opcionális).
- **Főkönyv (ledger):** minden mozgás tételesen, kézi korrekció indoklással. Riport a nyitott pontkötelezettségről RON-ban.

### 5.9 Értékelések
Moderálás (jóváhagy, elutasít, válasz). Csak igazolt vásárló írhat, a rendelés kézbesítése után kap e-mailes felkérést.

### 5.10 Tartalom
Statikus oldalak szerkesztése (rich text, RO | HU | EN); e-mail-sablonok nyelvenként (változókkal, előnézettel); a storefront fix szövegeinek felülírása mindhárom nyelven (a `messages/shop/*.json` kulcsai adminból szerkeszthetők); **Fordítások** nézet: a hiányzó fordítások listája típusonként.

### 5.11 Beállítások
- **Bolt:** név (`{{BRAND}}`), domain, logó, favicon, kapcsolati adatok; **eladó adatai** (név, cím, adószám, EU-s közösségi adószám vagy EX azonosító, EPR-regisztrációs szám) – ezek a láblécben és a számlán is megjelennek.
- **Pénznem és árfolyam:** RON; HUF→RON és EUR→RON árfolyamforrás (BNR napi vagy kézi).
- **Áfa-mód** (8.2 fejezet).
- **Szállítás:** módok (név, ár, ingyenes küszöb, utánvét díja, várható napok, zárási időpont), zóna: Románia.
- **Fizetés:** Stripe kulcsok (titkosítva), utánvét be/ki.
- **Légitársasági kabinméretek:** táblázat (légitársaság, csomagtípus, max. méret cm, max. súly kg).
- **E-mail:** SMTP, feladó, másolat címzett.
- **Felhasználók:** szerepkörök: Tulajdonos (minden), Operátor (rendelések, termékek, marketing; beállítások és integrációk nélkül). Kötelező 2FA.
- **Biztonsági mentés:** utolsó mentés ideje, kézi mentés gomb.

### 5.12 Integrációk (központi modul, lásd 6. fejezet)
- Kártyák: **Beszállító (Zellia)**, **Számlázó**, **Hírlevél-szolgáltató**, **Fizetés**.
- Beszállító kártya:
  - mód választása: Kézi / E-mail / CSV-XML feed / Shoprenter API;
  - hitelesítő adatok (titkosítva);
  - „Kapcsolat tesztelése” gomb;
  - ütemezés (készletszinkron gyakorisága, automatikus rendelés-továbbítás be/ki);
  - mezőleképezés (beszállítói SKU ↔ saját termék), párosítatlan tételek listája;
  - utolsó futások naplója hibákkal és „Újrapróbálás” gombbal;
  - a mi webhook-végpontunk URL-je és titkos kulcsa megjelenítve.

### 5.13 Riportok
- Értékesítés időszak, kategória és termék szerint.
- **Árrés-riport** (eladás RON vs. beszállítói költség HUF, átváltva).
- **Adózási határfigyelő** részletesen, havi bontásban.
- **EPR csomagolási riport:** havonta, Romániába kiküldött csomagolás anyagonként kg-ban, a termékek csomagolási adataiból és a kiszállított mennyiségekből; CSV export a román képviselő számára.
- Hűségpont-kötelezettség.
- Kuponhasználat.

### 5.14 Napló
Minden adminművelet és integrációs hívás naplózva: ki, mit, mikor, előtte és utána állapot. A titkos adatok kitakarva.

## 6. Beszállítói integráció (előkészítés)

**Cél:** a rendelések és a készlet kezelése ne függjön attól, hogy később milyen összekötés lesz elérhető. Most egy működő kézi/feed megoldás kell és egy kész, mockkal tesztelt Shoprenter adapter.

### 6.1 Interfész
```ts
export interface SupplierAdapter {
  readonly id: 'manual' | 'email' | 'feed' | 'shoprenter';
  testConnection(): Promise<HealthResult>;
  fetchCatalog?(opts: { since?: Date }): AsyncIterable<SupplierProduct>;   // opcionális
  fetchStock(skus: string[]): Promise<SupplierStock[]>;                    // sku, quantity, updatedAt
  fetchPrices?(skus: string[]): Promise<SupplierPrice[]>;                  // HUF nettó/bruttó
  forwardOrder(order: ForwardOrderPayload): Promise<ForwardResult>;        // externalId, status
  fetchOrderStatus?(externalId: string): Promise<SupplierOrderStatus>;     // tracking is
  handleWebhook?(req: Request): Promise<WebhookEvent[]>;
}
```
A `ForwardOrderPayload` tartalmazza: saját rendelésszám, **szállítási cím (a román vásárlóé)**, tételek (beszállítói SKU, mennyiség), utánvét összege, ha van, megjegyzés. Számlázási adat nem kell, mert a beszállító nekünk számláz.

### 6.2 Implementációk
1. **ManualAdapter (kész, ez az alapértelmezés):** a rendelés továbbításakor PDF/CSV „beszállítói rendelőlap” készül, letölthető, és a rendelés a „Továbbítva” állapotba kerül. A készletet CSV-feltöltéssel lehet frissíteni.
2. **EmailAdapter (kész):** a rendelőlapot automatikusan elküldi a beszállító e-mail címére. A visszaigazolás és a követőszám kézzel kerül rögzítésre.
3. **FeedAdapter (kész):** a készletet és opcionálisan az árat egy URL-ről húzza (XML vagy CSV), konfigurálható mezőleképezéssel (XPath vagy oszlopnév). Időzített futás.
4. **ShoprenterApiAdapter (előkészítve, mockolt szerverrel tesztelve):**
   - Token: `POST https://oauth.app.shoprenter.net/{shopName}/app/token`, `grant_type=client_credentials`, `client_id`, `client_secret`. Válasz: Bearer JWT, kb. 3600 mp lejárattal. Lejárat előtt automatikus megújítás.
   - API alap: `https://{shopName}.api2.myshoprenter.hu/api/`, fejlécek: `Authorization: Bearer …`, `Content-Type: application/json`, `Accept: application/json` (enélkül XML-t ad vissza).
   - **Korlát: 3 kérés / mp / alkalmazás / bolt.** Kliensoldali token-bucket és 429-es válasznál exponenciális visszalépés. A tömeges lekéréshez a Shoprenter Batch végpontja használható.
   - Webhookok a Shoprenter oldalán: `order_confirm`, `order_status_change` (termék- és készletváltozásra nincs webhook, ezért a készlet **lekérdezéssel** frissül).
   - A pontos termék-, készlet- és rendelésmezőket a https://doc.shoprenter.hu dokumentációból kell leképezni. Ahol bizonytalan, `TODO(verify-shoprenter-field)` jelöléssel hagyd, és a leképezés legyen konfigurálható.
   - **Megjegyzés:** ehhez a beszállítónak (Zellia) kell létrehoznia egy egyedi API klienst a saját Shoprenter boltjában, és átadnia a `client_id`/`client_secret` párost. Ez jelenleg nincs meg. Az adapter mögé egy **mock szerver** kerüljön (`/test/mocks/shoprenter`), amivel az e2e tesztek futnak.

### 6.3 Folyamatok
- **Rendelés-továbbítás:** a „Fizetve” vagy „Utánvétes – visszaigazolva” állapot egy `forward-order` jobot indít (ha az automatikus mód be van kapcsolva). Lépései: adapter → `externalId` mentése → „Beszállítónak továbbítva”. Hiba esetén 5 újrapróbálás exponenciális várakozással, utána „Sikertelen továbbítás” jelzés az irányítópulton. **Idempotencia:** a saját rendelésszám a kulcs, egy rendelés legfeljebb egyszer kerülhet továbbításra.
- **Készletszinkron:** a `sync-stock` job a beállított gyakorisággal fut (alap: 30 perc). Az elérhető mennyiség = beszállítói készlet − puffer. 0 vagy kevesebb esetén a termék a beállított viselkedést követi. A kosárba tételkor és a pénztárban újraellenőrzés történik a legutóbbi szinkron alapján.
- **Árváltozás-figyelés:** ha a beszállítói ár X%-nál többet változik, értesítés megy, de az eladási ár nem változik automatikusan.
- **Állapot-visszacsatolás:** webhook vagy lekérdezés alapján a beszállító állapota („feladva” + követőszám) frissíti a rendelést, és e-mailt küld a vásárlónak.

### 6.4 Számlázó adapter (előkészítés)
`InvoicingAdapter` interfész (`createInvoice`, `cancelInvoice`, `getPdf`), implementációk: `NoopAdapter` (kézi számlázás, csak jelöli a rendelést), `SzamlazzHuAdapter` és `BillingoAdapter` vázként, mockkal. A számlán az eladó magyar adatai, a vevő román címe, a tételek RON-ban és az **áfa-módhoz tartozó megjegyzés** szerepel (8.2 fejezet); a nyelv lehetőleg kétnyelvű (magyar–román), ha a szolgáltató támogatja. A számlát a vásárló e-mailben kapja.

## 7. Adatmodell (Prisma, fő entitások)

`Product` (id, slug, name, brand, sku, manufacturerSku, groupCode, status, descriptionShort, descriptionLong, priceRon, compareAtPriceRon, supplierId, supplierSku, supplierPriceHuf, supplierStock, stockBuffer, outOfStockBehavior, gpsr*, packaging[] {material, grams}, seo*, createdAt…)
`ProductImage`, `ProductAttributeValue`, `Attribute`, `AttributeOption`
`Category` (fa: parentId, position, slug, nameRo, …), `ProductCategory`
`VariantGroup` (code, variantAxes: ['color','size'])
`Customer`, `Address`, `Wishlist`
`Cart`, `CartItem` (vendégnek cookie-azonosítóval)
`Order` (publicId, number, status, totals*, vatMode snapshot, currency, paymentMethod, stripePaymentIntentId, shipping*, codFee, pointsEarned, pointsRedeemed, supplierExternalId, trackingNumber, invoiceId…), `OrderItem` (az ár és a név pillanatképe), `OrderEvent` (idővonal)
`ReturnRequest`
`Coupon`, `CouponRedemption`, `Promotion`, `PromotionTarget`, `VolumeDiscountTier`
`LoyaltyAccount`, `LoyaltyLedgerEntry` (type: earn_pending | earn_available | redeem | expire | revert | adjust)
`Review`
`Page`, `EmailTemplate`, `HomepageBlock`, `Banner`, `AnnouncementBarMessage`
`NewsletterSubscriber` (status, doubleOptInToken, consentAt, source)
`Setting` (kulcs-érték, típusos, titkosított mezőkkel), `ExchangeRate` (date, pair, rate, source)
`IntegrationConnection` (type, adapterId, encryptedCredentials, config, enabled), `IntegrationRun` (job, status, startedAt, finishedAt, stats, error), `IntegrationLog`
`AuditLog`, `AdminUser` (role, totpSecret)

**Fordítások tárolása:** a fordítható mezők külön `*Translation` táblákban (`ProductTranslation`, `CategoryTranslation`, `AttributeTranslation`, `AttributeOptionTranslation`, `PageTranslation`, `EmailTemplateTranslation`, `HomepageBlockTranslation` stb.), kulcs: (`entityId`, `locale`). A `Customer` és az `Order` kap egy `locale` mezőt.

A pénzösszegeket **egész számként, baniban** (1 RON = 100 bani) tárold, a HUF-ot egész forintban. Ne használj lebegőpontos számot pénzre.

## 8. Jogi és adózási követelmények a kódban

### 8.1 Általános
- Minden jogi szöveg **helyőrző** legyen („[JOGÁSZ TÖLTI KI]”), szerkeszthető oldalként. Ne generálj jogi szöveget.
- Elállási jog: 14 nap, `formular-de-retragere` oldal letölthető mintával; a visszaigazoló e-mail tartalmazza a linket.
- Árak mindig végösszegben, RON-ban; akciós árnál a régi ár mellett „Cel mai mic preț din ultimele 30 de zile” megjelenítése (Omnibus). Ehhez **ártörténetet** kell tárolni, hogy ez kiszámolható legyen.
- GPSR adatok minden termékoldalon.
- GDPR: hozzájárulások naplózása (mikor, mire, milyen szöveggel), adatexport, törlés/anonimizálás, adatmegőrzési beállítás.
- A cookie-k és követőkódok csak hozzájárulás után töltődnek.

### 8.2 Áfa-módok (Beállítások → Áfa)

| Mód | Mikor | Ár | Termékoldali és számlamegjegyzés (adminban szerkeszthető) |
| --- | --- | --- | --- |
| `HU_SUBJECT_EXEMPT` (alapértelmezett) | Indulás; évi 10 000 EUR uniós távértékesítés alatt | Áfa nélkül | RO: „Prețul nu include TVA – vânzător scutit de TVA (regim de scutire pentru întreprinderi mici, Ungaria).” HU számlán: „Alanyi adómentes.” |
| `EU_SME_CROSS_BORDER` | 10 000 EUR felett, román SME-mentességgel (EX azonosító) | Áfa nélkül | Az adminban megadott szöveg + EX azonosító |
| `OSS_RO_21` | Ha OSS-sel kell áfázni | Az ár 21% román áfát tartalmaz | „Prețul include TVA 21%.” A számlán áfa soronként, OSS-jelöléssel |

A mód váltása **csak az új rendelésekre** vonatkozik; a rendelés elmenti a saját áfa-módját (snapshot). Az áfakulcs adminból módosítható legyen, ne konstans.

## 9. Nem funkcionális követelmények

- **Teljesítmény:** Lighthouse mobil ≥ 90 (Performance, SEO, Best Practices), LCP < 2,5 s 4G-n. Kategória- és termékoldalak ISR vagy cache-elve, készlet- és árfrissítéskor célzott újravalidálás.
- **Akadálymentesség:** WCAG 2.1 AA (kontrasztok a `design-tokens.json`-ban már ellenőrizve), billentyűzetes navigáció, fókuszkeret, alt szövegek, ARIA a menükön és a lenyíló paneleken.
- **SEO:** nyelvenkénti `sitemap.xml`, `robots.txt`, nyelvenkénti canonical, `hreflang` (`ro-RO`, `hu-RO`, `en`, `x-default`), beszédes, lefordított URL-ek, 301-es átirányítás-kezelő az adminban.
- **Biztonság:** OWASP top 10; rate limit a bejelentkezésen és a kuponellenőrzésen; CSRF; titkos adatok AES-256-GCM titkosítással (`APP_ENCRYPTION_KEY`); Stripe webhook-aláírás ellenőrzése; a saját webhook-végpontjaink HMAC-kel védve; admin csak 2FA-val.
- **Megbízhatóság:** a jobok idempotensek; minden külső hívásnak van időkorlátja; egészség-végpont (`/api/health`).
- **Mentés:** napi adatbázis-mentés a tárolóba, 30 napos megőrzéssel; visszaállítási útmutató a `README.md`-ben.
- **Tesztek:**
  - Unit: árazás, akciók, kupon, mennyiségi kedvezmény, pontok, áfa-mód, várható kézbesítés.
  - Integráció: adapterek a mock szerverrel.
  - E2E (Playwright): böngészés → kosár → pénztár kártyával (Stripe teszt) és utánvéttel; admin rendelés-továbbítás; kupon és pontbeváltás.
- **CI:** lint, typecheck, unit, e2e, build minden pushra a `main` ágon.

## 10. Design

- A vizuális terv a **`design-terv.pdf`**, a tokenek a **`design-tokens.json`** fájlban vannak. A Tailwind témát ebből generáld; színt, betűméretet és árnyékot ne írj be kézzel.
- Betűk: **Fraunces** (címsorok, csak H1–H2 és kiemelések) és **Inter** (minden más). Mindkettő `latin-ext` készlettel, mert a román ékezetek (ă, â, î, ș, ț) kellenek. Saját hosztolással (`next/font`), Google CDN nélkül.
- Ikonok: Lucide, 1,5 px vonalvastagság.
- Termékképek háttere `surface-sand`, 4:5 arány, `object-fit: contain`, hogy a különböző beszállítói fotók egységesek legyenek.
- Az admin a shadcn/ui alapstílusát használja a tokenek színeivel; sűrűbb, táblázatcentrikus elrendezésben.

## 11. Kiadások és szeletek (a fejlesztés sorrendje)

A fejlesztés **függőleges szeletekben** halad. Egy szelet = egy végigfuttatható funkció a felülettől az adatbázisig, tesztekkel, kb. fél–egy nap munka. A szeletek sorrendje kötelező, mert mindegyik az előzőekre épül. A cél: **az R1 végén eladásra kész webshop**, utána jönnek a kiegészítők.

Az állapotukat a `PLAN.md` követi. Az elkészült szeletek bejegyzései a `PROGRESS.md`-be kerülnek. A szeletenkénti munkaciklust az `AGENTS.md` írja le.

Minden szelet közös elfogadási feltétele: a lint, a typecheck, a unit tesztek és az érintett e2e tesztek zöldek; az érintett oldalak mindhárom nyelven működnek, és 390 px, illetve 1440 px szélességen megfelelnek a `design-terv.pdf`-nek.

### R0 – Alapok (működő váz)

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S0.1 | Projektváz: Next.js, TypeScript strict, pnpm, ESLint, Prettier, Vitest, Playwright, Docker Compose (app, worker, postgres, caddy), `.env.example`, `README` indítási leírással, `/api/health` | `docker compose up` után a health végpont OK; minden parancs (`pnpm dev`, `lint`, `typecheck`, `test`, `test:e2e`) fut |
| S0.2 | CI/CD: GitHub Actions minden pushra (lint, typecheck, unit, e2e, build); staging telepítő job, ami csak akkor fut, ha a `STAGING_*` titkos változók meg vannak adva | A CI zöld a fő ágon; a staging job titkok nélkül kihagyódik, nem hibázik |
| S0.3 | Design rendszer: Tailwind téma a `design-tokens.json`-ból, betűk (Fraunces, Inter, latin-ext), alapkomponensek (Button, Input, Select, Checkbox, Badge, Chip, Card, ProductCard, Price, Accordion, Sheet, Toast, Skeleton), `/dev/ui` katalógusoldal (csak fejlesztői módban) | A `/dev/ui` képernyőképe megfelel a PDF 6. oldalának; nincs nyers hex szín a komponensekben |
| S0.4 | i18n és keret: next-intl (ro alap, hu, en), lefordított útvonalak, fejléc, megamenü, mobilmenü, nyelvváltó, felső sáv, lábléc, cookie-banner váz, fordításikulcs-teljességi teszt | Az üres főoldal mindhárom nyelven megjelenik; a nyelvváltó ugyanarra az oldalra visz; a kulcsteszt zöld |
| S0.5 | Adatmodell és seed: a 7. fejezet teljes Prisma sémája (fordítási táblákkal); seed: kategóriafa 3 nyelven, 24 termék variánscsoportokkal és tulajdonságokkal, helyőrző képek, 1 admin, 6 rendelés különböző állapotban | `pnpm db:migrate && pnpm db:seed` hibátlan; a seed élethű bemutatóra alkalmas |
| S0.6 | Admin váz: Auth.js bejelentkezés, kötelező TOTP 2FA, szerepkörök (Tulajdonos, Operátor), admin elrendezés (oldalsáv, felső sáv), napló (AuditLog) alap | Bejelentkezés 2FA-val működik; az Operátor nem éri el a Beállításokat (teszt) |

### R1 – Eladásra kész (ez a legfontosabb)

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S1.1 | Kategóriaoldal: morzsamenü, alkategória-chipek, szűrők (ár, szín, anyag, márka, készlet, kabinméret), rendezés, lapozás + „Încarcă mai multe”, szűrők az URL-ben (4.3) | A seedből szűrhető, rendezhető lista; e2e teszt szűr és lapoz |
| S1.2 | Termékoldal: galéria, variánsválasztó (szín, méret), ár + áfa-megjegyzés, készlet, várható kézbesítés, kabin-ellenőrző, lenyíló panelek, GPSR, kapcsolódó termékek, JSON-LD (4.4) | Variánsváltás URL-t vált; a kézbesítési dátum unit tesztelt; a JSON-LD validál |
| S1.3 | Főoldal a blokkokkal (4.2), egyelőre seedből | Megfelel a PDF 7. oldalának |
| S1.4 | Keresés: azonnali javaslatok, találati oldal, nyelvenkénti index, ékezetfüggetlenség (4.8) | A „geanta” megtalálja a „geantă”-t; e2e teszt |
| S1.5 | Kosár: vendég és bejelentkezett kosár, mennyiség, törlés, ingyenes szállítás sáv, összesítő áfa-megjegyzéssel (4.5) | Az árazás unit tesztelt; a kosár megmarad frissítés után |
| S1.6 | Pénztár utánvéttel: román címmezők, megye-lista, validáció, szállítási mód, utánvét díja, kötelező jelölők, rendelés létrehozása, visszaigazoló oldal (4.6) | E2E: utánvétes rendelés 3 nyelven; nincs céges vásárlás mező |
| S1.7 | Kártyás fizetés: Stripe Payment Element (RON), webhook-megerősítés, sikertelen fizetés kezelése | E2E Stripe teszt kártyával; a webhook-aláírás ellenőrzött |
| S1.8 | Tranzakciós e-mailek a vásárló nyelvén: visszaigazolás, feladás (követőszámmal), lemondás; elállási tájékoztató linkje | E-mail-sablon tesztek 3 nyelven (snapshot) |
| S1.9 | Vásárlói fiók: regisztráció, belépés, jelszó-visszaállítás, rendelések, címek, kívánságlista, nyelvi beállítás, GDPR adatexport és törlés-kérés (4.7) | E2E: regisztráció → rendelés → megjelenik a fiókban |
| S1.10 | Admin termékek: lista szűrőkkel és tömeges műveletekkel, szerkesztő fülek (5.2) RO/HU/EN fordítási fülekkel, képfeltöltés és sorrend, variánscsoport, árazás és árrés-kalkulátor, GPSR és **csomagolási (EPR) adatok** | Egy termék adminból felvihető, és a boltban mindhárom nyelven megjelenik |
| S1.11 | Admin CSV import/export nyelvenkénti oszlopokkal, oszlop-leképezéssel és próbafuttatással | 20 termék importja tesztfájlból hibátlan; a hibás sorokat listázza |
| S1.12 | Admin kategóriák (fa, húzással rendezés) és tulajdonságok (5.3, 5.4) | A szűrők a kategória tulajdonságkészletéből jönnek |
| S1.13 | Admin rendelések: lista, állapotgép (5.5), idővonal, belső megjegyzés, követőszám rögzítése → e-mail, lemondás, Stripe-visszatérítés | Az állapotgép unit tesztelt; tiltott átmenet nem lehetséges |
| S1.14 | Admin beállítások: eladó adatai, áfa-mód (8.2), szállítási módok, fizetési módok, árazási szabályok, árfolyam (BNR napi vagy kézi), kabinméret-táblázat, SMTP | Az áfa-mód váltása csak az új rendelésekre hat (teszt) |
| S1.15 | Beszállító: SupplierAdapter interfész, ManualAdapter (PDF/CSV rendelőlap), EmailAdapter, automatikus továbbítás job (idempotens, újrapróbálással), Integrációk oldal alapja, CSV-s készletfrissítés (6. fejezet) | Fizetett rendelés → e-mail a beszállítónak → „Továbbítva” állapot; dupla továbbítás nem lehetséges |
| S1.16 | Jogi minimum: statikus oldalak 3 nyelven helyőrzővel, működő cookie-consent (Consent Mode v2), elállási űrlap, hozzájárulás-napló, lábléc cégadatai (8.1) | Hozzájárulás nélkül nem töltődik követőkód (teszt) |
| S1.17 | SEO: nyelvenkénti sitemap, hreflang, canonical, robots, Open Graph, 301-es átirányítás-kezelő | Validátorok hibátlanok; a sitemap csak lefordított oldalakat tartalmaz hu/en alatt |
| S1.18 | Élesítés: éles Docker konfiguráció, Caddy HTTPS, napi mentés a tárolóba és visszaállítási útmutató, gyors Lighthouse- és axe-kör a fő oldalakon | A `README` alapján egy új VPS-re telepíthető; Lighthouse mobil ≥ 85; axe kritikus hiba nincs |

**Az R1 végén:** összefoglaló a `PROGRESS.md`-ben és a chatben (mit tud a bolt, hogyan indítható és telepíthető, a teljes „Döntésre vár” lista), majd megállás nélkül jöhet az R2.

### R2 – Marketing és hűség

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S2.1 | Akciók: időzített akciós árak, visszaszámláló, jelvények, **ártörténet és „legalacsonyabb ár az elmúlt 30 napban”** (Omnibus) | Unit teszt az ártörténetre; az akció magától indul és ér véget |
| S2.2 | Kuponok (5.7) | A kedvezmények sorrendje és kombinálhatósága unit tesztelt |
| S2.3 | Mennyiségi (kosárérték-alapú) kedvezmény | A sávok a termékoldalon és a kosárban is helyesen jelennek meg |
| S2.4 | Főoldal-szerkesztő, bannerek, felső sáv üzenetei adminból, ütemezéssel | A főoldal blokkjai adminból rendezhetők, és nyelvenként szerkeszthetők |
| S2.5 | Hűségprogram (5.8): gyűjtés, függő → beváltható pont 14 nap után, beváltás a kosárban, lejárat, főkönyv, kézi korrekció | A pontok teljes életciklusa unit tesztelt, visszaküldéssel együtt |
| S2.6 | Hírlevél (dupla opt-in, export) és kosárelhagyás e-mail | E2E: feliratkozás → megerősítő e-mail → aktív állapot |
| S2.7 | Értékelések: kérő e-mail kézbesítés után, moderálás, csillagok a kártyán és a termékoldalon | Csak igazolt vásárló írhat (teszt) |
| S2.8 | Termékfeedek: Google Merchant, Meta, compari.ro, tokennel védve | A feedek validálnak |
| S2.9 | Admin vásárlók modul és visszaküldések (RMA) | Visszaküldés → visszatérítés → pontok visszavonása végigfut |

### R3 – Integráció, riportok, finomhangolás

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S3.1 | FeedAdapter: készlet és ár URL-ről (XML/CSV), mezőleképezés adminból, ütemezett szinkron, párosítatlan SKU-k listája | Tesztfeeddel a készlet frissül, és a termékek elérhetősége változik |
| S3.2 | ShoprenterApiAdapter mock szerverrel (6.2), token-megújítás, 3 kérés/mp korlát, webhook-fogadás | Mock szerverrel a továbbítás, a készletlekérés és az állapot-visszacsatolás végigfut; 429-es válasz kezelve |
| S3.3 | Számlázó adapter: Noop + Számlázz.hu és Billingo váz mockkal (6.4) | Számla-létrehozás mockkal; a számlán az áfa-módnak megfelelő megjegyzés |
| S3.4 | Irányítópult: KPI-k, teendők, **adózási határfigyelő** (5.1) | A határfigyelő tesztadatokkal helyes százalékot mutat |
| S3.5 | Riportok (5.13): értékesítés, árrés, EPR csomagolási riport (visszamenőleg is), pontkötelezettség, kuponhasználat | Az EPR CSV egy ismert tesztadathalmazon helyes kg-okat ad |
| S3.6 | Admin angol nyelve, „Fordítások” nézet a hiányzó fordításokról, TranslationProvider interfész (Noop) | Az admin teljesen használható angolul |
| S3.7 | Végső minőségi kör: teljesítmény, akadálymentesség, biztonsági átnézés (OWASP), függőségek frissítése | Lighthouse mobil ≥ 90; axe hibamentes; nincs magas kockázatú függőség |

### R4 – Élesítésre felkészítés

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S4.1 | Ellenőrzés és Docker-próba: a teljes e2e csomag újrafuttatása és a hibák javítása; GitHub Actions job, ami felépíti a Docker image-eket, elindítja a `docker compose` stacket, ellenőrzi a `/api/health` végpontot, és Playwright smoke tesztet futtat a konténer ellen (főoldal, termékoldal, kosár, utánvétes rendelés, admin bejelentkezés) | A teljes e2e zöld; a Docker smoke job zöld a GitHubon |
| S4.2 | Tartalomszerkesztők (5.10): statikus oldalak, e-mail-sablonok és a bolt fix szövegei adminból, RO/HU/EN fülekkel és előnézettel; bekötés a Fordítások nézetbe | A „Nincs szerkesztő még” jelzés eltűnik; a szerkesztett szöveg megjelenik a boltban és az e-mailben |
| S4.3 | Jogi kiegészítések: online elállási funkció (jól látható „Retragere din contract”: fiókban és vendégeknek rendelésszám + e-mail alapján; visszaigazoló e-mail a vásárló nyelvén; a rendelés „Visszaküldés folyamatban” állapotba kerül); ANPC SAL piktogram (kép és link adminból, 250×50 px, a láblécben); visszaküldési cím és útmutató adminból, az elállási tájékoztatóban és az e-mailekben; a pénztár, az ÁSZF-helyőrzők és az e-mailek tartalmazzák az elállási jogot, a 14 napos határidőt és a visszaküldési költség viselőjét | E2E: vendég elállása végigfut; a láblécben megjelenik a SAL-piktogram; a tájékoztatók tartalmazzák a kötelező elemeket (teszt) |
| S4.4 | Szállítás a valós folyamathoz: GLS-követési link a követőszámból (e-mailben és a fiókban); „Utánvét-egyeztetés” riport a kézbesített utánvétes rendelésekről, kézzel jelölhető „beérkezett / beszállítónál” állapottal és összesítővel | A követési link helyes; az egyeztető riport összege egy ismert tesztadathalmazon helyes |
| S4.5 | Teljesítmény: mobil Lighthouse ≥ 90 a főoldalon, a kategória-, a termék- és a kosároldalon (3 futás mediánja): kevesebb kliensoldali komponens, dinamikus import, lusta betöltés, statikus vagy ISR főoldal és kategóriaoldal, képoptimalizálás | Az eredmény a `PROGRESS.md`-ben; a medián mind a négy oldalon ≥ 90 |
| S4.6 | Script-CSP nonce-okkal: a Stripe és a csak hozzájárulás után betöltődő követőkódok is működnek | A fő oldalakon nincs CSP-sértés a konzolban (e2e) |
| S4.7 | Élesítési útmutató: `docs/go-live.md` magyarul, nem fejlesztőknek (VPS, `deploy.sh`, domain, HTTPS, Stripe, SMTP, eladói/GPSR/EPR adatok, számlázó, jogi szövegek, mentés és visszaállítás, indulás előtti ellenőrzőlista); a `README` és a `deploy.sh` összhangban van vele | A lista lépésről lépésre követhető; a README és a deploy.sh ellentmondásmentes vele |

**Az R4 végén:** összefoglaló a chatben: mi készült el, mi maradt a „Döntésre vár” listán, és mi az a 3–5 dolog, amit a tulajdonosnak kell elintéznie az élesítéshez.

**A teljes munka végén:** záró összefoglaló: az elkészült funkciók, az indítás és telepítés lépései, a teljes „Döntésre vár” lista.

## 12. Környezeti változók (`.env.example`)
```
DATABASE_URL=
APP_URL=
APP_ENCRYPTION_KEY=            # 32 bájt base64
AUTH_SECRET=
STRIPE_SECRET_KEY= STRIPE_WEBHOOK_SECRET= NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=
SMTP_HOST= SMTP_PORT= SMTP_USER= SMTP_PASS= MAIL_FROM=
S3_ENDPOINT= S3_BUCKET= S3_ACCESS_KEY= S3_SECRET_KEY= S3_PUBLIC_URL=
BRAND_NAME={{BRAND}}
DEFAULT_LOCALE=ro
SUPPORTED_LOCALES=ro,hu,en
ADMIN_DEFAULT_LOCALE=hu
```
A staging telepítéshez a GitHub titkos változói: `STAGING_HOST`, `STAGING_USER`, `STAGING_SSH_KEY`, `STAGING_ENV_FILE` (a teljes `.env` tartalma). Ha nincsenek megadva, a telepítő job kihagyódik.

A beszállítói és számlázói hitelesítő adatok **nem** env-ben, hanem az adminban, titkosítva tárolódnak.

## 13. Nyitott kérdések (ne találd ki, hagyd konfigurálhatónak)
1. Bolt neve, logója, domainje (`{{BRAND}}`, `{{DOMAIN}}`).
2. A beszállítói összekötés végleges módja (API-hozzáférés, feed vagy e-mail), és ha van, a viszonteladói árak.
3. Számlázó szolgáltató (Számlázz.hu vagy Billingo).
4. Futárszolgálat, utánvét elérhetősége és díja Romániában (a beszállító futárától függ).
5. Termékfotók és leírások felhasználási engedélye a beszállítótól; ki készíti a román és angol fordítást (a magyar leírás a beszállítótól átvehető, ha engedélyezi).
6. Jogi szövegek (ÁSZF, adatkezelés, cookie, elállás) – jogász készíti.
7. Hűségprogram pontos értékei (gyűjtési arány, pontérték, lejárat).
