---
name: nova-komponenta
description: Uporabi, ko dodajaš novo React komponento ali stran v frontendu (prikaz podatkov iz API, obrazec, seznam) ali bistveno spreminjaš obstoječo. Vodi skozi klic API, stanja nalaganja in napak, dostopnost in test z Vitest.
---

# Nova React komponenta

## Postopek

1. **Preberi kontekst.** Zgodbo najdeš v `docs/05-uporabniske-zgodbe.md` ali v `docs/specs/NNN-*/spec.md`, videz pa v `docs/06-wireframes.md` (slike v `docs/wireframes/`). Za vzor poglej `frontend/src/MyAppointments.tsx` in `MyAppointments.test.tsx`.
2. **Datoteka.** `frontend/src/ImeKomponente.tsx` (PascalCase), poimenovan izvoz `export function ImeKomponente(...)`. Prejme `token: string` in po potrebi `onRefresh` ali `revision`. Vstavi jo v ustrezno nadzorno ploščo (`CustomerDashboard.tsx`, `InspectorDashboard.tsx` ali `AdminDashboard.tsx`).
3. **Podatki.** Kliči samo `api<T>(path, token, { method, body, signal })` iz `./api`. Tip podatkov zapiši na vrhu datoteke (`type Xxx = { ... }`), časovne prikaze oblikuj s funkcijami iz `./domain` (`dateTime`, `time`).
4. **Stanja.** Vsaka komponenta, ki nalaga podatke, ima tri stanja:
   - nalaganje: `<p role="status">Nalaganje …</p>`,
   - napaka: `<p role="alert" className="alert error">{error}</p>`; sporočilo vzemi iz `ApiError`, sicer prijazno privzeto besedilo,
   - prazen seznam: besedilo, ki pove, kaj naj uporabnik naredi.
   V `useEffect` uporabi `AbortController` in ob odstranitvi komponente prekliči zahtevo (glej `MyAppointments.tsx`).
5. **Obrazci.** Vsako polje ima `<label>`. Napaka strežnika s `field` se prikaže ob ustreznem polju. Gumb za oddajo je med pošiljanjem onemogočen (`disabled`).
6. **Dostopnost.** Razdelek ima `<section className="panel" aria-labelledby="...">` z naslovom `<h2 id="...">`. Gumbi in povezave imajo jasna imena v slovenščini (vikanje), da jih testi najdejo po vlogi.
7. **Slogi.** Uporabi obstoječe razrede iz `styles.css` (`panel`, `section-heading`, `muted`, `alert`, `secondary`). Novih knjižnic za UI ne dodajaj.
8. **Test.** `frontend/src/ImeKomponente.test.tsx` z Vitest in Testing Library:
   - `fetch` nadomesti z `vi.stubGlobal('fetch', vi.fn()...)`, v `afterEach` pa `vi.unstubAllGlobals()`,
   - elemente išči po vlogi in imenu (`getByRole('button', { name: '...' })`), ne po razredih,
   - pokrij uspešen prikaz, napako (`role="alert"`) in prazen seznam ter vsak kriterij sprejema, ki se tiče UI.
9. **Preveri.** `npm --prefix frontend run lint`, `npm --prefix frontend test`, `npm --prefix frontend run build`.

## Kontrolni seznam

- [ ] klic prek `api()` z `AbortController`
- [ ] stanja nalaganja, napake in praznega seznama
- [ ] oznake polj in dostopna imena gumbov
- [ ] test z `vi.stubGlobal('fetch', ...)`
- [ ] lint, testi in build uspejo