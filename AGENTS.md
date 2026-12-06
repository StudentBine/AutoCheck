# AGENTS.md – AutoCheck

Navodila za kodirne agente (Claude Code ipd.). Preberi jih pred vsakim delom v repozitoriju.

## O projektu

AutoCheck je aplikacija za naročanje in evidentiranje tehničnih pregledov vozil na manjši postaji.
Vloge: `CUSTOMER` (stranka), `INSPECTOR` (preglednik), `ADMIN` (administrator).
Potek: stranka vnese vozilo → rezervira prost termin → preglednik prevzame pregled →
oceni kontrolni seznam in zapiše napake (`Minor`/`Major`) → zaključi pregled z izidom.

- Frontend: React 19 + TypeScript + Vite (navaden CSS). Backend: Node.js 24 + Express 5 + TypeScript.
- Baza in prijava: Supabase (PostgreSQL + Auth). Backend do baze dostopa z `pg` in neposrednim SQL (brez ORM).
- Produkcija: frontend na Netlify, backend na Fly.io (samodejni deploy iz `main`).

## Struktura

```
backend/src/app.ts        createApp(): middleware, poti, obravnava napak
backend/src/auth.ts       authenticate, requireProfile, requireRole('ADMIN', ...)
backend/src/errors.ts     HttpError(status, sporočilo, polje) in uuid() za preverjanje id-jev
backend/src/db.ts         Pool in transaction()
backend/src/<področje>.ts poti in validacija po področjih (vehicles, bookings, inspections ...)
backend/test/             testi (node:test + supertest + PGlite, brez prave baze)
frontend/src/             komponente (*.tsx), testi zraven (*.test.tsx), api.ts, domain.ts
database/schema.sql       začetna shema; database/changes/NN-*.sql so nadgradnje po vrsti
docs/                     zasnova, uporabniške zgodbe, podatkovni model, wireframes, ADR
.github/workflows/ci-cd.yml  CI/CD: lint → build → test → deploy
mcp-server/               lasten MCP strežnik za uporabo aplikacije (glej mcp-server/README.md)
```

## Ukazi (iz korena repozitorija)

Predpogoj: Node.js 24. V PowerShellu namesto `npm` uporabi `npm.cmd`, če je `npm.ps1` blokiran.

| Kaj | Backend | Frontend |
| --- | --- | --- |
| Namestitev | `npm --prefix backend ci` | `npm --prefix frontend ci` |
| Zagon (razvoj) | `npm --prefix backend run dev` (:3000) | `npm --prefix frontend run dev` (:5173) |
| Lint (Biome) | `npm --prefix backend run lint` | `npm --prefix frontend run lint` |
| Testi | `npm --prefix backend test` | `npm --prefix frontend test` |
| Gradnja (tsc) | `npm --prefix backend run build` | `npm --prefix frontend run build` |

- Testi ne potrebujejo `.env` ne prave baze: Auth je nadomeščen, SQL teče v PGlite.
- Zagon aplikacije potrebuje `backend/.env` in `frontend/.env` (vzorca `.env.example`).
- `test:live` in `test:live:inspections` delata na pravi Supabase bazi. Zaženi ju samo, če uporabnik to izrecno zahteva.

## Dokumentacija – kdaj jo prebrati

| Datoteka | Preberi, ko ... |
| --- | --- |
| `docs/05-uporabniske-zgodbe.md` | delaš na funkcionalnosti (US-xx in kriteriji sprejema) |
| `docs/03-podatkovni-model.md` | pišeš SQL ali spreminjaš tabele |
| `docs/02-funkcionalnosti-in-obseg.md` | presojaš, ali je nekaj v obsegu |
| `docs/04-arhitektura-in-tehnoloski-sklad.md`, `docs/adr/` | dodajaš knjižnico ali sprejemaš tehnično odločitev |
| `docs/06-wireframes.md`, `docs/wireframes/` | delaš novo stran ali spreminjaš UI |
| `docs/specs/NNN-ime/` | implementiraš funkcionalnost po specifikaciji (spec → plan → tasks) |

Ključne odločitve: en Express API za vsa poslovna pravila (ADR 0002), neposreden SQL s transakcijami (ADR 0004),
baza se pripravlja z ročnimi SQL datotekami (ADR 0005), zaključeni pregledi so nespremenljivi (ADR 0006).

## Konvencije

**Splošno**
- Koda (spremenljivke, funkcije, datoteke, imena testov) je v **angleščini**, camelCase; komponente v PascalCase (`MyAppointments.tsx`).
- Vsa besedila za uporabnika (sporočila napak, UI) in dokumentacija so v **slovenščini**, v vikanju.
- Enojni narekovaji, podpičja, 2 presledka. Koda naj bo preprosta in berljiva, brez novih abstrakcij brez potrebe.

**Backend**
- Vsako področje ima svojo datoteko z `xxxRoutes(pool)`, ki vrne `Router`; poveži ga v `createApp` v `app.ts`.
- Pravice: `requireRole('CUSTOMER')`, `requireRole('ADMIN')` ...; lastništvo preveri v SQL (`owner_id = $1`).
- Vhod validiraj ročno v funkciji `xxxInput(body)`; ob napaki `throw new HttpError(400, 'Sporočilo.', 'polje')`.
- Odgovor napake je vedno `{ "error": "Sporočilo.", "field": "polje" }` (polje neobvezno).
- SQL vedno s parametri (`$1`, `$2`); več povezanih zapisov spreminjaj v `transaction(pool, ...)`.
- Stolpci v bazi so `snake_case`, v JSON odgovorih camelCase (`AS "ownerId"`).

**Frontend**
- Klici API samo prek `api<T>(path, token, { method, body })` iz `src/api.ts`; napaka je `ApiError` s `field`.
- Napake prikaži z `role="alert"`; gumbi in polja morajo imeti dostopna imena (testi jih iščejo po vlogi).

**Testi**
- Backend: `backend/test/<področje>.test.ts`, `node:test` + `supertest` na `createApp` s PGlite. Nov test dodaj tudi v skripti `test` in `test:coverage` v `backend/package.json`.
- Frontend: `src/<Komponenta>.test.tsx` z Vitest + Testing Library, `fetch` nadomesti z `vi.stubGlobal`.
- Za vsak kriterij sprejema vsaj en test. Testa ne briši ali oslabi, da bi prešel.

**Git**
- Veje iz `main`: `feat/...`, `fix/...`, `docs/...`, `test/...`, `ci/...`.
- Commiti: `feat: opis (#12)`, `fix: ...`, `docs: ...`, `test: ...`, `ci: ...` (opis v slovenščini).
- `main` je zaščiten: spremembe samo prek PR, ko je CI zelen. Nikoli ne pushaj neposredno v `main`.
- Ne commitaj in ne pushaj brez izrecne zahteve uporabnika. Ko končaš, povzemi spremembe in predlagaj sporočilo commita; commit naredi uporabnik. V commite ne dodajaj `Co-Authored-By`.

## Skills

V `.claude/skills/` so postopki, ki jih uporabi za ponavljajoče se naloge:

- `nova-api-tocka`: nova ali spremenjena REST končna točka v backendu (s predlogo testa).
- `nova-komponenta`: nova React komponenta ali stran v frontendu s testom.

## MCP

V `.mcp.json` je GitHub MCP strežnik (`github`) za repozitorij `StudentBine/AutoCheck`.
Žeton prebere iz okoljske spremenljivke `GITHUB_PAT` (nikoli ga ne zapisuj v datoteke).

- Uporabi ga za branje issue in PR-jev, ustvarjanje issue za novo zgodbo ter preverjanje stanja CI.
- Prepovedano: združevanje PR-jev in pisanje datotek prek MCP. Kodo spreminjaj lokalno, oddaj jo prek veje in PR.

- `autocheck` (`mcp-server/`): lasten MCP strežnik, ki kliče API AutoCheck kot račun agenta (vloga ADMIN). Orodja: `list_slots`, `create_slot`, `list_appointments`, `list_vehicles`; vir `autocheck://data-model`. Backend mora teči (`npm --prefix backend run dev`). Za podatke aplikacije uporabi ta strežnik, ne SQL ali ročnih klicev API. Pred `create_slot` vedno preveri obstoječe termine z `list_slots`.

## Pred oddajo spremembe (obvezno)

Agent te ukaze požene sam in jih ne preskoči:

1. `npm --prefix backend run lint` in `npm --prefix frontend run lint`
2. `npm --prefix backend test` in `npm --prefix frontend test`
3. `npm --prefix backend run build` in `npm --prefix frontend run build`

Vse mora uspeti brez napak (opozorila Biome so dovoljena, napake ne). Nato na kratko povzemi,
kaj si spremenil in kako si preveril.

## Brez izrecne potrditve uporabnika NE spreminjaj

- `database/schema.sql` in obstoječih `database/changes/*.sql` (nova sprememba = nova datoteka z naslednjo številko, uporabnik jo ročno izvede na Supabase)
- `.github/workflows/` (CI/CD in deploy)
- `.env`, `.env.*`, `backend/certs/`, `backend/fly.toml`, `backend/Dockerfile`, `frontend/public/_redirects`
- `.claude/settings.json`, `.mcp.json`
- odvisnosti v `package.json` (ne dodajaj knjižnic brez vprašanja)
- sprejetih ADR-jev (sprememba odločitve = nov ADR, glej `docs/adr/README.md`)

## Varnostne omejitve in hook

Nastavljeno v `.claude/settings.json`:

- **deny** (vedno prepovedano): branje in urejanje `.env`, `.env.*`, `*.pem`, `*.key`, `backend/certs/`; ukazi `rm -rf`, `git push --force`/`-f`, `git reset --hard`, `git push origin main`.
- **ask** (agent mora vprašati): urejanje `database/`, `.github/workflows/`, `backend/fly.toml`, `backend/Dockerfile`, `package.json`, `.claude/settings.json`, `.mcp.json` ter zagon `test:live`.
- **Hook** `.claude/hooks/lint-changed-file.mjs`: po vsakem `Edit`/`Write` zažene Biome lint za spremenjeno datoteko v `backend/` ali `frontend/`. Napake dobiš nazaj, popravi jih takoj.
- Skrivnosti (Supabase ključi, geslo baze, žetoni) nikoli v kodo, teste ali konfiguracijo; samo okoljske spremenljivke.
- V frontend nikoli ne zapisuj `service_role` ključa.