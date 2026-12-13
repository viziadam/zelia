# Táska- és utazási webshop (RO / HU / EN)

Romániai, háromnyelvű webáruház UNAS-szerű adminnal és cserélhető beszállítói integrációval.
Követelmények: `SPEC.md` · munkamódszer: `AGENTS.md` · állapot: `PLAN.md`, `PROGRESS.md` · design: `design-terv.pdf`, `design-tokens.json`.

## Gyors indítás (fejlesztés)

Szükséges: Node 22.12+, pnpm 10 (`corepack enable`), PostgreSQL 16 (vagy Docker).

```bash
cp .env.example .env          # töltsd ki az APP_ENCRYPTION_KEY és AUTH_SECRET értékeket
pnpm install
pnpm dev                      # http://localhost:3000
pnpm worker                   # háttérfeladatok (másik terminálban)
```

Ellenőrzés: `curl http://localhost:3000/api/health` → `{"status":"ok",...}`

## Parancsok

| Parancs                                                         | Mire jó                                |
| --------------------------------------------------------------- | -------------------------------------- |
| `pnpm dev`                                                      | fejlesztői szerver                     |
| `pnpm worker`                                                   | háttérfeladatok (pg-boss)              |
| `pnpm db:migrate` / `pnpm db:seed`                              | migráció / bemutató adatok (S0.5-től)  |
| `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`     | minőségkapu                            |
| `pnpm screenshots`                                              | képernyőképek a `docs/progress` mappába |
| `docker compose up`                                             | teljes stack (postgres, app, worker)   |
| `docker compose --profile proxy up`                             | + Caddy HTTPS reverse proxy            |

## Docker

```bash
cp .env.example .env
docker compose up --build
curl http://localhost:3000/api/health
```

## Éles telepítés új VPS-re

> **Nem fejlesztőknek:** a teljes, lépésről lépésre követhető útmutató (VPS, domain, Stripe, e-mail, eladói/GPSR/EPR adatok, jogi szövegek, mentés, indulás előtti ellenőrzőlista) a **[docs/go-live.md](docs/go-live.md)** fájlban van. Az alábbi lista a rövid, technikai összefoglaló.

Egy olcsó Linux VPS (2 GB RAM elég), nyilvános IP-vel és egy domainnel, amelynek az `A` rekordja a VPS-re mutat. A 80-as és 443-as portnak nyitva kell lennie (Caddy ezen kéri a HTTPS-tanúsítványt).

1. **Docker telepítése** (Docker Engine + Compose plugin): <https://docs.docker.com/engine/install/>.
2. **A kód a szerverre:** `git clone <a repó címe> shop && cd shop`.
3. **Beállítások:** `cp .env.example .env`, majd töltsd ki:
   - `DOMAIN=shop.pelda.ro` és `APP_URL=https://shop.pelda.ro`
   - `AUTH_SECRET` és `APP_ENCRYPTION_KEY`: mindkettő `openssl rand -base64 32` kimenete (az `APP_ENCRYPTION_KEY` titkosítja az adminban tárolt kulcsokat – **ne veszítsd el**, mentsd el jelszókezelőbe)
   - `POSTGRES_PASSWORD`: legalább 12 véletlen karakter
   - `BRAND_NAME`; a Stripe- és SMTP-adatok megadhatók itt vagy az adminban (Beállítások)
4. **Ellenőrzés:** `docker compose --profile proxy run --rm --no-deps migrate pnpm check:env` – hibával leáll, ha valami kötelező hiányzik vagy fejlesztői alapérték maradt (a `scripts/deploy.sh` ezt magától is lefuttatja).
5. **Indítás:** `./scripts/deploy.sh` (ellenőrzés, build, migráció, `app` + `worker` + `postgres` + `caddy`). Az első indítás néhány percig tart.
6. **Első adatok és belépés (csak üres adatbázison, egyszer!):** a seed betölti az alapbeállításokat, a kategóriákat, a statikus oldalak helyőrzőit és a **bemutató termékeket/rendeléseket**, és **az adatbázis teljes tartalmát törli** – ezért élesben csak `SEED_FORCE=1`-gyel indul, és a későbbi frissítéseknél soha nem szabad futtatni. Állítsd be előbb a `.env`-ben a `SEED_ADMIN_EMAIL`-t és a `SEED_ADMIN_PASSWORD`-öt (erős jelszó), majd: `docker compose run --rm --no-deps -e SEED_FORCE=1 migrate pnpm db:seed`. Lépj be az `https://<domain>/admin` címen, **azonnal állítsd be a 2FA-t**, töltsd ki az Eladó adatait (Beállítások → Bolt), és cseréld a bemutató termékeket a saját katalógusodra (Termékek → CSV-import). *(A bemutató adatok nélküli éles indítás nyitott kérdés: PROGRESS „Döntésre vár”.)*
7. **Ellenőrzés:** `curl https://<domain>/api/health` → `{"status":"ok",...}`; nyisd meg a főoldalt és a `/sitemap.xml`-t.

Az app portja (`3000`) csak a szerver saját `127.0.0.1` címén érhető el: a nyilvános belépés a Caddy, amely a valódi kliens-IP-t állítja be (`X-Forwarded-For`), erre épül a korlátozás és az audit-napló. Ezt ne nyisd ki a tűzfalon.

### Frissítés

```bash
git pull && ./scripts/deploy.sh
```

A `migrate` szolgáltatás az adatbázis-migrációkat az app indulása előtt lefuttatja. Frissítés előtt érdemes kézi mentést kérni (Admin → Beállítások → Mentés).

## Mentés és visszaállítás

- **Napi mentés:** a `worker` naponta egyszer (ha az utolsó mentés legalább 24 órás) `pg_dump`-pal menti az adatbázist a `backups` Docker-kötetbe (`/backups`, fájlnév: `shop-ÉÉÉÉHHNN-ÓÓPPMM.dump`, UTC). **30 napnál régebbi mentések törlődnek**, a legfrissebb mindig megmarad. A mentés előbb `.partial` néven készül és kész állapotban kap végleges nevet.
- **Állapot és kézi mentés:** Admin → Beállítások → Mentés (utolsó mentés ideje, fájlok, „Mentés most” gomb – csak Tulajdonos).
- **Mentések a szerveren kívülre:** a mentések ugyanazon a gépen vannak, mint az adatbázis. Havonta legalább egyszer másold le egy másik helyre: `docker compose run --rm --no-deps -T app cat /backups/<fájl> > <fájl>` (vagy használd a VPS-szolgáltató pillanatkép-szolgáltatását). A feltöltött képek a `uploads` kötetben vannak, azokat is érdemes menteni.
- **Visszaállítás** (az adatbázis teljes tartalma **lecserélődik**):

  ```bash
  ./scripts/restore.sh shop-20261211-030405.dump
  ```

  A szkript megállítja az `app`-ot és a `worker`-t, törli a `public` sémát, `pg_restore`-ral betölti a mentést, majd újraindítja a stacket. Ha új szerverre állítasz vissza: előbb telepítsd a stacket (lásd fent, ugyanazzal az `APP_ENCRYPTION_KEY`-jel, különben az adminban tárolt kulcsok nem fejthetők vissza), másold a mentést a `backups` kötetbe, és futtasd a szkriptet.
- **Kipróbálás:** a DB-tesztek (`tests/db/seed.test.ts`, „backup”) minden futáskor végigviszik a mentés → üres adatbázisba való visszaállítás → adategyezés utat.

## Minőségellenőrzés (Lighthouse és axe)

- **Éles build füstpróba:** `pnpm build && pnpm start`, majd `SMOKE_BASE_URL=http://localhost:3000 pnpm test:smoke` (CSP-fejléc és -sértések, `networkidle`, fő oldalak). A script-CSP kérésenként új nonce-t használ (`proxy.ts`, `src/domain/csp.ts`); új külső scripthost a `csp.ts`-ben engedélyezendő.
- **axe (akadálymentesség):** `pnpm exec playwright test e2e/a11y.spec.ts` – a fő oldalakon (főoldal, kategória, termék, kosár, pénztár, belépés) nem lehet kritikus vagy súlyos hiba.
- **Lighthouse (mobil):** éles buildre futtatva: `pnpm build && pnpm start`, majd `pnpm exec lighthouse http://localhost:3000 --preset=perf --form-factor=mobile --only-categories=performance,seo,best-practices,accessibility`. Cél: mobil ≥ 90 a főoldalon, kategórián, terméklapon és kosáron (R4/S4.5: 96/92/94/96); a betűk kicsi alcsomagjai a `scripts/subset-fonts.sh`-val készülnek, új betűt csak azon keresztül vegyél fel.
