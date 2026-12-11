# PROGRESS.md – fejlesztési napló

A szeletek bejegyzései időrendben kerülnek ide (formátum: `AGENTS.md`). A kiadások végén részletes összefoglaló jön.

## Döntésre vár
A tulajdonos döntésére váró kérdések. Minden tételnél: mi a kérdés, mit választottál ideiglenesen, hol állítható.

- Bolt neve, logója, domainje – ideiglenesen `{{BRAND}}` / `{{DOMAIN}}` (env)
- Ág-stratégia – az AGENTS.md trunk-based `main`-t ír, de a környezet kijelölt fejlesztői ága `claude/compassionate-meitner-btuyqv`; ide commitolok és pusholok, a `main`-be merge a tulajdonos döntése
- Staging szerver – amíg nincs `STAGING_*` titok, a telepítő job kihagyódik; a haladás a `docs/progress` képernyőképein látható

## Napló

(Még nincs bejegyzés. Az első az S0.1 lesz.)

## S0.1 – Projektváz (2026-12-11)
- Kész: Next.js 16 váz (TS strict, pnpm, ESLint 9 flat, Prettier, Vitest, Playwright), `/api/health`, worker belépési pont (esbuild-csomag), Dockerfile + Compose (postgres, app, worker; caddy a `proxy` profilban), `.env.example`, README
- Tesztek: 1 unit, 2 e2e – zöld; `pnpm build` zöld; `docker compose config` valid (Docker démon nincs a környezetben, az image build nem futtatható itt)
- Megnézhető: `docs/design/` a design-terv oldalai PNG-ben
- Nyitott: a munka a kijelölt `claude/compassionate-meitner-btuyqv` ágon halad (nem közvetlenül `main`-en) → Döntésre vár
