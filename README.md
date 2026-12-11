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

A telepítés és a mentés részletes leírása az S1.18 szeletben kerül ide.
