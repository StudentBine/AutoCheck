# 002 – Preklic lastne rezervacije (US-17): naloge

Spec: [spec.md](spec.md) · Načrt: [plan.md](plan.md) · Issue: #14

KS = kriterij sprejema iz `spec.md`. Naloge si sledijo po vrsti; vsaka je dovolj majhna za en commit.
Vsaka naloga, ki spremeni kodo, se konča z zelenim lintom in testi področja (backend ali frontend).
Testi so pred kodo (najprej rdeči). Commita in pusha ne izvajam sam (AGENTS.md): po vsakem sklopu predlagam
sporočilo, commit naredi uporabnik.

Potrjene odločitve iz plana: dokumentacija se dopolni (US-16 in US-17), potrditev prek `window.confirm`,
dodan je test na pravi bazi.

## 0. Priprava

- [x] **1. Veja.** Ustvari `feat/preklic-rezervacije` iz `main`.
  Datoteke: /. · KS: /.

## 1. Backend

- [x] **2. Test za uspeh (najprej rdeč).** Dodaj `US-17: owner cancels an upcoming booking and the slot becomes free again`: 204; rezervacije ni več na `GET /api/appointments`; vrstica je izbrisana v bazi; termin je spet v `GET /api/slots`; vozilo je spet `canReserve`; ponovna rezervacija istega termina uspe (201).
  Datoteke: `backend/test/domain.test.ts` · KS: 1.

- [x] **3. Test za zavrnjen preklic (najprej rdeč).** Dodaj `US-17: started slot and non-BOOKED statuses return 409 and keep the booking`: rezervacijo s terminom v preteklosti vstavi neposredno z SQL (kot `US-06: slot that has become past ...`), nato še `IN_PROGRESS` in `COMPLETED` z `UPDATE appointments SET status = ...`; v vseh treh primerih 409 s točnim sporočilom »Rezervacije ni več mogoče preklicati.« in vrstica ostane.
  Datoteke: `backend/test/domain.test.ts` · KS: 2.

- [x] **4. Testi za lastništvo in prijavo (najprej rdeči).** Dodaj `US-17: foreign and unknown bookings are indistinguishable, bad id is 400` (tuja rezervacija stranke `other` in naključen veljaven uuid dasta 404 z enakim telesom »Rezervacija ni dostopna.«, tuja rezervacija ostane, `not-a-uuid` → 400) in `US-17: requires login and the customer role` (brez žetona 401, `inspector` in `admin` 403, rezervacija ostane).
  Datoteke: `backend/test/domain.test.ts` · KS: 3, 4.

- [x] **5. Test zaporedja preklic/prevzem (najprej rdeč).** Dodaj `US-17: cancel and start of one appointment exclude each other`: po prevzemu (`IN_PROGRESS`) preklic vrne 409 in pregled ostane; po preklicu druge rezervacije prevzem vrne 404 in ne ustvari pregleda.
  Datoteke: `backend/test/inspections.test.ts` · KS: 2.

- [x] **6. Pot `DELETE /:id`.** V `bookingRoutes` dodaj pot z `requireRole('CUSTOMER')`, `uuid(req.params.id)` in transakcijo: `SELECT ... FOR UPDATE OF a` z `a.customer_id = $2 AND v.owner_id = $2` in `s.starts_at > clock_timestamp() AS upcoming` → 404 »Rezervacija ni dostopna.«; `status !== 'BOOKED' || !upcoming` → 409 »Rezervacije ni več mogoče preklicati.«; `DELETE FROM public.appointments WHERE id = $1`; odgovor 204. Komentar v kodi pove, zakaj je zaklep enak kot pri prevzemu.
  Datoteke: `backend/src/bookings.ts` · KS: 1, 2, 3, 4.

- [x] **7. Preveri backend.** `npm --prefix backend run lint`, `npm --prefix backend test`, `npm --prefix backend run build`; vsi novi testi (naloge 2–5) morajo biti zeleni, obstoječi nespremenjeni. `inspections.test.ts:52` (točen nabor ključev) mora ostati zelen, ker `customer-records.ts` ostane nespremenjen.
  Datoteke: /. · KS: 1–4.

- [x] **8. Predlog commita backenda.** `feat: DELETE /api/appointments/:id za preklic lastne rezervacije (#14)`; commit naredi uporabnik.
  Datoteke: /. · KS: 1–4.

## 2. Test na pravi bazi

- [x] **9. Sočasni testi (`test:live`).** V `live-domain.test.ts` dodaj nov `test(...)` z lastnimi začasnimi podatki in čiščenjem po vzoru obstoječega: (a) dva sočasna `DELETE` iste rezervacije dasta natanko `[204, 404]`; (b) preklic in hkratna rezervacija istega termina (druga stranka): `DELETE` je 204, rezervacija je 201 ali 409, končno stanje je dosledno (en ali nič zapisov za termin, brez podvojitev). Test ne gre v običajni `npm test` in v CI.
  Datoteke: `backend/test/live-domain.test.ts` · KS: 1, 3.
  Opomba: preklic in prevzem se časovno izključujeta (preklic zahteva `starts_at > now`, prevzem `starts_at <= now`), zato resnična tekma teh dveh poti obstaja le v trenutku začetka termina in je ni mogoče zanesljivo sprožiti. Pokrita je z nalogo 5 in z zaklepom v nalogi 6.

- [ ] **10. Zagon `test:live` (samo po izrecni potrditvi).** `npm --prefix backend run test:live` zahteva `backend/.env` in dela na pravi Supabase bazi (AGENTS.md: ukaz je na seznamu »ask«). Pred zagonom vprašam uporabnika; brez potrditve naloge ne izvedem in v povzetku zapišem, da test ni bil zagnan.
  Datoteke: /. · KS: 1, 3.

## 3. Frontend

- [x] **11. Testi za potek preklica (najprej rdeči).** V `MyAppointments.test.tsx` dodaj `cancels a booking after confirmation and refreshes`: gumb »Prekliči rezervacijo« je viden pri `BOOKED` brez zamude; `confirm` je poklican z `Ali res želite preklicati rezervacijo MB123 ${dateTime(startsAt)}?`; ob zavrnitvi potrditve ni `DELETE`; po potrditvi `DELETE /api/appointments/a1` (za odgovor 204 uporabi `response(undefined, 204)`) in `onRefresh` poklican enkrat. Gumb išči znotraj kartice (`within`).
  Datoteke: `frontend/src/MyAppointments.test.tsx` · KS: 5.

- [x] **12. Testi za skrit gumb in napako (najprej rdeči).** Dodaj `offers no cancel button once started or in progress` (`delayed: true` in `IN_PROGRESS` → brez gumba) in `shows a server error in an alert and keeps the booking` (odgovor 409 »Rezervacije ni več mogoče preklicati.« je v `role="alert"`, kartica ostane, `onRefresh` poklican).
  Datoteke: `frontend/src/MyAppointments.test.tsx` · KS: 6.

- [x] **13. Test osvežitve na nadzorni plošči (najprej rdeč).** V `Dashboard.test.tsx` dodaj `cancelling a booking refreshes bookings and free slots`: po `DELETE /api/appointments/{id}` sledijo ponovni `GET /api/appointments`, `GET /api/slots` in `GET /api/vehicles`; preklicani termin je spet v izbirniku »Prosti termin«, rezervacije ni več na seznamu. Obstoječi testi ostanejo nespremenjeni.
  Datoteke: `frontend/src/Dashboard.test.tsx` · KS: 5.

- [x] **14. Gumb, potrditev in klic.** V `MyAppointments.tsx` dodaj gumb »Prekliči rezervacijo« (`className="secondary"`) pri `row.status === 'BOOKED' && !row.delayed`, `window.confirm` z registrsko oznako in `dateTime(row.startsAt)`, klic `api<void>(\`/appointments/${row.id}\`, token, { method: 'DELETE' })` s stanjem `busy` (onemogoči gumbe preklica in »Osveži rezervacije«) ter `onRefresh()` po uspehu.
  Datoteke: `frontend/src/MyAppointments.tsx` · KS: 5, 6.

- [x] **15. Prikaz napake.** Dodaj state `cancelError` (ločen od `error`, da seznam ostane viden), izpis v `<p role="alert" className="alert error">`, sporočilo iz `ApiError` ali privzeto »Rezervacije ni mogoče preklicati. Preverite povezavo.«, počisti ob novi akciji, po napaki (tudi 409) pokliči `onRefresh()`.
  Datoteke: `frontend/src/MyAppointments.tsx` · KS: 6.

- [x] **16. Preveri frontend.** `npm --prefix frontend run lint`, `npm --prefix frontend test`, `npm --prefix frontend run build`; testi iz nalog 11–13 zeleni, obstoječi nespremenjeni (zlasti test `shows overdue BOOKED ...` v `MyAppointments.test.tsx`).
  Datoteke: /. · KS: 5, 6.

- [x] **17. Predlog commita frontenda.** `feat: gumb »Prekliči rezervacijo« pri mojih rezervacijah (#14)`; commit naredi uporabnik.
  Datoteke: /. · KS: 5, 6.

## 4. Zaključek

- [x] **18. Celoten preizkus.** Požene vseh šest ukazov iz AGENTS.md (lint, test, build za backend in frontend); `test:live` samo po nalogi 10.
  Datoteke: /. · KS: 1–6.

- [x] **19. Dokumentacija (potrjeno).** V `docs/05-uporabniske-zgodbe.md` dodaj razdelka US-16 (odstranitev lastnega vozila) in US-17 (preklic lastne rezervacije) po obliki obstoječih zgodb, s kriteriji iz `docs/specs/001-odstranitev-vozila/spec.md` in `docs/specs/002-preklic-rezervacije/spec.md`; v matriki sledljivosti dodaj US-16 k F02 in US-17 k F03; popravi stavek »Zgodbe US-01–US-15 pokrijejo celoten MVP«. Brez novih funkcionalnosti v obsegu. Ta datoteka ni na seznamu varovanih, a vsebinske spremembe kriterijev ne delam: samo prepis iz specifikacij.
  Datoteke: `docs/05-uporabniske-zgodbe.md` · KS: /.

- [x] **20. Oddaja.** Pripravim naslov in opis PR (sklic na #14, povzetek preverjanja, omemba nalog 9–10). Push veje in odprtje PR proti `main` naredim samo na izrecno zahtevo uporabnika; PR ne združujem.
  Datoteke: /. · KS: 1–6.

## Pokritost kriterijev

| KS | Naloge |
| --- | --- |
| 1 | 2, 6, 7, 9, 18 |
| 2 | 3, 5, 6, 7, 18 |
| 3 | 4, 6, 7, 9, 18 |
| 4 | 4, 6, 7, 18 |
| 5 | 11, 13, 14, 16, 18 |
| 6 | 12, 14, 15, 16, 18 |
