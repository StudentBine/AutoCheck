# 001 – Odstranitev lastnega vozila (US-16)

Issue: #11

## Uporabniška zgodba

**Kot** stranka **želim** odstraniti lastno vozilo, ki še nima nobene rezervacije,
**da** v seznamu mojih vozil ne ostanejo vozila, vnesena po pomoti.

- Vloga: stranka (`CUSTOMER`)
- Povezane zgodbe: US-03 (vnos vozila), US-04 (popravek podatkov vozila)

## Zahteve

1. Stranka lahko odstrani samo **lastno** vozilo.
2. Vozilo je mogoče odstraniti samo, če **nima nobene rezervacije** (ne odprte ne zaključene), ker morajo zgodovina pregledov in evidence ostati popolne.
3. Odstranitev je trajna (zapis se izbriše iz baze).
4. Preglednik in administrator vozil ne odstranjujeta.
5. Baze ne spreminjamo.

## Kriteriji sprejema

1. `DELETE /api/vehicles/:id` za lastno vozilo brez rezervacij vrne **204**, vozilo pa ni več na seznamu `GET /api/vehicles`.
2. Če ima vozilo katerokoli rezervacijo, strežnik vrne **409** s sporočilom »Vozila z rezervacijo ni mogoče odstraniti.« in vozilo ostane.
3. Tuje ali neobstoječe vozilo vrne **404** (»Vozilo ni dostopno.«), neveljaven id **400**; ni razlike med tujim in neobstoječim vozilom.
4. Brez prijave **401**; preglednik ali administrator **403**.
5. V seznamu vozil ima kartica vozila z `canEdit` gumb **»Odstrani vozilo«**. Pred odstranitvijo se prikaže potrditev »Ali res želite odstraniti vozilo {registrska oznaka}?«. Po uspehu se seznam osveži.
6. Vozilo z rezervacijo nima gumba »Odstrani vozilo«. Če strežnik vseeno vrne napako, se prikaže v `role="alert"`.

## Izven obsega

- Arhiviranje vozil, odstranitev vozil z rezervacijami, odstranitev s strani administratorja.