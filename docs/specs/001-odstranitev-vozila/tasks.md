# 001 – Odstranitev lastnega vozila (US-16): naloge

Spec: [spec.md](spec.md) · Načrt: [plan.md](plan.md) · Issue: #11

KS = kriterij sprejema iz `spec.md`. Naloge si sledijo po vrsti; vsaka je dovolj majhna za en commit.
Vsaka naloga, ki spremeni kodo, se konča z zelenim lintom in testi področja (backend ali frontend).

## 0. Priprava

- [x] **1. Veja.** Ustvari `feat/odstranitev-vozila` iz `main`.
  Datoteke: /. · KS: /.

## 1. Backend

- [x] **2. Testi za uspeh in zaklep (najprej rdeči).** Dodaj `US-16: owner deletes an unbooked vehicle and it leaves the list` (204, vozilo ni več v `GET /api/vehicles` in v bazi, drugo vozilo ostane) in `US-16: any appointment status blocks deletion with 409` (`BOOKED`, `IN_PROGRESS`, `COMPLETED`; točno sporočilo »Vozila z rezervacijo ni mogoče odstraniti.«, vozilo ostane).
  Datoteke: `backend/test/domain.test.ts` · KS: 1, 2.

- [x] **3. Testi za lastništvo in prijavo (najprej rdeči).** Dodaj `US-16: foreign and unknown vehicles are indistinguishable, bad id is 400` (enako telo 404, tuje vozilo ostane, `not-a-uuid` → 400) in `US-16: requires login and the customer role` (brez žetona 401, `inspector` in `admin` 403, vozilo ostane).
  Datoteke: `backend/test/domain.test.ts` · KS: 3, 4.

- [x] **4. Pot `DELETE /:id`.** V `vehicleRoutes` dodaj pot z `requireRole('CUSTOMER')`, `uuid(req.params.id)` in transakcijo: `SELECT … FOR UPDATE` z `owner_id` → 404 »Vozilo ni dostopno.«, preverjanje `appointments` → 409, `DELETE`, odgovor 204.
  Datoteke: `backend/src/vehicles.ts` · KS: 1, 2, 3, 4.

- [x] **5. Popravek obstoječega testa (po potrditvi).** V testu `US-04/F02` odstrani vrstico `delete(...).set(as('customer')).expect(404)` (`domain.test.ts:83`), ker pot zdaj obstaja; to vedenje pokrivata testa iz nalog 2 in 3. **Ne izvajaj brez uporabnikove potrditve** (plan.md, odprto vprašanje 1).
  Datoteke: `backend/test/domain.test.ts` · KS: 1 (vedenje poti).

- [x] **6. Preveri backend.** `npm --prefix backend run lint`, `npm --prefix backend test`, `npm --prefix backend run build`; vsi novi testi morajo biti zeleni.
  Datoteke: /. · KS: 1–4.

- [x] **7. Commit backenda.** `feat: DELETE /api/vehicles/:id za lastno vozilo brez rezervacij (#11)`.
  Datoteke: /. · KS: 1–4.

## 2. Frontend

- [x] **8. Testi za UI (najprej rdeči).** V `Dashboard.test.tsx` dodaj `removes a vehicle after confirmation and refreshes the list` (gumb obstaja; `confirm` s sporočilom `Ali res želite odstraniti vozilo MB123?`; ob preklicu ni `DELETE`; po potrditvi `DELETE /api/vehicles/car-1`, ponoven `GET`, prikaz praznega seznama) in `hides removal for a booked vehicle and shows a server error in an alert` (`canEdit: false` → brez gumba; odgovor 409 → `role="alert"`, kartica ostane). Za odgovor 204 uporabi `response(undefined, 204)`.
  Datoteke: `frontend/src/Dashboard.test.tsx` · KS: 5, 6.

- [x] **9. Gumb, potrditev in klic.** V `CustomerDashboard.tsx` dodaj gumb »Odstrani vozilo« v veji `vehicle.canEdit`, `window.confirm` z registrsko oznako, klic `api<void>(\`/vehicles/${id}\`, token, { method: 'DELETE' })` z `busy`, zaprtje odprtega obrazca za to vozilo in osvežitev prek `setRevision`.
  Datoteke: `frontend/src/CustomerDashboard.tsx` · KS: 5.

- [x] **10. Prikaz napake.** Dodaj state `vehicleError` (ločen od `error`, da seznam ostane viden), izpis v `<p role="alert" className="alert error">`, sporočilo iz `ApiError` ali privzeto »Vozila ni mogoče odstraniti. Preverite povezavo.«, počisti ob novi akciji, po napaki osveži seznam.
  Datoteke: `frontend/src/CustomerDashboard.tsx` · KS: 6.

- [x] **11. Preveri frontend.** `npm --prefix frontend run lint`, `npm --prefix frontend test`, `npm --prefix frontend run build`; obstoječi testi v `Dashboard.test.tsx` morajo ostati nespremenjeni in zeleni.
  Datoteke: /. · KS: 5, 6.

- [x] **12. Commit frontenda.** `feat: gumb »Odstrani vozilo« na kartici vozila (#11)`.
  Datoteke: /. · KS: 5, 6.

## 3. Zaključek

- [x] **13. Celoten preizkus.** Požene vseh šest ukazov iz AGENTS.md (lint, test, build za backend in frontend); `test:live` se ne zaganja.
  Datoteke: /. · KS: 1–6.

- [ ] **14. Dokumentacija (po potrditvi).** Če uporabnik potrdi, dodaj razdelek US-16 in vrstico v matriko sledljivosti v `docs/05-uporabniske-zgodbe.md` (plan.md, odprto vprašanje 2). Sicer preskoči.
  Datoteke: `docs/05-uporabniske-zgodbe.md` · KS: /.

- [ ] **15. Oddaja.** Pushaj vejo (ne `main`) in odpri PR proti `main` s sklicem na #11 in povzetkom preverjanja; združevanja PR ne izvajam.
  Datoteke: /. · KS: 1–6.

## Pokritost kriterijev

| KS | Naloge |
| --- | --- |
| 1 | 2, 4, 5, 6 |
| 2 | 2, 4, 6 |
| 3 | 3, 4, 6 |
| 4 | 3, 4, 6 |
| 5 | 8, 9, 11 |
| 6 | 8, 10, 11 |
