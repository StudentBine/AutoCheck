# AutoCheck MCP strežnik

MCP strežnik, prek katerega kodirni agent (npr. Claude Code) uporablja aplikacijo AutoCheck. Kliče obstoječi REST API backenda in se prijavi z ločenim računom za agenta prek Supabase Auth. Napisan je z uradnim TypeScript SDK (`@modelcontextprotocol/server`) in teče lokalno prek stdio.

## Priprava

1. **Račun za agenta:** v Supabase (Authentication → Users) ustvari uporabnika, npr. `agent@autocheck.local`, z vključenim »Auto Confirm User«, nato v SQL Editorju:
   ```sql
   INSERT INTO public.profiles (id, name, role) VALUES ('UUID_AGENTA', 'MCP agent', 'ADMIN');
   ```
2. **Poverilnice:** `Copy-Item mcp-server/.env.example mcp-server/.env` in izpolni vrednosti. `.env` ni v Gitu. Spremenljivke lahko nastaviš tudi v okolju.
3. **Namestitev:** `npm --prefix mcp-server install` (Node.js 24).
4. **Backend** mora teči: `npm --prefix backend run dev`.

## Zagon

Claude Code ga zažene sam iz `.mcp.json` (strežnik `autocheck`), ko `claude` zaženeš v korenu repozitorija. Povezavo preveriš z `/mcp`. Ročni zagon: `npm --prefix mcp-server start`. Preverjanje tipov: `npm --prefix mcp-server run check`.

## Orodja

| Orodje | Vrsta | Argumenti | Opis |
| --- | --- | --- | --- |
| `list_slots` | branje | `date?` (YYYY-MM-DD), `onlyAvailable?` (boolean) | termini s podatkom, ali so prosti |
| `create_slot` | pisanje | `startsAt` (ISO čas s časovnim pasom) | objavi nov 30-minutni termin |
| `list_appointments` | branje | `status?` (BOOKED, IN_PROGRESS, COMPLETED), `registrationNumber?` | rezervacije postaje |
| `list_vehicles` | branje | / | vozila strank |

Argumente preveri Zod (npr. neveljaven datum zavrne že strežnik MCP), poslovna pravila (termin v prihodnosti, brez prekrivanja) pa backend. Napake API (npr. `409`) agent dobi kot rezultat z `isError`.

## Viri

| URI | Vsebina |
| --- | --- |
| `autocheck://data-model` | podatkovni model (tabele, statusi, pravila) iz `docs/03-podatkovni-model.md` |

## Primer uporabe z agentom

Poziv v Claude Code:

```
Prek MCP strežnika autocheck preveri, katere termine imamo jutri. Objavi manjkajoče termine ob 8:00, 8:30 in 9:00 (Europe/Ljubljana), nato izpiši vse proste termine jutrišnjega dne.
```
Odgovor: 
```
Za jutri (ponedeljek, 7. 12. 2026) ni bilo še nobenega termina. Obstajala sta samo starejša termina 25. in 27. 11. Zato sem
objavil vse tri manjkajoče termine.

Prosti termini jutri (Europe/Ljubljana):

┌───────────┬──────────┐
│    Čas    │ Trajanje │
├───────────┼──────────┤
│ 8:00–8:30 │ 30 min   │
├───────────┼──────────┤
│ 8:30–9:00 │ 30 min   │
├───────────┼──────────┤
│ 9:00–9:30 │ 30 min   │
└───────────┴──────────┘

Ob preverjanju sem upošteval zimski čas (UTC+1). Strežnik vrača čase v UTC, torej 07:00, 07:30 in 08:00Z.

Preveril nisem, ali je jutri praznik ali dela prost dan, ker aplikacija tega ne vodi.
```
## Varnost

- Poverilnice samo v `mcp-server/.env` ali okolju, nikoli v repozitoriju.
- Račun agenta ima vlogo `ADMIN`: bere evidence in objavlja termine, ne more pa izvajati pregledov ali delati v imenu strank.
- Claude Code pred vsakim klicem orodja vpraša za dovoljenje, razen če ga izrecno dovoliš.