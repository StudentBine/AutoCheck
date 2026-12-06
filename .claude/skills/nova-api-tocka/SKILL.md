---
name: nova-api-tocka
description: Uporabi, ko dodajaš ali spreminjaš REST končno točko v backendu (nova pot v Express, npr. GET/POST/PATCH /api/...). Vodi skozi validacijo vhoda, preverjanje vlog, SQL, obliko napak in obvezen test.
---

# Nova API končna točka

## Postopek

1. **Preberi kontekst.** Kriterije sprejema najdeš v `docs/05-uporabniske-zgodbe.md` (ali v `docs/specs/NNN-*/spec.md`), tabele pa v `docs/03-podatkovni-model.md` in `database/`.
2. **Izberi datoteko.** Pot dodaj v obstoječo datoteko področja v `backend/src/` (npr. `vehicles.ts`, `bookings.ts`). Novo datoteko ustvari samo za novo področje: izvozi `xxxRoutes(pool: Pool)`, ki vrne `Router`, in jo poveži v `createApp` v `backend/src/app.ts` z `app.use('/api/xxx', xxxRoutes(deps.pool))` znotraj `if (deps.pool)`.
3. **Pravice.** Vsaka pot ima `requireRole(...)` z vlogami, ki jih zgodba dovoli (`'CUSTOMER'`, `'INSPECTOR'`, `'ADMIN'`). Lastništvo preveri v SQL (`owner_id = $1` z `res.locals.profile.id`). Tuj zapis vrne 404, ne 403, da ne razkrije obstoja.
4. **Validacija.** Vhod preveri ročno v funkciji `xxxInput(body: unknown)` po vzoru `vehicleInput` v `vehicles.ts`. Id-je preveri z `uuid(value, 'polje')` iz `errors.ts`. Ob napaki `throw new HttpError(400, 'Sporočilo v slovenščini.', 'polje')`.
5. **SQL.** Uporabljaj samo parametre (`$1`, `$2`). Stolpce vrni v camelCase (`registration_number AS "registrationNumber"`). Kadar spreminjaš več zapisov ali najprej preverjaš in nato pišeš, uporabi `transaction(pool, async db => { ... })` in `FOR UPDATE`.
6. **Odgovori.** Uspeh: `res.json(...)` ali `res.status(201).json(...)` pri ustvarjanju. Napaka: samo prek `HttpError`, da `errorHandler` vrne `{ error, field }`. Konflikt (npr. zaseden termin) je 409.
7. **Baza.** Če potrebuješ novo tabelo ali stolpec, **ne spreminjaj** `schema.sql` ali obstoječih sprememb. Predlagaj novo datoteko `database/changes/NN-opis.sql` in vprašaj uporabnika za potrditev.
8. **Test.** Kopiraj [predloga.test.ts](predloga.test.ts) v `backend/test/<podrocje>.test.ts` (ali dodaj teste v obstoječo datoteko področja). Nova datoteka mora biti dodana v skripti `test` in `test:coverage` v `backend/package.json`. Za vsak kriterij sprejema vsaj en test, poleg tega pa:
   - brez prijave → 401, napačna vloga → 403,
   - tuj zapis → 404,
   - neveljaven vhod → 400 in nič ni shranjeno.
   Ime testa začni z oznako zgodbe, npr. `'US-16: ...'`.
9. **Preveri.** `npm --prefix backend run lint`, `npm --prefix backend test`, `npm --prefix backend run build`.

## Kontrolni seznam

- [ ] `requireRole` na poti
- [ ] validacija z `HttpError` in imenom polja
- [ ] SQL s parametri, camelCase v odgovoru
- [ ] test za uspeh, 400, 401/403, 404
- [ ] lint, testi in build uspejo