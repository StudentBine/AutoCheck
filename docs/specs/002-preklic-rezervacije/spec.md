# 002 – Preklic lastne rezervacije (US-17)

Issue: #14

## Uporabniška zgodba

**Kot** stranka **želim** preklicati svojo rezervacijo, dokler se termin še ni začel,
**da** se termin sprosti za druge stranke in lahko po potrebi rezerviram drugega.

- Vloga: stranka (`CUSTOMER`)
- Povezane zgodbe: US-06 (rezervacija termina), US-07 (moje rezervacije)

## Zahteve

1. Stranka lahko prekliče samo **lastno** rezervacijo.
2. Preklic je mogoč samo za rezervacijo s statusom `BOOKED`, katere termin se **še ni začel**.
3. Preklicana rezervacija se izbriše, termin pa je spet prost (viden na seznamu prostih terminov).
4. Rezervacij `IN_PROGRESS` in `COMPLETED` ni mogoče preklicati, ker že imajo pregled.
5. Baze ne spreminjamo.

## Kriteriji sprejema

1. `DELETE /api/appointments/:id` za lastno rezervacijo `BOOKED` s terminom v prihodnosti vrne **204**. Rezervacije ni več na `GET /api/appointments`, termin pa je spet na `GET /api/slots`.
2. Če se je termin že začel ali rezervacija ni `BOOKED`, strežnik vrne **409** s sporočilom »Rezervacije ni več mogoče preklicati.« in rezervacija ostane.
3. Tuja ali neobstoječa rezervacija vrne **404** (»Rezervacija ni dostopna.«), neveljaven id **400**.
4. Brez prijave **401**; preglednik ali administrator **403**.
5. V »Moje odprte rezervacije« ima rezervacija `BOOKED`, ki se še ni začela, gumb **»Prekliči rezervacijo«**. Pred preklicem se prikaže potrditev »Ali res želite preklicati rezervacijo {registrska oznaka} {datum in ura}?«. Po uspehu se seznam rezervacij in prostih terminov osveži.
6. Rezervacija, ki se je že začela ali je `IN_PROGRESS`, nima gumba. Napaka strežnika se prikaže v `role="alert"`.

## Izven obsega

- Status `CANCELLED` in zgodovina preklicev, preklic s strani administratorja, obveščanje po e-pošti.