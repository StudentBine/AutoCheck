# AutoCheck

[![CI/CD](https://github.com/StudentBine/AutoCheck/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/StudentBine/AutoCheck/actions/workflows/ci-cd.yml)

**Nameščena aplikacija:** https://autocheck-studentbine.netlify.app  
**API (backend):** https://autocheck-api-studentbine.fly.dev/api/health


Študijska aplikacija za naročanje in evidentiranje tehničnih pregledov na eni manjši postaji. Frontend uporablja **React + TypeScript + Vite**, backend **Node.js + Express + TypeScript**, prijavo in PostgreSQL pa zagotavlja **Supabase**.

## Trenutni obseg

Implementiran je celoten dogovorjeni MVP (US-01–US-15): prijava in vloge, vozila, rezervacije, razpored in prevzem, kontrolni seznam, napake, zaključek z izidom, zgodovina ter administratorski bralni vpogled. Prijava je preverjena tudi na povezanem Supabase projektu s potrditvijo e-pošte.

Razvojne naloge in napredek spremljamo na [GitHub Project Kanban tabli](https://github.com/users/Freak4e/projects/1). Naloge so opisane v [Issues](https://github.com/Freak4e/AutoCheck/issues), spremembe pa v povezanih [Pull Requestih](https://github.com/Freak4e/AutoCheck/pulls).

Celotna shema je sestavljena iz `database/schema.sql` in sprememb `01`, `02`, `03` v `database/changes/`. Izvajaj jih po vrsti in samo enkrat. Navodila za prvo pripravo in nadgradnjo so spodaj.

## Predpogoji

- Node.js **24 LTS** z npm (`node --version`, `npm --version`).
- Git in internetna povezava.
- Lasten projekt Supabase z dostopom do SQL Editorja, nastavitev Auth in povezave PostgreSQL.

Docker in lokalna baza nista potrebna. Podatki in računi ostanejo na Supabase tudi po ustavitvi aplikacije. Ukaze izvajaj iz korena repozitorija. **Če PowerShell blokira `npm.ps1`, namesto `npm` uporabi `npm.cmd`**; spreminjanje execution policy ni potrebno.

## 1. Priprava Supabase

1. Ustvari oziroma odpri projekt Supabase.
2. V **SQL Editorju** novega projekta po vrsti enkrat izvedi [schema.sql](database/schema.sql), [spremembo 01](database/changes/01-vehicles-slots-appointments.sql), [spremembo 02](database/changes/02-inspections-checklist.sql) in [spremembo 03](database/changes/03-defects.sql). Na obstoječem projektu izvedi samo manjkajoče spremembe; nobene datoteke ne izvajaj ponovno čez obstoječe tabele.
3. V nastavitvah **Data API** izključi Data API. Poslovni podatki potujejo prek Express API. Auth ostane omogočen. Profili dodatno uporabljajo RLS brez pravil za neposreden dostop.
4. V **Authentication → Sign In / Providers** omogoči e-pošto in geslo. Nastavitev **Confirm email** določa, ali mora uporabnik pred prijavo potrditi e-pošto. Aplikacija upošteva oba načina.
5. V **Authentication → URL Configuration** nastavi **Site URL** na `http://localhost:5173` in isti naslov dodaj med dovoljene preusmeritve.
6. Poišči URL projekta in **publishable key** (`sb_publishable_...`; ustrezen je tudi starejši javni ključ `anon`). V frontend nikoli ne vpisuj skrivnega ključa oziroma `service_role`.
7. V **Connect → Session pooler** kopiraj povezavo PostgreSQL (vrata 5432). Geslo v URI URL-kodiraj, če vsebuje npr. `@`, `#`, `:` ali `/`. Ne dodajaj parametrov `sslmode`, `sslcert`, `sslkey` ali `sslrootcert`: TLS nastavi backend in preveri certifikat. Če potrebuješ Supabase CA certifikat, ga prenesi iz nastavitev baze in nastavi `DATABASE_CA_CERT_PATH`.

## 2. Lokalne nastavitve

V PowerShellu kopiraj vzorca samo ob prvi pripravi; ne prepisuj že izpolnjenih datotek:

```powershell
Copy-Item frontend/.env.example frontend/.env
Copy-Item backend/.env.example backend/.env
```

V `frontend/.env` izpolni:

```dotenv
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

V `backend/.env` izpolni:

```dotenv
SUPABASE_URL=https://PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
DATABASE_URL=postgresql://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@SESSION_POOLER_HOST:5432/postgres
PORT=3000
# Neobvezno: pot relativno glede na backend/.
# DATABASE_CA_CERT_PATH=./certs/prod-supabase.cer
```

Oba dela morata kazati na isti projekt. `.env` in certifikati ne sodijo v Git. Po spremembi nastavitev ponovno zaženi oba strežnika.

## 3. Namestitev in zagon

Namestitev točnih različic iz lock datotek:

```powershell
npm --prefix frontend ci
npm --prefix backend ci
```

Prvi terminal – backend:

```powershell
npm --prefix backend run dev
```

Drugi terminal – frontend:

```powershell
npm --prefix frontend run dev
```

Odpri **http://localhost:5173**. Backend posluša na **http://localhost:3000**; Vite mu posreduje zahteve `/api`. `GET /api/health` preveri proces, ne povezave z bazo ali Auth. Za preverjanje obeh storitev se prijavi in preveri prikaz imena ter vloge.

Procesa ustaviš s `Ctrl+C`. Port 5173 je fiksen zaradi potrditvene e-pošte. Če spremeniš backend `PORT`, prilagodi tudi cilj proxyja v `frontend/vite.config.ts`.

## 4. Računi in vloge

- Registracija vedno ustvari **stranko (`CUSTOMER`)**. Vloga ni polje obrazca. Profil nastane šele po preverjeni prijavi prek `POST /api/auth/profile`.
- Ob vključeni potrditvi e-pošte odpri prejeto povezavo. Pri ponovni registraciji iste e-pošte sledi navodilu za prijavo; Supabase lahko zaradi varovanja podatkov vrne enak odgovor kot pri novi registraciji.
- Za preglednika in administratorja ustvari računa v **Authentication → Users**, nato v SQL Editorju pripravi profila z dejanskima UUID-jema:

```sql
INSERT INTO public.profiles (id, name, role)
VALUES
  ('UUID_PREGLEDNIKA', 'Preglednik', 'INSPECTOR'),
  ('UUID_ADMINISTRATORJA', 'Administrator', 'ADMIN');
```

Če profila že obstajata, uporabi ciljan `UPDATE public.profiles SET role = 'INSPECTOR' WHERE id = 'DEJANSKI_UUID';` oziroma `ADMIN`. To je ročna priprava osebja. Aplikacija ob ponovni prijavi obstoječega imena ali vloge ne prepiše.

Stranka vnese vozilo, rezervira termin in bere zgodovino ter ugotovitve zaključenih pregledov. Preglednik prevzame rezervacijo in na seznamu za vsako postavko izbere **V redu** ali **Ni v redu**. Pri neustrezni postavki vpiše opis napake ter izbere **Minor** ali **Major**. **Shrani pregled** shrani vse vnesene podatke hkrati; **Shrani in zaključi** jih najprej shrani in nato zaključi pregled. Nad seznamom so navedene še neocenjene postavke in manjkajoči opisi. Na konec 30-minutnega termina ni treba čakati. Strežnik preveri popolnost, izračuna izid in sprosti pregledno mesto. Zaključenih ugotovitev ni mogoče spreminjati. Administrator bere vozila, rezervacije in aktivne ali zaključene preglede vseh strank. Filter vozila poveže pripadajoče zapise.

## Preverjanje in gradnja

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix backend run build
npm --prefix frontend run build
```

Avtomatski testi ne potrebujejo pravih ključev. Auth je v testih nadzorovan, SQL pa preverjamo v začasnem PostgreSQL okolju PGlite. Testi pokrivajo [kriterije sprejema uporabniških zgodb](docs/05-uporabniske-zgodbe.md): prijavo in vloge, lastništvo podatkov, rezervacije, potek pregleda, izračun izida in bralni dostop do evidenc. Rezultati preverjanja sprememb so navedeni v pripadajočih PR-jih.

Dodaten preizkus sočasnosti na bazi iz `backend/.env` zaženeš izrecno:

```powershell
npm --prefix backend run test:live
npm --prefix backend run test:live:inspections
```

Preizkusa ustvarita začasne testne podatke in jih po zaključku odstranita. Ne ustvarjata uporabnih prijavnih računov in ne pošiljata e-pošte. Uporabljata dejanske transakcije in sočasne PostgreSQL povezave. Dejanski prijavni potek preveriš z registracijo, potrditvijo prejete e-pošte, prijavo, osvežitvijo strani in odjavo; za osebje uporabi računa z vlogama `INSPECTOR` in `ADMIN`.

Preveden backend: `npm --prefix backend start`. Predogled prevedenega frontenda: `npm --prefix frontend run preview -- --port 5173`; backend mora teči. To ni navodilo za produkcijsko gostovanje.

### Pogoste težave

- **Manjkajo nastavitve:** izpolni obe `.env`; frontend pokaže navodilo, backend se ustavi z imeni manjkajočih spremenljivk.
- **Prijava ni potrjena:** preveri e-pošto in URL v Supabase. Geslo mora ustrezati pravilom tvojega projekta Supabase.
- **Profil se ne naloži:** preveri backend, izvedbo SQL sheme, geslo baze in povezavo Session pooler.
- **Napaka certifikata:** nastavi pravi CA certifikat; ne izklapljaj preverjanja TLS.
- **Zasedena vrata:** ustavi stari proces; frontend ne preklopi samodejno na drug port.

## CI/CD (GitHub Actions)

Cevovod je v `.github/workflows/ci-cd.yml`. Sproži se ob vsakem pull requestu v `main` in ob vsakem pushu na `main`. Veja `main` je zaščitena: združitev je mogoča samo prek pull requesta, ko so vse preverbe zelene.

| Faza | Kaj naredi |
|---|---|
| **lint** | Biome preveri kakovost kode frontenda in backenda (`npm run lint`). Če najde napako, faza pade. |
| **build** | Zgradi frontend (`tsc` + Vite) in backend (`tsc`). Odvisnosti se predpomnijo (`setup-node` z `cache: npm`). Rezultat (`dist/`) se shrani kot artefakta `frontend-build` in `backend-build`. |
| **test** | Požene teste frontenda (Vitest) in backenda (Node test runner) s poročilom o pokritosti, ki se shrani kot artefakt. Če kateri test pade, pade cevovod. |
| **deploy** | Samo ob pushu na `main` in samo če so `lint`, `build` in `test` uspešni. Prenese artefakte iz faze `build` (ničesar ne gradi znova), namesti frontend na **Netlify** in backend na **Fly.io**. Teče v okolju `production`, žetoni so v GitHub Secrets. |

Frontend je z backendom povezan prek spremenljivke `VITE_API_URL` (GitHub Actions *Variables*), vgrajene v frontend ob gradnji. Baza in prijava ostajata v Supabase.

## Agentno programiranje

Projekt je pripravljen za delo s kodirnim agentom **Claude Code**.

### Zagon

1. Namesti Claude Code (https://code.claude.com/docs) in se prijavi.
2. Namesti odvisnosti: `npm --prefix backend ci` in `npm --prefix frontend ci` (potrebno za lint hook).
3. Za GitHub MCP ustvari fine-grained žeton za ta repozitorij (Issues: read/write; Pull requests, Contents, Actions: read) in ga shrani v okoljsko spremenljivko: `setx GITHUB_PAT "github_pat_..."`. Nato znova odpri terminal oziroma VS Code.
4. V korenu repozitorija zaženi `claude`. Ob prvem zagonu potrdi zaupanje strežniku iz `.mcp.json`. Povezavo preveriš z `/mcp`.

### Datoteke za agenta

| Datoteka | Namen |
| --- | --- |
| `AGENTS.md` | glavna navodila: ukazi, struktura, konvencije, pravila pred oddajo, prepovedane datoteke |
| `CLAUDE.md` | vsebuje `@AGENTS.md`, da Claude Code naloži navodila |
| `.claude/settings.json` | varnostne omejitve (deny/ask), izklop co-author vrstice, PostToolUse hook |
| `.claude/hooks/lint-changed-file.mjs` | po vsakem urejanju zažene Biome lint za spremenjeno datoteko |
| `.claude/skills/nova-api-tocka/` | postopek za novo REST končno točko s predlogo testa |
| `.claude/skills/nova-komponenta/` | postopek za novo React komponento s testom |
| `.mcp.json` | GitHub MCP strežnik, žeton iz `GITHUB_PAT` |
| `docs/specs/NNN-ime/` | specifikacije funkcionalnosti: `spec.md` → `plan.md` → `tasks.md` |

### Potek dela z agentom

1. Issue za novo zgodbo (lahko prek GitHub MCP).
2. `spec.md` napiše razvijalec, agent pripravi `plan.md` (razvijalec ga pregleda) in `tasks.md`.
3. Agent implementira naloge s pomočjo skillov in sam požene lint, teste in build.
4. Razvijalec pregleda spremembe, naredi commit in odpre PR.

Primer: [docs/specs/001-odstranitev-vozila](docs/specs/001-odstranitev-vozila/).

## Struktura repozitorija

```text
frontend/       React vmesnik, seja Supabase, obrazci, testi
backend/        Express API, preverjanje prijave in vlog, SQL profili, testi
database/       začetna SQL shema za trenutno implementirani obseg
docs/           zasnova, uporabniške zgodbe, wireframe-i in arhitekturne odločitve
```

## Dokumentacija

1. [Zasnova rešitve](docs/01-zasnova-resitve.md)
2. [Funkcionalnosti in obseg](docs/02-funkcionalnosti-in-obseg.md)
3. [Podatkovni model](docs/03-podatkovni-model.md)
4. [Arhitektura in tehnološki sklad](docs/04-arhitektura-in-tehnoloski-sklad.md)
5. [Uporabniške zgodbe in kriteriji sprejema](docs/05-uporabniske-zgodbe.md)
6. [Wireframe-i](docs/06-wireframes.md)

[ADR-ji](docs/adr/) pojasnjujejo arhitekturne odločitve. Dokumenti prvih dveh nalog opisujejo celoten načrtovani MVP; zgornji trenutni obseg pove, kaj je že implementirano.
