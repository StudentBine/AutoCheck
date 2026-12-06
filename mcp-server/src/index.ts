// MCP strežnik AutoCheck: agentu omogoča uporabo aplikacije prek obstoječega API.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod';
import { api, ApiError, checkEnv } from './api.ts';

// Poverilnice preberemo iz mcp-server/.env (ni v Gitu) ali iz okolja
const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
checkEnv();

type Slot = { id: string; startsAt: string; endsAt: string; available: boolean };
type Appointment = { id: string; vehicleId: string; status: string; startsAt: string; endsAt: string; registrationNumber: string; manufacturer: string; model: string; inspectionId: string | null };
type Vehicle = { id: string; registrationNumber: string; manufacturer: string; model: string; year: number; vin: string };

const server = new McpServer({ name: 'autocheck', version: '0.1.0' });

// Rezultat orodja kot besedilo (JSON), napake API vrnemo agentu kot isError.
async function run(work: () => Promise<unknown>) {
  try {
    return { content: [{ type: 'text' as const, text: JSON.stringify(await work(), null, 2) }] };
  } catch (error) {
    if (error instanceof ApiError) return { isError: true, content: [{ type: 'text' as const, text: error.message }] };
    throw error;
  }
}

server.registerTool('list_slots', {
  title: 'Seznam terminov',
  description: 'Vrne termine tehničnih pregledov (30 minut) s podatkom, ali so prosti. Neobvezno filtrira po dnevu (YYYY-MM-DD, Europe/Ljubljana) in samo po prostih terminih.',
  inputSchema: z.object({
    date: z.iso.date().optional().describe('Dan v obliki YYYY-MM-DD'),
    onlyAvailable: z.boolean().default(false).describe('true = samo prosti prihodnji termini'),
  }),
  annotations: { readOnlyHint: true },
}, ({ date, onlyAvailable }) => run(async () => {
  const slots = await api<Slot[]>('/slots');
  const day = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Ljubljana' }).format(new Date(iso));
  return slots.filter(slot => (!date || day(slot.startsAt) === date) && (!onlyAvailable || slot.available));
}));

server.registerTool('create_slot', {
  title: 'Objava termina',
  description: 'Objavi nov prost 30-minutni termin. Začetek mora biti v prihodnosti in se ne sme prekrivati z obstoječim terminom. Pred objavo preveri obstoječe termine z list_slots.',
  inputSchema: z.object({
    startsAt: z.iso.datetime({ offset: true }).describe('Začetek s časovnim pasom, npr. 2026-12-08T08:00:00+01:00'),
  }),
}, ({ startsAt }) => run(() => api<Slot>('/slots', { method: 'POST', body: { startsAt } })));

server.registerTool('list_appointments', {
  title: 'Seznam rezervacij',
  description: 'Vrne vse rezervacije postaje z vozilom, terminom, statusom (BOOKED, IN_PROGRESS, COMPLETED) in id-jem pregleda. Neobvezno filtrira po statusu ali registrski oznaki.',
  inputSchema: z.object({
    status: z.enum(['BOOKED', 'IN_PROGRESS', 'COMPLETED']).optional(),
    registrationNumber: z.string().trim().min(1).max(20).optional().describe('Registrska oznaka brez presledkov, npr. MBAB123'),
  }),
  annotations: { readOnlyHint: true },
}, ({ status, registrationNumber }) => run(async () => {
  const rows = await api<Appointment[]>('/appointments');
  const plate = registrationNumber?.replace(/[\s-]/g, '').toUpperCase();
  return rows.filter(row => (!status || row.status === status) && (!plate || row.registrationNumber === plate));
}));

server.registerTool('list_vehicles', {
  title: 'Seznam vozil',
  description: 'Vrne vsa vozila strank z registrsko oznako, znamko, modelom, letnikom in VIN.',
  inputSchema: z.object({}),
  annotations: { readOnlyHint: true },
}, () => run(() => api<Vehicle[]>('/vehicles')));

server.registerResource('data-model', 'autocheck://data-model', {
  title: 'Podatkovni model AutoCheck',
  description: 'Opis tabel, polj, statusov in pravil (docs/03-podatkovni-model.md).',
  mimeType: 'text/markdown',
}, async uri => ({
  contents: [{ uri: uri.href, text: await readFile(new URL('../../docs/03-podatkovni-model.md', import.meta.url), 'utf8') }],
}));

await server.connect(new StdioServerTransport());