# 001 – Odstranitev lastnega vozila (US-16): tehnični načrt

Spec: [spec.md](spec.md) · Issue: #11

Načrt ne spreminja baze, odvisnosti, CI/CD ali ADR-jev. Uporabi obstoječe vzorce iz `vehicles.ts`
(zaklep vrstice vozila in preverjanje rezervacij pri `PATCH`) ter iz `CustomerDashboard.tsx`.

## 1. Datoteke

| Datoteka | Sprememba |
| --- | --- |
| `backend/src/vehicles.ts` | nova pot `DELETE /:id` |
| `backend/test/domain.test.ts` | 4 novi testi `US-16: ...`; popravek obstoječe vrstice 83 (glej spodaj) |
| `frontend/src/CustomerDashboard.tsx` | gumb »Odstrani vozilo«, potrditev, klic API, prikaz napake |
| `frontend/src/Dashboard.test.tsx` | 2 novi testi za kriterija 5 in 6 |

Ni sprememb v: `app.ts` (pot je v obstoječem `vehicleRoutes`, CORS že dovoljuje `DELETE`),
`api.ts` (`api()` ob odgovoru 204 ujame napako `response.json()` in vrne `{}`),
`domain.ts` (tip `Vehicle` že ima `canEdit`), `database/`, `package.json` (testi gredo v obstoječo datoteko, ki je že v skriptah `test` in `test:coverage`).

**Obstoječi test, ki ga je treba popraviti.** `backend/test/domain.test.ts:83` v testu
`US-04/F02` preverja `delete(...).set(as('customer')).expect(404)` na lastnem vozilu, torej da pot ne obstaja.
Po spremembi bi vrnil 204. To ni oslabitev testa, ampak odraz nove zahteve: vrstico odstranim in to vedenje
pokrijejo novi testi US-16. Prosim za potrditev (glej »Odprta vprašanja«).

## 2. Backend: `DELETE /api/vehicles/:id`

Pravice: `requireRole('CUSTOMER')`. Neprijavljen uporabnik dobi 401 že v `authenticate`, preglednik in
administrator pa 403 v `requireRole`. Tako sta izpolnjena zahteva 4 in kriterij 4 brez dodatne kode.

Validacija: `uuid(req.params.id)` → 400 »Izberite veljaven zapis.« (kriterij 3).

Vzorec je enak kot pri `PATCH`, ker rezervacija prav tako zaklene isto vrstico vozila, preden ustvari termin:

```ts
router.delete('/:id', requireRole('CUSTOMER'), async (req, res) => {
  const id = uuid(req.params.id);
  await transaction(pool, async db => {
    // Booking locks this same vehicle row, so a reservation cannot slip in between the check and the delete.
    const current = await db.query('SELECT id FROM public.vehicles WHERE id = $1 AND owner_id = $2 FOR UPDATE', [id, res.locals.profile.id]);
    if (!current.rows[0]) throw new HttpError(404, 'Vozilo ni dostopno.');
    const bookings = await db.query('SELECT 1 FROM public.appointments WHERE vehicle_id = $1 LIMIT 1', [id]);
    if (bookings.rows.length) throw new HttpError(409, 'Vozila z rezervacijo ni mogoče odstraniti.');
    await db.query('DELETE FROM public.vehicles WHERE id = $1', [id]);
  });
  res.status(204).end();
});
```

### Lastništvo
Preverja se v SQL (`owner_id = $2` z `res.locals.profile.id`). Tuje in neobstoječe vozilo dajeta
isti rezultat (nobene vrstice) in isto sporočilo, zato odgovora nista razločljiva (kriterij 3).
Lastnik ni nikoli podan v telesu ali URL-ju.

### Rezervacije
- Šteje **katerakoli** vrstica v `appointments` z `vehicle_id` (`BOOKED`, `IN_PROGRESS`, `COMPLETED`), enako kot `canEdit` v `fields` in kot `PATCH`. Zato gumb v UI in strežnik vedno soglašata.
- Zaklep `FOR UPDATE` pred preverjanjem preprečuje tekmo s hkratno rezervacijo.
- Zadnja obramba v bazi: `appointments.vehicle_id` ima `ON DELETE RESTRICT`, torej bi `DELETE` ob rezervaciji vseeno padel. Dodatne obravnave kode `23503` ne dodajam, ker je pot z zaklepom ne more doseči.

### Odgovori

| Primer | Status | Telo |
| --- | --- | --- |
| uspeh | 204 | brez telesa |
| rezervacija obstaja | 409 | `{ "error": "Vozila z rezervacijo ni mogoče odstraniti." }` |
| tuje / neobstoječe | 404 | `{ "error": "Vozilo ni dostopno." }` |
| neveljaven id | 400 | `{ "error": "Izberite veljaven zapis.", "field": "id" }` |
| brez prijave / napačna vloga | 401 / 403 | obstoječi odgovori |

## 3. Frontend: `CustomerDashboard.tsx`

Nove komponente ne dodajam: gumb sodi na obstoječo kartico vozila, `VehicleForm` ni udeležen.

**Videz kartice** (obstoječi razredi, brez novih slogov):

```
┌───────────────────────────┐          ┌───────────────────────────┐
│ MB123                     │          │ MB124                     │
│ Renault Clio              │          │ Dacia Duster              │
│ Letnik 2020 · VIN …       │          │ Letnik 2019 · VIN …       │
│ [Popravi podatke]         │          │ Podatki so zaklenjeni,    │
│ [Odstrani vozilo]         │          │ ker ima vozilo že         │
│        canEdit            │          │ rezervacijo.  (brez gumba)│
└───────────────────────────┘          └───────────────────────────┘
```

- Gumb je v veji `vehicle.canEdit`, poleg »Popravi podatke«: `<button type="button" className="secondary" disabled={busy}>Odstrani vozilo</button>`. Vozilo z rezervacijo gumba ne dobi (kriterij 6).
- **Potrditev:** `window.confirm(\`Ali res želite odstraniti vozilo ${vehicle.registrationNumber}?\`)`. Enak vzorec že uporabljata `InspectionEditor.tsx` in `App.tsx`, testi pa ga posnemajo z `vi.spyOn(window, 'confirm')`. Ob »Prekliči« se ne zgodi nič.
- **Klic:** `api<void>(\`/vehicles/${vehicle.id}\`, token, { method: 'DELETE' })`. Med klicem `busy = true`, kar onemogoči vse gumbe, vključno z rezervacijo.
- **Uspeh:** če je odprt obrazec za to vozilo, ga zaprem (`setEditing(null)`), nato `setRevision(v => v + 1)`, da se seznam osveži.
- **Napaka:** nov state `vehicleError`, prikazan kot `<p role="alert" className="alert error">` nad seznamom. Obstoječega `error` ne uporabim, ker ta skrije celoten seznam (`!error && ...`). Sporočilo je iz `ApiError`, sicer »Vozila ni mogoče odstraniti. Preverite povezavo.«. Ob napaki se seznam vseeno osveži, da stanje ustreza strežniku (npr. po 409 vozilo izgubi gumb). `vehicleError` se počisti ob vsaki novi akciji odstranitve.

## 4. Testi po kriterijih sprejema

Imena testov se začnejo z `US-16:`. Vsi tečejo brez prave baze (PGlite, nadomeščen Auth).

| Kriterij | Test | Kaj preveri |
| --- | --- | --- |
| 1 | `domain.test.ts`: `US-16: owner deletes an unbooked vehicle and it leaves the list` | 204; `GET /api/vehicles` vozila ne vsebuje; vrstica je izbrisana v bazi; drugo vozilo iste stranke ostane |
| 2 | `domain.test.ts`: `US-16: any appointment status blocks deletion with 409` | za `BOOKED`, `IN_PROGRESS`, `COMPLETED`: 409 s točnim sporočilom, vozilo še obstaja |
| 3 | `domain.test.ts`: `US-16: foreign and unknown vehicles are indistinguishable, bad id is 400` | tuje in naključno veljavno uuid: oba 404 z enakim telesom; tuje vozilo ostane; `not-a-uuid` → 400 |
| 4 | `domain.test.ts`: `US-16: requires login and the customer role` | brez žetona 401; `inspector` in `admin` 403; vozilo ostane |
| 5 | `Dashboard.test.tsx`: `removes a vehicle after confirmation and refreshes the list` | gumb obstaja; `confirm` poklican z `Ali res želite odstraniti vozilo MB123?`; ob preklicu ni `DELETE`; po potrditvi `DELETE /api/vehicles/car-1` in ponoven `GET`, seznam prikaže prazno stanje |
| 6 | `Dashboard.test.tsx`: `hides removal for a booked vehicle and shows a server error in an alert` | `canEdit: false` → ni gumba; pri `canEdit: true` in odgovoru 409 se sporočilo prikaže v `role="alert"`, kartica ostane |

Poleg tega popravek vrstice 83 v `US-04/F02`, kot je opisan zgoraj.

## 5. Preverjanje pred oddajo

```
npm --prefix backend run lint   &&  npm --prefix frontend run lint
npm --prefix backend test       &&  npm --prefix frontend test
npm --prefix backend run build  &&  npm --prefix frontend run build
```

Veja `feat/odstranitev-vozila` iz `main`, commit `feat: odstranitev lastnega vozila (#11)`, nato PR. `test:live` se ne zaganja.

## 6. Odprta vprašanja

1. **Potrditev popravka vrstice 83** v `domain.test.ts` (test, ki zdaj trdi, da `DELETE` ne obstaja).
2. **Dokumentacija:** `docs/05-uporabniske-zgodbe.md` navaja samo US-01–US-15 in matriko sledljivosti. Ali naj dodam razdelek US-16 in vrstico v matriko? Brez tega zgodba živi samo v `spec.md`.
3. **Potrditev prek `window.confirm`** (enako kot drugje v aplikaciji) ali želite lasten dialog? Predlagam `confirm`, ker je preprostejši in skladen z obstoječim.
