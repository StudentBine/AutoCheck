# 002 – Preklic lastne rezervacije (US-17): tehnični načrt

Spec: [spec.md](spec.md) · Issue: #14

Načrt ne spreminja baze, odvisnosti, CI/CD ali ADR-jev. Uporabi obstoječe vzorce: zaklep vrstice rezervacije
iz `POST /api/appointments/:id/start` (`inspections.ts`), preverjanje lastništva v SQL iz `bookings.ts` in
`customer-records.ts` ter potrditev prek `window.confirm` iz `CustomerDashboard.tsx` (US-16).

## 1. Datoteke

| Datoteka | Sprememba |
| --- | --- |
| `backend/src/bookings.ts` | nova pot `DELETE /:id` v `bookingRoutes` |
| `backend/test/domain.test.ts` | 4 novi testi `US-17: ...` |
| `backend/test/inspections.test.ts` | 1 nov test `US-17: ...` za zaporedje preklic/prevzem (glej razdelek 2); popravek obstoječega testa `US-07 customer cannot change status, cancel, ...`: `delete` ni več v seznamu metod s pričakovanim 403, ampak ima ločeno trditev 409 (termin je že začet, rezervacija ostane) |
| `backend/test/live-domain.test.ts` | nov test za sočasni preklic (potrjeno; zagon samo po izrecni potrditvi) |
| `docs/05-uporabniske-zgodbe.md` | razdelka US-16 in US-17, matrika sledljivosti (potrjeno) |
| `frontend/src/MyAppointments.tsx` | gumb »Prekliči rezervacijo«, potrditev, klic API, prikaz napake |
| `frontend/src/MyAppointments.test.tsx` | testi za kriterija 5 (gumb, potrditev, klic) in 6 (brez gumba, napaka v `role="alert"`) |
| `frontend/src/Dashboard.test.tsx` | 1 test: po preklicu se osvežita rezervacije in prosti termini (kriterij 5) |

Ni sprememb v:
- `app.ts`: `bookingRoutes` je že montiran na `/api/appointments`, CORS že dovoljuje `DELETE`. Pot v `bookingRoutes` pride pred `inspectorAppointmentRoutes`, zato preglednik dobi 403 od `requireRole('CUSTOMER')`, še preden pride do njegovega `router.use(requireRole('INSPECTOR'))`.
- `customer-records.ts`: gumb ne potrebuje novega polja (glej razdelek 3). Dodatno polje bi pokvarilo `inspections.test.ts:52`, ki preverja točen nabor ključev odgovora; testa ne bi oslabil, vendar spremembe ni treba tvegati.
- `api.ts`: `api()` ob odgovoru 204 ujame napako `response.json()` in vrne `{}`.
- `database/`, `package.json`: testi gredo v obstoječe datoteke, ki so že v skriptah `test` in `test:coverage`. Podatkovni model ostane enak (spec, zahteva 5).
- `domain.ts`: `dateTime` že obstaja.

## 2. Backend: `DELETE /api/appointments/:id`

Pravice: `requireRole('CUSTOMER')`. Brez prijave 401 (`authenticate`), preglednik in administrator 403 (`requireRole`).
Validacija: `uuid(req.params.id)` → 400 »Izberite veljaven zapis.« (kriterij 3).

```ts
router.delete('/:id', requireRole('CUSTOMER'), async (req, res) => {
  const id = uuid(req.params.id);
  await transaction(pool, async db => {
    // Same row lock as POST /:id/start: cancel and start of one appointment are strictly serialized.
    const current = (await db.query(`SELECT a.status, s.starts_at > clock_timestamp() AS upcoming
      FROM public.appointments a JOIN public.appointment_slots s ON s.id = a.slot_id
      JOIN public.vehicles v ON v.id = a.vehicle_id
      WHERE a.id = $1 AND a.customer_id = $2 AND v.owner_id = $2 FOR UPDATE OF a`, [id, res.locals.profile.id])).rows[0];
    if (!current) throw new HttpError(404, 'Rezervacija ni dostopna.');
    if (current.status !== 'BOOKED' || !current.upcoming) throw new HttpError(409, 'Rezervacije ni več mogoče preklicati.');
    await db.query('DELETE FROM public.appointments WHERE id = $1', [id]);
  });
  res.status(204).end();
});
```

### Lastništvo
V SQL: `a.customer_id = $2 AND v.owner_id = $2` z `res.locals.profile.id` (enak pogoj kot v `GET /api/appointments`
v `customer-records.ts`). Tuja in neobstoječa rezervacija dasta isto: nobene vrstice → isti 404 in isto telo,
zato obstoja ni mogoče razbrati (kriterij 3). Lastnik ni nikoli podan v telesu ali URL-ju.

### Čas termina
`s.starts_at > clock_timestamp()` se izračuna **po pridobitvi zaklepa**, v isti poizvedbi, kot to že delata
`POST /` (ponovno preverjanje časa) in `GET /api/slots`. Zahteva, ki je čakala na zaklep, tako ne uporabi
zastarele ocene. Ure odjemalca strežnik ne uporablja. `now()` ne uporabim, ker je v transakciji enak času
začetka transakcije, ne trenutnemu času.

### Zaklepanje: preklic proti prevzemu pregleda
Obe poti zaklenita **isto vrstico** `appointments` z `FOR UPDATE OF a` in šele nato preverita `status`:

| Zaporedje | Rezultat |
| --- | --- |
| prevzem zaklene prvi, potrdi `IN_PROGRESS` | preklic po čakanju ponovno prebere vrstico (READ COMMITTED), vidi `IN_PROGRESS` → **409**, rezervacija ostane |
| preklic zaklene prvi in izbriše vrstico | prevzem po čakanju ne najde vrstice → obstoječi **404** »Rezervacija ni dostopna.«, nič ni ustvarjeno |

Prevzem pregleda je mogoč šele, ko se je termin začel (`arrived`), preklic pa le pred začetkom. Zato se
poti v praksi prekrivata le v trenutku začetka termina, a zaklep zagotovi pravilen izid tudi tam.
Dodatno jamstvo v bazi: `inspections.appointment_id` ima `ON DELETE RESTRICT`. Rezervacije z pregledom ni mogoče
izbrisati, tudi če bi zaklep zataknil. Posebne obravnave kode `23503` ne dodajam, ker je pot z zaklepom ne more doseči
(`BOOKED` nima pregleda: prevzem spremeni status in vstavi pregled v isti transakciji).

Vrstni red zaklepov ne povzroča zastoja: preklic zaklene samo vrstico rezervacije, rezervacija (`POST /`)
zaklene vozilo in termin, prevzem pa samo vrstico rezervacije.
Hkratna nova rezervacija istega termina: dokler preklic ni potrjen, `NOT EXISTS (... slot_id = $1)` v `POST /` še
vidi staro rezervacijo in vrne 409 »Termin ni več prost«. Po potrditvi je termin prost (kriterij 1).

### Sproščanje termina
Izbrišem samo `appointments`; vrstica `appointment_slots` ostane, zato je termin spet na `GET /api/slots`
(pogoj `NOT EXISTS`), vozilo pa spet `canReserve` (indeks `appointments_one_open_vehicle` ne vsebuje več vrstice).

### Odgovori

| Primer | Status | Telo |
| --- | --- | --- |
| uspeh | 204 | brez telesa |
| termin se je začel ali status ni `BOOKED` | 409 | `{ "error": "Rezervacije ni več mogoče preklicati." }` |
| tuja / neobstoječa | 404 | `{ "error": "Rezervacija ni dostopna." }` |
| neveljaven id | 400 | `{ "error": "Izberite veljaven zapis.", "field": "id" }` |
| brez prijave / napačna vloga | 401 / 403 | obstoječi odgovori |

## 3. Frontend: `MyAppointments.tsx`

Nove komponente ne dodajam: gumb sodi na obstoječo kartico rezervacije.

**Kdaj je gumb viden:** `row.status === 'BOOKED' && !row.delayed`. Polje `delayed` strežnik že vrača kot
`status = 'BOOKED' AND starts_at <= now()`, torej je `!delayed` pri `BOOKED` natanko »termin se še ni začel«.
Odjemalec ne primerja ur sam in ne potrebuje novega polja. Če se termin začne med prikazom in klikom, strežnik
vrne 409 in napaka je prikazana (kriterij 6).

```
┌──────────────────────────────────────────┐   ┌──────────────────────────────────────────┐
│ MB123 · Renault Clio                     │   │ MB124 · Dacia Duster                     │
│ 15. 6. 2030 10:00–10:30                  │   │ 15. 6. 2030 09:00–09:30                  │
│ BOOKED · Rezervirano                     │   │ BOOKED · Rezervirano                     │
│ [Prekliči rezervacijo]                   │   │ Termin se še ni začel; možna je zamuda   │
└──────────────────────────────────────────┘   │ (brez gumba: termin se je že začel)      │
                                               └──────────────────────────────────────────┘
```

- **Gumb:** `<button type="button" className="secondary" disabled={busy}>Prekliči rezervacijo</button>`. Dostopno ime je enako za vse kartice; v testih ga iščem znotraj kartice (`within(article)`), ki ima naslov `h3` z registrsko oznako.
- **Potrditev:** `window.confirm(\`Ali res želite preklicati rezervacijo ${row.registrationNumber} ${dateTime(row.startsAt)}?\`)`. Ob »Prekliči« se ne zgodi nič.
- **Klic:** `api<void>(\`/appointments/${row.id}\`, token, { method: 'DELETE' })`. Med klicem `busy = true` onemogoči vse gumbe preklica in gumb »Osveži rezervacije«.
- **Uspeh in osvežitev:** `onRefresh()`. V `CustomerDashboard` ta poveča `revision`, ki ga uporabljajo tako `MyAppointments` kot nalaganje vozil in prostih terminov, zato se osvežijo seznam rezervacij, prosti termini in `canReserve` vozila brez spremembe `CustomerDashboard.tsx` (kriterij 5).
- **Napaka:** nov state `cancelError`, prikazan kot `<p role="alert" className="alert error">` nad seznamom. Obstoječega `error` ne uporabim, ker ta skrije celoten seznam. Sporočilo je iz `ApiError`, sicer »Rezervacije ni mogoče preklicati. Preverite povezavo.«. Ob napaki (tudi 409) kličem `onRefresh()`, da stanje ustreza strežniku (kartica izgubi gumb, če se je termin začel). `cancelError` se počisti ob vsaki novi akciji preklica.
- **Dostopnost in slogi:** obstoječi razredi (`panel`, `secondary`, `alert error`), brez novih slogov in knjižnic.

## 4. Testi po kriterijih sprejema

Imena testov se začnejo z `US-17:`. Vsi tečejo brez prave baze (PGlite, nadomeščen Auth).
Rezervacijo s terminom v preteklosti ustvarim neposredno z SQL (kot test `US-06: slot that has become past ...`),
statuse `IN_PROGRESS` in `COMPLETED` pa z `UPDATE appointments SET status = ...` (kot `US-16`).

| Kriterij | Test | Kaj preveri |
| --- | --- | --- |
| 1 | `domain.test.ts`: `US-17: owner cancels an upcoming booking and the slot becomes free again` | 204; `GET /api/appointments` rezervacije ne vsebuje; vrstica je izbrisana; termin je spet v `GET /api/slots`; vozilo je spet `canReserve`; ponovna rezervacija istega termina uspe (201) |
| 2 | `domain.test.ts`: `US-17: started slot and non-BOOKED statuses return 409 and keep the booking` | termin v preteklosti (`BOOKED`), `IN_PROGRESS` in `COMPLETED`: 409 s točnim sporočilom »Rezervacije ni več mogoče preklicati.«, vrstica ostane |
| 2 (zaklep) | `inspections.test.ts`: `US-17: cancel and start of one appointment exclude each other` | po prevzemu (`IN_PROGRESS`) preklic vrne 409, pregled ostane; po preklicu prevzem vrne 404 in ne ustvari pregleda |
| 3 | `domain.test.ts`: `US-17: foreign and unknown bookings are indistinguishable, bad id is 400` | tuja (stranka `other`) in naključen veljaven uuid: oba 404 z enakim telesom in sporočilom »Rezervacija ni dostopna.«; tuja rezervacija ostane; `not-a-uuid` → 400 |
| 4 | `domain.test.ts`: `US-17: requires login and the customer role` | brez žetona 401; `inspector` in `admin` 403; rezervacija ostane |
| 5 | `MyAppointments.test.tsx`: `cancels a booking after confirmation and refreshes` | gumb »Prekliči rezervacijo« je viden; `confirm` poklican z `Ali res želite preklicati rezervacijo MB123 {dateTime(startsAt)}?`; ob preklicu potrditve ni `DELETE`; po potrditvi `DELETE /api/appointments/a1` in `onRefresh` poklican enkrat |
| 5 | `Dashboard.test.tsx`: `cancelling a booking refreshes bookings and free slots` | po `DELETE` sledijo ponovni `GET /api/appointments`, `GET /api/slots`, `GET /api/vehicles`; preklicani termin je spet v izbirniku »Prosti termin«, rezervacije ni več |
| 6 | `MyAppointments.test.tsx`: `offers no cancel button once started or in progress` | `delayed: true` in `IN_PROGRESS`: gumba ni; pri `BOOKED` brez zamude je |
| 6 | `MyAppointments.test.tsx`: `shows a server error in an alert and keeps the booking` | odgovor 409 »Rezervacije ni več mogoče preklicati.« se prikaže v `role="alert"`, kartica ostane, `onRefresh` je poklican |

**Meja preverjanja.** PGlite je enojna povezava: v testu `pool.connect()` transakcije zaporedno
(glej `domain.test.ts`), zato resnične sočasne tekme ne more sprožiti. Test zaklepa preverja obe zaporedji,
dejansko sočasnost pa zagotavlja `FOR UPDATE OF a` (razdelek 2). Če želite preverjanje na pravi bazi, bi bil potreben
nov `test:live` test; ta se brez vašega izrecnega zahtevka ne zaganja.

## 5. Preverjanje pred oddajo

```
npm --prefix backend run lint   &&  npm --prefix frontend run lint
npm --prefix backend test       &&  npm --prefix frontend test
npm --prefix backend run build  &&  npm --prefix frontend run build
```

Veja `feat/preklic-rezervacije` iz `main`, predlog sporočila `feat: preklic lastne rezervacije (#14)`.
Commita in pusha ne naredim jaz (AGENTS.md); po koncu dela predlagam sporočilo. `test:live` se ne zaganja.

## 6. Odprta vprašanja

1. **Dokumentacija:** `docs/05-uporabniske-zgodbe.md` navaja samo US-01–US-15 (in US-16 še ni dodan). Ali naj dodam razdelka US-16 in US-17 ter vrstici v matriko sledljivosti? Brez tega zgodba živi samo v `spec.md`.
2. **Potrditev prek `window.confirm`** (enako kot pri US-16) ali lasten dialog? Predlagam `confirm`: preprostejši je in skladen z obstoječim.
3. **Ločen test na pravi bazi** za sočasen preklic in prevzem (`test:live`)? Predlagam, da ga ne dodam, razen če ga želite.
