# Élesítési útmutató

Ez az útmutató nem fejlesztőknek szól. Végigvezet azon, hogyan lesz a kész webáruházból éles bolt: szerver vásárlása, domain, HTTPS, fizetés, e-mail, eladói és jogi adatok, mentés. A parancsokat bemásolhatod a szerver terminálján; az admin beállításai a böngészőben, magyarul érhetők el.

> **Fontos:** a jogi szövegeket (ÁSZF, adatkezelés, süti, elállás stb.) **jogásznak kell megírnia**. A program csak helyőrzőket tartalmaz („[JOGÁSZ TÖLTI KI]”), jogi szöveget nem ír.

**Mennyi idő?** Egy jó délután a technikai rész (szerver, domain, HTTPS); az adatok kitöltése és a tesztrendelések további 1–2 nap, a jogi szövegek a jogász ütemétől függnek.

## 0. Mit kell előre megszerezned?

| Mire kell | Mit kell megszerezni |
| --- | --- |
| A bolt címe | egy **.ro domain** (pl. `bolt.ro`) |
| A bolt futtatása | egy **VPS** (bérelt Linux szerver) |
| Kártyás fizetés | **Stripe-fiók** (a céged adataival hitelesítve) |
| Rendelés-visszaigazoló e-mailek | egy **SMTP e-mail szolgáltatás** (a domainedről küldhető levelekhez) |
| A számla | egy számlázó szolgáltató fiókja (**Billingo** vagy **Számlázz.hu**) vagy kézi számlázás |
| A beszállító | a Zellia (vagy más beszállító) hozzáférése, ha automatikus rendelésátadást kérsz |
| Eladói adatok | cégnév, cím, adószám (CUI), EU-s adószám vagy EX azonosító, **EPR-regisztrációs szám** |
| Termékbiztonság | **GPSR**: minden termékhez a gyártó neve, címe, e-mail-címe és a figyelmeztetések |
| Csomagolási díj | a **román EPR-képviselőd** adatai és a termékek csomagolási anyaga és súlya |
| Jogi szövegek | a jogászod által megírt szövegek |

## 1. VPS (szerver) vásárlása

1. Válassz egy megbízható VPS-szolgáltatót (bármelyik európai vagy hazai jó). Elég: **2 GB RAM, 2 vCPU, 40 GB tárhely**, **Ubuntu 24.04** (vagy új Debian) operációs rendszer, egy **nyilvános IPv4-cím**.
2. A vásárlás után kapsz egy IP-címet és egy belépési módot (jelszó vagy SSH-kulcs). Lépj be: `ssh root@A.SZERVER.IP.CIME`.
3. Frissítsd a rendszert:

   ```bash
   apt update && apt upgrade -y
   ```

4. **Tűzfal:** csak ezeket a portokat nyisd ki kívülről: `22` (belépés), `80` és `443` (weboldal). A szolgáltató tűzfal-felületén vagy így:

   ```bash
   ufw allow 22 && ufw allow 80 && ufw allow 443 && ufw --force enable
   ```

   Az app saját portját (`3000`) soha ne nyisd ki: a bolt elé a Caddy nevű program áll, ő kezeli a HTTPS-t.
5. **Docker telepítése** (Docker Engine + Compose plugin) a hivatalos leírás szerint: <https://docs.docker.com/engine/install/ubuntu/>. Utána ellenőrzés: `docker compose version`.

## 2. A .ro domain és a HTTPS

1. Regisztráld a `.ro` domaint egy ROTLD-akkreditált regisztrátornál (a .ro domainhez cégadat vagy személyes adat kell).
2. A regisztrátor DNS-beállításában vegyél fel egy **A rekordot**: a bolt neve (pl. `bolt.ro`, vagy `shop.bolt.ro`) → a VPS IP-címe.
3. Várj, amíg a rekord terjed (percek, néha órák). Ellenőrzés: `ping bolt.ro` a VPS IP-jét mutassa.
4. A **HTTPS-tanúsítványt nem neked kell intézned**: a Caddy az első indításkor magától kéri és évente megújítja. Ehhez a 80-as és a 443-as portnak nyitva kell lennie, és a DNS-nek már a szerverre kell mutatnia.
5. **Egy nevet használj** (pl. csak `bolt.ro`). Ha a `www.bolt.ro` címet is használni akarod, külön kell beállítani; kérj segítséget a fejlesztőtől.

## 3. A bolt feltelepítése

1. **A kód a szerverre:**

   ```bash
   git clone <a repó címe> shop
   cd shop
   ```

2. **Beállítófájl:**

   ```bash
   cp .env.example .env
   nano .env
   ```

   Ezeket kell kitöltened (a többi alapértelmezett érték jó):

   | Beállítás | Mit írj be |
   | --- | --- |
   | `DOMAIN` | a bolt neve, `https://` nélkül, pl. `bolt.ro` |
   | `APP_URL` | ugyanez `https://`-sel, pl. `https://bolt.ro` |
   | `AUTH_SECRET` | véletlen titok: futtasd `openssl rand -base64 32`, és másold be a kimenetet |
   | `APP_ENCRYPTION_KEY` | másik véletlen titok ugyanígy. **Ez titkosítja az adminban tárolt kulcsokat: mentsd el jelszókezelőbe, és soha ne veszítsd el.** Ha elvész, a mentett Stripe/SMTP/számlázó kulcsokat újra be kell írni. |
   | `POSTGRES_PASSWORD` | legalább 12 véletlen karakter |
   | `BRAND_NAME` | a bolt neve |
   | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | az első admin e-mail-címe és egy **erős jelszó** (a 4. fejezetben használjuk) |

   A Stripe- és SMTP-adatokat itt is, de az adminban is megadhatod (utóbbi könnyebb, lásd 7–8. fejezet).

3. **Ellenőrzés:**

   ```bash
   docker compose --profile proxy run --rm --no-deps migrate pnpm check:env
   ```

   Ha hibát ír (`ERROR`), javítsd a `.env` fájlban, amíg ez nem látszik: „.env looks good for production”. A figyelmeztetések (`warning`) nem akadályozzák az indulást.
4. **Indítás:**

   ```bash
   ./scripts/deploy.sh
   ```

   Ez ellenőriz, felépíti a boltot, lefuttatja az adatbázis-migrációt és elindítja a boltot, a háttérfeladatokat, az adatbázist és a HTTPS-t. Az első indítás pár percig tart.
5. **Működik-e?** Nyisd meg a böngészőben a `https://bolt.ro/api/health` címet: ``"status":"ok"` és `"db":"ok"` szerepel benne` jelenik meg. A főoldal is nyíljon meg.

## 4. Az első adatok és az admin belépés

A bolt üres adatbázisban nem tud indulni: be kell tölteni az alapbeállításokat, a kategóriákat, a statikus oldalak helyőrzőit és az admin felhasználót. Ezt a „seed” végzi.

> **Vigyázat:** a seed **az adatbázis teljes tartalmát törli**, és **bemutató termékeket és rendeléseket** is betölt. Ezért élesben csak szándékosan fut le (`SEED_FORCE=1`), **csak egyszer, üres adatbázison**, és frissítésnél soha többé.

```bash
docker compose run --rm --no-deps -e SEED_FORCE=1 migrate pnpm db:seed
```

Utána:

1. Lépj be a `https://bolt.ro/admin` címen az `SEED_ADMIN_EMAIL` címmel és jelszóval.
2. **Azonnal állítsd be a kétlépcsős azonosítást (2FA)** az admin felszólítására (hitelesítő alkalmazás, pl. Google Authenticator).
3. A bemutató termékeket cseréld a sajátjaidra (Termékek → CSV-import, vagy kézzel), a bemutató rendeléseket a Rendelések listában találod. *(A bemutató adatok nélküli indítás a fejlesztő „Döntésre vár” listáján van; addig ez a menet.)*

## 5. Eladói adatok (Beállítások → „Bolt és eladó”)

Itt töltsd ki **pontosan**, mert a láblécben, a számlán és az e-mailekben is megjelenik:

- bolt neve, domain, kapcsolati e-mail és telefon;
- **eladó adatai:** cégnév, cím, adószám (CUI), EU-s adószám vagy EX azonosító;
- **EPR-regisztrációs szám**.

Az **Áfa** fülön válaszd ki az áfa-módot (pl. áfamentes alanyi, vagy román áfás) és az áfakulcsot. A rendelések ezt a beállítást elmentik; később a módosítás csak az új rendelésekre vonatkozik. Kérd könyvelőd megerősítését!

## 6. Szállítás, fizetés, visszaküldés

- **Szállítás és fizetés fül:** szállítási módok (ár, ingyenes szállítás határa, várható kézbesítési napok), utánvét díja, ünnepnapok. Itt van a **GLS követőlink** beállítása is (alapból jó; ha a GLS megváltoztatja a címét, itt javítható).
- **Utánvét-egyeztetés:** Riportok → „Utánvét-egyeztetés”. A kézbesített utánvétes rendelések itt jelennek meg; amikor a beszállító átutalta a futár által beszedett összeget, jelöld „beérkezett”-nek.
- **Visszaküldés és SAL fül:** a visszaküldési cím, a visszaküldési útmutató (RO/HU/EN), ki viseli a visszaküldés költségét, és az **ANPC SAL** kép (a hivatalos képet az ANPC oldaláról töltsd le és itt töltsd fel).

## 7. Kártyás fizetés (Stripe)

1. Hozz létre Stripe-fiókot, és hitelesítsd (cégadatok, bankszámla). Amíg ez nem kész, használd a **teszt** kulcsokat.
2. A Stripe felületén (Developers → API keys) másold ki a **publikálható kulcsot** (`pk_…`) és a **titkos kulcsot** (`sk_…`).
3. Webhook: Developers → Webhooks → új végpont. Címe: **`https://bolt.ro/api/webhooks/stripe`**, események: `payment_intent.succeeded` és `payment_intent.payment_failed`. A létrehozás után másold ki az **aláírási titkot** (`whsec_…`).
4. Admin → Beállítások → „Szállítás és fizetés” → **Stripe kulcsok**: írd be a **titkos kulcsot** és a **webhook aláírási titkot** (titkosítva tárolódnak, a böngészőbe soha nem jutnak el). A **publikálható kulcsot** (`pk_…`) a szerveren a `.env` fájlba kell írni `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` néven (nano .env), majd futtasd újra a `./scripts/deploy.sh`-t.
5. **Próba:** teszt kulccsal adj le egy kártyás rendelést (a Stripe teszt kártyaszáma: `4242 4242 4242 4242`, bármilyen jövőbeli lejárat és CVC). A rendelés „kifizetve” állapotba kerül. Csak ezután cseréld az éles kulcsokra, és ismételd meg egy valódi, kis összegű vásárlással.

## 8. E-mail küldés (SMTP)

1. Kérj az e-mail szolgáltatótól SMTP-adatokat (kiszolgáló, port, felhasználó, jelszó) a **saját domainedről** küldéshez, és állítsd be a szolgáltató által kért **SPF/DKIM** DNS-rekordokat (különben a levelek a spambe kerülnek).
2. Admin → Beállítások → **E-mail**: írd be a kiszolgálót, portot, felhasználót, jelszót és a feladó címet. A jelszó titkosítva tárolódik.
3. **Próba:** adj le egy rendelést a saját e-mail-címeddel, és ellenőrizd, hogy a visszaigazoló megérkezik, és nem a spamben van. A levelek szövegei a Tartalom → E-mailek alatt szerkeszthetők (RO/HU/EN).

## 9. Számlázás

Admin → **Integrációk** → Számlázás: válassz szolgáltatót (**Billingo**, **Számlázz.hu**) vagy **kézi** számlázást (ilyenkor nincs PDF, és nem megy e-mail). Írd be a szolgáltató kulcsait; a számla csak magánszemélyre készül. A rendelés oldalán a számla kiállítható, sztornózható. Kérd könyvelőd jóváhagyását a számlasablonra és az áfa-megjegyzésekre.

## 10. Beszállító

Admin → **Integrációk** → Beszállító: a fizetett rendelések átadásának módja (kézi rendelőlap, e-mail, feed vagy Shoprenter API). Először használd a **Teszt** gombot, és csak utána kapcsold be az automatikus átadást. A beszállítónak a rendelés követőszámát (GLS) a bolt automatikusan továbbítja a vásárlónak.

## 11. Termékbiztonság (GPSR) és csomagolás (EPR)

- **GPSR:** minden termék szerkesztőjében töltsd ki a gyártó **nevét, címét, e-mail-címét** és a biztonsági figyelmeztetéseket (román nyelven). Ezek a termékoldalon, a „Siguranța produsului” lenyílóban jelennek meg. Kérd el a beszállítótól!
- **EPR:** minden termékhez add meg a csomagolás **anyagát és súlyát** (gramm, pl. karton 300 g, műanyag 20 g). A **Riportok → EPR csomagolás** havonta kigyűjti az anyagonkénti kg-okat, CSV-ben letölthető: ezt küldd a román EPR-képviselődnek. Az EPR-regisztrációs szám az eladói adatoknál van (5. fejezet).

## 12. Jogi szövegek (a jogász dolga)

A következő oldalakat az **Admin → Tartalom → Oldalak** alatt szerkesztheted (RO/HU/EN fülek). Alapból „[JOGÁSZ TÖLTI KI]” helyőrző van bennük, ami felsorolja, mit kell tartalmaznia:

- Általános szerződési feltételek (ÁSZF / Termeni și condiții)
- Adatkezelési tájékoztató (Politica de confidențialitate)
- Süti-tájékoztató (Politica cookies)
- Szállítás és fizetés (Livrare și plată)
- Visszaküldés és visszatérítés (Retur și rambursare)
- Elállási nyilatkozat / formanyomtatvány (Formular de retragere)
- „Rólunk” oldal

**Add át a jogásznak** a helyőrzők szövegét és az oldalak címét. **Élesítés előtt egyetlen helyőrző sem maradhat** (keresd meg: `[JOGÁSZ TÖLTI KI]`). A bolt automatikusan kiírja a pénztárban a 14 napos elállási jogot és az online elállási lehetőséget; a rövid tájékoztató mondatokat is nézesd át a jogásszal.

## 13. Követőkódok (nem kötelező)

Admin → Beállítások → „Bolt és eladó” → **Követőkódok**: Google Analytics 4 azonosító (`G-…`) és Meta Pixel azonosító. A kódok **csak akkor töltődnek be, ha a látogató a süti-sávban hozzájárult**. Ha nem használsz ilyet, hagyd üresen.

## 14. Mentés és visszaállítás

- A bolt **naponta automatikusan menti** az adatbázist a szerveren (30 napig őrzi). Állapota: Admin → Beállítások → **Mentés** (ott kérhetsz azonnali mentést is).
- **A mentés ugyanazon a szerveren van, mint az adat.** Havonta legalább egyszer másold le máshová (vagy kérj a VPS-szolgáltatótól automatikus pillanatképet). A feltöltött képek külön helyen vannak, azokat is érdemes menteni. Részletek: `README.md`, „Mentés és visszaállítás”.
- **Visszaállítás** (az adatbázis teljes tartalma lecserélődik!): `./scripts/restore.sh shop-ÉÉÉÉHHNN-ÓÓPPMM.dump`. Új szerverre ugyanazzal az `APP_ENCRYPTION_KEY`-jel telepíts.
- **Próbáld ki élesítés előtt egyszer** a visszaállítást egy másik (teszt) szerveren: a mentés csak akkor ér valamit, ha visszaállítható.

## 15. Frissítés később

```bash
cd shop
git pull && ./scripts/deploy.sh
```

Frissítés előtt kérj kézi mentést (Admin → Beállítások → Mentés). **A seedet frissítésnél soha ne futtasd.**

## 16. Indulás előtti ellenőrzőlista

Pipáld ki, mielőtt meghirdeted a boltot:

- [ ] `https://bolt.ro` HTTPS-en nyílik, a lakat zöld; `/api/health` → `ok`
- [ ] Admin belépés működik, a **2FA be van állítva**, a seed alapjelszó nincs használatban
- [ ] Eladói adatok, áfa-mód, kapcsolati adatok kitöltve; a lábléc és a számla helyes
- [ ] A bemutató termékek, rendelések és vásárlók **törölve**, a saját termékek feltöltve (képek, árak, készlet, szállítási idő)
- [ ] Minden terméken **GPSR** és **csomagolási (EPR)** adat
- [ ] Jogi oldalak (ÁSZF, adatkezelés, süti, szállítás, visszaküldés, elállás) a jogász szövegével, **nincs „[JOGÁSZ TÖLTI KI]” sehol**; a HU és EN változatok is kész
- [ ] ANPC SAL kép feltöltve, visszaküldési cím és útmutató kitöltve
- [ ] Stripe **éles** kulcsokkal; egy valódi kis összegű kártyás vásárlás sikerült, és a webhook jelezte a fizetést
- [ ] Egy **utánvétes** teszt rendelés végigment (rendelés → átadás a beszállítónak → szállítva → kézbesítve), a követőlink a GLS oldalára visz
- [ ] A rendelés-visszaigazoló, a „feladtuk” és az elállási e-mail megérkezik (nem a spamben), a három nyelven
- [ ] Számlázás: a teszt rendeléshez helyes számla készült (vagy a kézi folyamat tisztázott)
- [ ] A mentés lefutott, a mentést letöltöttem másik helyre, a visszaállítást kipróbáltam
- [ ] A teszt rendeléseket töröltem / lemondtam
- [ ] A böngészőkonzolban a főoldalon és a pénztárban nincs piros hiba (különösen a kártyás fizetési oldalon)
- [ ] A süti-sáv megjelenik, és hozzájárulás nélkül nem töltődik be követőkód
- [ ] `https://bolt.ro/sitemap.xml` és `/robots.txt` nyílik; a sitemapet beküldtem a Google Search Console-ba

## 17. Ha valami nem működik

| Tünet | Mit nézz meg |
| --- | --- |
| Az oldal nem nyílik | `docker compose --profile proxy ps`: minden szolgáltatás „running” legyen; DNS: a domain a szerver IP-jére mutat-e? |
| Nincs HTTPS | a 80/443 port nyitva van-e; `docker compose --profile proxy logs caddy` |
| Hibaüzenet az admin vagy a bolt oldalán | `docker compose --profile proxy logs --tail=100 app` |
| Nem mennek az e-mailek / háttérfeladatok | `docker compose --profile proxy logs --tail=100 worker`; SMTP-adatok az adminban |
| A deploy leáll | olvasd el a `ERROR` sorokat a `check:env` kimenetében |

Mindig az `--profile proxy` kapcsolóval dolgozz az éles szerveren (a `scripts/deploy.sh` is ezt használja).

## Nyitott kérdések, amiket a fejlesztő jegyzett fel

A teljes lista a `PROGRESS.md` „Döntésre vár” részében van. Ami élesítés előtt a legfontosabb: a GLS követőlink pontos címe, a visszaküldés költségviselője és címe, az ANPC SAL kép, a bemutató adatok nélküli indítás, a számlázó szolgáltató kiválasztása, valamint hogy a GitHub-fiók számlázási zárolása (ami a CI-t blokkolja) feloldódjon.
