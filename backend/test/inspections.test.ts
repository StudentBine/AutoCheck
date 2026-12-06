import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { profileStore } from '../src/profiles.js';
import type { Pool } from '../src/db.js';

const db = new PGlite();
const ids = { customer: '10000000-0000-4000-8000-000000000001', inspector: '10000000-0000-4000-8000-000000000002', other: '10000000-0000-4000-8000-000000000003', admin: '10000000-0000-4000-8000-000000000004' };
let tail = Promise.resolve();
const pool: Pool = { query: (sql, values) => db.query(sql, values), async connect() {
  const previous = tail; let release!: () => void; tail = new Promise<void>(resolve => { release = resolve; }); await previous;
  return { query: (sql, values) => db.query(sql, values), release };
} };
const app = createApp({ pool, profiles: profileStore(pool), verifyToken: async token => token in ids ? { id: ids[token as keyof typeof ids] } : null });
const auth = (token = 'inspector') => ({ Authorization: `Bearer ${token}` });
let appointment: string;
before(async () => {
  await db.exec('CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY); CREATE ROLE anon; CREATE ROLE authenticated;');
  for (const file of ['schema.sql', 'changes/01-vehicles-slots-appointments.sql', 'changes/02-inspections-checklist.sql', 'changes/03-defects.sql']) await db.exec(await readFile(new URL('../../database/' + file, import.meta.url), 'utf8'));
});
after(async () => { await db.close(); });
beforeEach(async () => {
  await db.exec('TRUNCATE defects, inspection_items, inspections, appointments, appointment_slots, vehicles, profiles, auth.users; UPDATE checklist_template_items SET is_active = true;');
  for (const [name, id] of Object.entries(ids)) {
    await db.query('INSERT INTO auth.users VALUES ($1)', [id]);
    await db.query('INSERT INTO profiles (id, name, role) VALUES ($1, $2, $3)', [id, name, name === 'other' ? 'INSPECTOR' : name.toUpperCase()]);
  }
  appointment = await book(-120, '1');
});
async function book(minutes: number, suffix: string) {
  const vehicle = (await db.query<{ id: string }>(`INSERT INTO vehicles (owner_id, registration_number, manufacturer, model, year, vin) VALUES ($1, $2, 'Renault', 'Clio', 2020, $3) RETURNING id`, [ids.customer, 'MB' + suffix, 'VF1AAAAA12345678' + suffix])).rows[0];
  const slot = (await db.query<{ id: string }>(`INSERT INTO appointment_slots (starts_at, ends_at) VALUES (now() + $1 * interval '1 minute', now() + ($1 + 30) * interval '1 minute') RETURNING id`, [minutes])).rows[0];
  return (await db.query<{ id: string }>('INSERT INTO appointments (slot_id, vehicle_id, customer_id) VALUES ($1, $2, $3) RETURNING id', [slot.id, vehicle.id, ids.customer])).rows[0].id;
}
async function start() { return (await request(app).post(`/api/appointments/${appointment}/start`).set(auth()).send({ inspectorId: ids.other }).expect(201)).body.id as string; }
test('US-07 lists only own open bookings, retains overdue slots and hides unfinished findings', async () => {
  const future = await book(120, '2');
  const foreign = await book(240, '3');
  await db.query('UPDATE appointments SET customer_id = $1 WHERE id = $2', [ids.admin, foreign]);
  const list = () => request(app).get('/api/appointments').set(auth('customer')).expect(200);
  const rows = (await list()).body;
  assert.deepEqual(rows.map((row: { id: string }) => row.id), [appointment, future]);
  assert.equal(rows[0].delayed, true); assert.equal(rows[1].delayed, false);
  await request(app).get(`/api/appointments/${foreign}`).set(auth('customer')).expect(404);
  await request(app).get('/api/appointments/not-a-uuid').set(auth('customer')).expect(400);
  const id = await start();
  const active = (await request(app).get(`/api/appointments/${appointment}`).set(auth('customer')).expect(200)).body;
  assert.equal(active.status, 'IN_PROGRESS'); assert.equal(active.delayed, false);
  assert.deepEqual(Object.keys(active).sort(), ['id','vehicleId','status','startsAt','endsAt','registrationNumber','manufacturer','model','delayed'].sort());
  await request(app).get(`/api/inspections/${id}`).set(auth('customer')).expect(404);
  await complete(id);
  assert.deepEqual((await list()).body.map((row: { id: string }) => row.id), [future]);
  await request(app).get(`/api/appointments/${appointment}`).set(auth('customer')).expect(404);
  await db.query('UPDATE vehicles SET owner_id = $1', [ids.admin]);
  assert.deepEqual((await list()).body, []);
});
test('US-07 customer cannot change status, cancel, reschedule or start a booking', async () => {
  for (const method of ['patch', 'put'] as const) {
    await request(app)[method](`/api/appointments/${appointment}`).set(auth('customer')).send({ status: 'COMPLETED', slotId: appointment }).expect(403);
  }
  // US-17 allows cancelling only before the slot starts; this booking is overdue, so it is refused and kept.
  await request(app).delete(`/api/appointments/${appointment}`).set(auth('customer')).expect(409);
  await request(app).post(`/api/appointments/${appointment}/start`).set(auth('customer')).expect(403);
  assert.equal((await db.query('SELECT status FROM appointments WHERE id = $1', [appointment])).rows[0].status, 'BOOKED');
});
test('US-17: cancel and start of one appointment exclude each other', async () => {
  const upcoming = await book(120, '2');
  const id = await start();
  await request(app).delete(`/api/appointments/${appointment}`).set(auth('customer')).expect(409);
  assert.equal((await db.query('SELECT status FROM appointments WHERE id = $1', [appointment])).rows[0].status, 'IN_PROGRESS');
  assert.equal((await db.query('SELECT id FROM inspections WHERE id = $1', [id])).rows.length, 1);
  await request(app).delete(`/api/appointments/${upcoming}`).set(auth('customer')).expect(204);
  await request(app).post(`/api/appointments/${upcoming}/start`).set(auth()).expect(404);
  assert.equal((await db.query('SELECT id FROM inspections')).rows.length, 1);
});
async function detail(id: string) { return (await request(app).get(`/api/inspections/${id}`).set(auth()).expect(200)).body; }
async function complete(id: string) {
  await db.query("UPDATE inspections SET completed_at = clock_timestamp(), final_result = 'PASSED' WHERE id = $1", [id]);
  await db.query("UPDATE appointments SET status = 'COMPLETED' WHERE id = $1", [appointment]);
}

test('US-08 schedule includes booked vehicle data and server-computed eligibility, without findings', async () => {
  const future = await book(120, '2');
  const result = await request(app).get('/api/appointments').set(auth()).expect(200);
  assert.equal(result.body.length, 2); assert.equal(result.body[0].canStart, true);
  assert.equal(result.body.find((row: { id: string }) => row.id === future).canStart, false);
  assert.equal(result.body[0].vin.length, 17); assert.equal(result.body[0].notes, undefined);
  await request(app).get(`/api/appointments/${appointment}`).set(auth()).expect(200);
  await request(app).get('/api/vehicles').set(auth()).expect(403);
});
test('US-08/09 role checks protect list, details, takeover and inspection endpoints', async () => {
  for (const role of ['customer', 'admin']) {
    await request(app).get('/api/appointments').set(auth(role)).expect(200);
    await request(app).post(`/api/appointments/${appointment}/start`).set(auth(role)).expect(403);
  }
  await request(app).get('/api/appointments').expect(401);
  await request(app).get('/api/appointments/10000000-0000-4000-8000-000000000099').set(auth()).expect(404);
});
test('US-09 starts late booking atomically, copies seven items and ignores forged inspector', async () => {
  const id = await start(); const data = await detail(id);
  assert.equal(data.status, 'IN_PROGRESS'); assert.equal(data.items.length, 7);
  assert.equal(data.finalResult, null); assert.equal(data.completedAt, null);
  assert.ok(data.items.every((item: { result: string }) => item.result === 'NOT_CHECKED'));
  assert.equal((await db.query('SELECT inspector_id FROM inspections WHERE id = $1', [id])).rows[0].inspector_id, ids.inspector);
  assert.ok(Date.parse(data.startedAt) > Date.parse(data.endsAt));
});
test('US-09 rejects future or repeated takeover without duplicate inspection/items', async () => {
  const future = await book(60, '2');
  await request(app).post(`/api/appointments/${future}/start`).set(auth()).expect(409);
  await start();
  await request(app).post(`/api/appointments/${appointment}/start`).set(auth()).expect(409);
  assert.equal((await db.query('SELECT * FROM inspections')).rows.length, 1);
  assert.equal((await db.query('SELECT * FROM inspection_items')).rows.length, 7);
});
test('US-08/09 active overtime blocks another claim and remains resumable only by its owner', async () => {
  const second = await book(-60, '2'); const id = await start();
  await request(app).post(`/api/appointments/${second}/start`).set(auth('other')).expect(409);
  const schedule = (await request(app).get('/api/appointments').set(auth('other')).expect(200)).body;
  assert.equal(schedule[0].overdue, true); assert.equal(schedule[0].isMine, false); assert.equal(schedule[1].canStart, false);
  await request(app).get(`/api/inspections/${id}`).set(auth('other')).expect(404);
  await detail(id);
});
test('US-09 empty template rolls back status, inspection and all copied rows', async () => {
  await db.exec('UPDATE checklist_template_items SET is_active = false');
  await request(app).post(`/api/appointments/${appointment}/start`).set(auth()).expect(409);
  assert.equal((await db.query('SELECT status FROM appointments WHERE id = $1', [appointment])).rows[0].status, 'BOOKED');
  assert.equal((await db.query('SELECT * FROM inspections')).rows.length, 0);
});
test('US-10 persists scores/notes, allows resetting and freezes copied template text', async () => {
  const id = await start(); const data = await detail(id); const item = data.items[0];
  for (const result of ['PASS', 'FAIL', 'NOT_CHECKED']) {
    await request(app).patch(`/api/inspections/${id}/items/${item.id}`).set(auth()).send({ result, notes: ' Opomba ', name: 'Forged' }).expect(200);
    assert.equal((await detail(id)).items[0].result, result);
  }
  await db.exec("UPDATE checklist_template_items SET name = 'Updated template' WHERE sort_order = 1");
  assert.equal((await detail(id)).items[0].name, item.name);
  await request(app).patch(`/api/inspections/${id}`).set(auth()).send({ notes: ' Splošna opomba ', finalResult: 'PASSED' }).expect(200);
  assert.equal((await detail(id)).notes, 'Splošna opomba'); assert.equal((await detail(id)).finalResult, null);
});
test('US-10 rejects invalid scores/notes and foreign item without changing saved data', async () => {
  const id = await start(); const item = (await detail(id)).items[0];
  for (const body of [{ result: 'BAD' }, { result: 'PASS', notes: 3 }, { result: 'PASS', notes: 'x'.repeat(2001) }]) {
    await request(app).patch(`/api/inspections/${id}/items/${item.id}`).set(auth()).send(body).expect(400);
  }
  await request(app).patch(`/api/inspections/${id}/items/10000000-0000-4000-8000-000000000099`).set(auth()).send({ result: 'PASS' }).expect(404);
  await request(app).patch(`/api/inspections/${id}/items/${item.id}`).set(auth('other')).send({ result: 'PASS' }).expect(404);
  await request(app).patch(`/api/inspections/${id}`).set(auth('customer')).send({ notes: 'bad' }).expect(403);
  assert.equal((await detail(id)).items[0].result, 'NOT_CHECKED');
});
test('US-08/10 completed own inspection is read-only; station becomes available again', async () => {
  const second = await book(-60, '2'); const id = await start(); const item = (await detail(id)).items[0]; await complete(id);
  assert.equal((await detail(id)).status, 'COMPLETED');
  await request(app).patch(`/api/inspections/${id}`).set(auth()).send({ notes: 'no' }).expect(409);
  await request(app).patch(`/api/inspections/${id}/items/${item.id}`).set(auth()).send({ result: 'PASS' }).expect(409);
  await request(app).post(`/api/appointments/${second}/start`).set(auth('other')).expect(201);
});
test('US-10 item belonging to another inspection returns 404', async () => {
  const second = await book(-60, '2'); const firstId = await start(); const firstItem = (await detail(firstId)).items[0]; await complete(firstId);
  const nextId = (await request(app).post(`/api/appointments/${second}/start`).set(auth()).expect(201)).body.id;
  await request(app).patch(`/api/inspections/${nextId}/items/${firstItem.id}`).set(auth()).send({ result: 'PASS' }).expect(404);
});
test('new tables block direct Supabase client access', async () => {
  await db.exec('GRANT USAGE ON SCHEMA public TO anon, authenticated');
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`SET ROLE ${role}`);
    try { for (const table of ['inspections', 'inspection_items', 'checklist_template_items', 'defects']) await assert.rejects(db.query(`SELECT * FROM ${table}`)); }
    finally { await db.exec('RESET ROLE'); }
  }
});

async function grade(id: string, result = 'PASS') { await db.query('UPDATE inspection_items SET result = $2 WHERE inspection_id = $1', [id, result]); }
test('checklist saves all scores, multiple defects and notes together; retry does not duplicate defects', async () => {
  const id = await start(); const current = await detail(id);
  const body = { notes: ' General ', items: current.items.map((item: { id: string }, index: number) => ({ id: item.id, notes: ' Item ', result: index ? 'PASS' : 'FAIL', defects: index ? [] : [{ description: ' Minor ', severity: 'MINOR' }, { description: ' Major ', severity: 'MAJOR' }] })) };
  for (let n = 0; n < 2; n++) await request(app).put(`/api/inspections/${id}/checklist`).set(auth()).send(body).expect(200);
  const saved = await detail(id); assert.equal(saved.notes, 'General'); assert.equal(saved.items[0].notes, 'Item'); assert.equal(saved.items[0].defects.length, 2);
  assert.equal((await db.query('SELECT * FROM defects')).rows.length, 2);
  body.items[0].result = 'PASS'; body.items[0].defects = [];
  await request(app).put(`/api/inspections/${id}/checklist`).set(auth()).send(body).expect(200);
  assert.equal((await db.query('SELECT * FROM defects')).rows.length, 0);
});
test('invalid or foreign checklist leaves all saved data intact', async () => {
  const id = await start(); const before = await detail(id);
  const items = before.items.map((item: { id: string }) => ({ id: item.id, result: 'PASS', notes: null, defects: [] }));
  for (const invalid of [items.slice(1), [...items.slice(1), items[1]], [...items.slice(0, -1), { ...items[0], id: '10000000-0000-4000-8000-000000000099' }], [...items.slice(0, -1), { ...items.at(-1), result: 'FAIL' }], [...items.slice(0, -1), { ...items.at(-1), result: 'FAIL', defects: [{ description: ' ', severity: 'MINOR' }] }], [...items.slice(0, -1), { ...items.at(-1), result: 'FAIL', defects: [{ description: 'Bad', severity: 'OTHER' }] }]]) {
    await request(app).put(`/api/inspections/${id}/checklist`).set(auth()).send({ notes: 'Do not save', items: invalid }).expect(400);
    assert.deepEqual(await detail(id), before);
  }
});
test('checklist respects roles, inspector ownership and completed immutability', async () => {
  const id = await start(); const current = await detail(id); const body = { notes: null, items: current.items.map((item: { id: string }) => ({ id: item.id, result: 'PASS', defects: [] })) };
  for (const role of ['customer', 'admin', 'other']) await request(app).put(`/api/inspections/${id}/checklist`).set(auth(role)).send(body).expect(role === 'other' ? 404 : 403);
  await request(app).put(`/api/inspections/${id}/checklist`).send(body).expect(401);
  await request(app).put(`/api/inspections/${id}/checklist`).set(auth()).send(body).expect(200);
  await request(app).post(`/api/inspections/${id}/complete`).set(auth()).expect(200);
  await request(app).put(`/api/inspections/${id}/checklist`).set(auth()).send(body).expect(409);
});
test('inspection can finish before the end of its thirty-minute slot', async () => {
  appointment = await book(-1, '2'); const id = await start(); const current = await detail(id);
  assert.ok(Date.parse(current.endsAt) > Date.now());
  await request(app).put(`/api/inspections/${id}/checklist`).set(auth()).send({ notes: null, items: current.items.map((item: { id: string }) => ({ id: item.id, result: 'PASS', defects: [] })) }).expect(200);
  const result = await request(app).post(`/api/inspections/${id}/complete`).set(auth()).expect(200);
  assert.equal(result.body.finalResult, 'PASSED'); assert.ok(Date.parse(result.body.completedAt) < Date.parse(current.endsAt));
});
test('combined checklist accepts existing long notes without the old per-request size limit', async () => {
  const id = await start(); const current = await detail(id);
  const body = { notes: 'č'.repeat(2000), items: current.items.map((item: { id: string }) => ({ id: item.id, result: 'PASS', notes: 'ž'.repeat(2000), defects: [] })) };
  const result = await request(app).put(`/api/inspections/${id}/checklist`).set(auth()).send(body).expect(200);
  assert.equal(result.body.items[0].notes.length, 2000); assert.equal(result.body.notes.length, 2000);
});
async function addDefect(id: string, itemId: string, severity = 'MINOR') {
  return (await request(app).post(`/api/inspections/${id}/items/${itemId}/defects`).set(auth()).send({ description: ' Zavorna napaka ', severity }).expect(201)).body;
}
test('US-11 creates multiple defects, edits severity and deletes without changing score', async () => {
  const id = await start(); const item = (await detail(id)).items[0];
  await request(app).post(`/api/inspections/${id}/items/${item.id}/defects`).set(auth()).send({ description: 'Test', severity: 'MINOR' }).expect(409);
  await grade(id, 'FAIL');
  const a = await addDefect(id, item.id); const b = await addDefect(id, item.id, 'MAJOR');
  await request(app).patch(`/api/inspections/${id}/defects/${a.id}`).set(auth()).send({ description: 'Popravek', severity: 'MAJOR' }).expect(200);
  assert.equal((await detail(id)).items[0].defects.length, 2);
  for (const defect of [a,b]) await request(app).delete(`/api/inspections/${id}/defects/${defect.id}`).set(auth()).expect(200);
  assert.equal((await detail(id)).items[0].result, 'FAIL'); assert.equal((await detail(id)).items[0].defects.length, 0);
});
test('US-11 validates fields and rejects other roles, inspectors and foreign item IDs', async () => {
  const id = await start(); const item = (await detail(id)).items[0]; await grade(id, 'FAIL');
  for (const body of [{ description: ' ', severity: 'MINOR' }, { description: 'a', severity: 'OTHER' }, { description: 'a' }]) {
    await request(app).post(`/api/inspections/${id}/items/${item.id}/defects`).set(auth()).send(body).expect(400);
  }
  const defect = await addDefect(id, item.id);
  for (const role of ['other', 'customer', 'admin']) {
    await request(app).patch(`/api/inspections/${id}/defects/${defect.id}`).set(auth(role)).send({ description: 'bad', severity: 'MAJOR' }).expect(role === 'other' ? 404 : 403);
    await request(app).delete(`/api/inspections/${id}/defects/${defect.id}`).set(auth(role)).expect(role === 'other' ? 404 : 403);
  }
  await request(app).post(`/api/inspections/${id}/items/10000000-0000-4000-8000-000000000099/defects`).set(auth()).send({ description: 'test', severity: 'MINOR' }).expect(404);
});
for (const [severities, expected] of [[[], 'PASSED'], [['MINOR','MINOR'], 'REINSPECTION_REQUIRED'], [['MINOR','MAJOR'], 'FAILED']] as const) {
  test(`US-12 computes ${expected}, records completion and freezes all mutations`, async () => {
    const id = await start(); await grade(id); const item = (await detail(id)).items[0];
    if (severities.length) await db.query("UPDATE inspection_items SET result = 'FAIL' WHERE id = $1", [item.id]);
    const defects = []; for (const severity of severities) defects.push(await addDefect(id, item.id, severity));
    const result = await request(app).post(`/api/inspections/${id}/complete`).set(auth()).send({ finalResult: 'FORGED' }).expect(200);
    assert.equal(result.body.finalResult, expected); assert.equal(result.body.status, 'COMPLETED'); assert.ok(result.body.completedAt);
    assert.equal((await detail(id)).finalResult, expected);
    await request(app).post(`/api/inspections/${id}/complete`).set(auth()).expect(409);
    await request(app).patch(`/api/inspections/${id}/items/${item.id}`).set(auth()).send({ result: 'FAIL' }).expect(409);
    await request(app).post(`/api/inspections/${id}/items/${item.id}/defects`).set(auth()).send({ description: 'bad', severity: 'MAJOR' }).expect(409);
    for (const d of defects) {
      await request(app).delete(`/api/inspections/${id}/defects/${d.id}`).set(auth()).expect(409);
      await request(app).patch(`/api/inspections/${id}/defects/${d.id}`).set(auth()).send({ description: 'bad', severity: 'MINOR' }).expect(409);
    }
    assert.equal((await db.query("SELECT * FROM appointments WHERE status = 'IN_PROGRESS'")).rows.length, 0);
  });
}
test('US-12 prioritizes incomplete or inconsistent items over even a MAJOR defect', async () => {
  const id = await start(); const items = (await detail(id)).items;
  await db.query("UPDATE inspection_items SET result = 'FAIL' WHERE id = $1", [items[0].id]);
  await addDefect(id, items[0].id, 'MAJOR');
  await request(app).post(`/api/inspections/${id}/complete`).set(auth()).expect(409); // NOT_CHECKED
  await grade(id); // PASS with defect
  await request(app).post(`/api/inspections/${id}/complete`).set(auth()).expect(409);
  await db.query("UPDATE inspection_items SET result = 'FAIL' WHERE id = ANY($1::uuid[])", [[items[0].id, items[1].id]]);
  await request(app).post(`/api/inspections/${id}/complete`).set(auth()).expect(409); // FAIL without defect
  const current = await detail(id); assert.equal(current.status, 'IN_PROGRESS'); assert.equal(current.finalResult, null); assert.equal(current.completedAt, null);
  for (const role of ['other','admin','customer']) await request(app).post(`/api/inspections/${id}/complete`).set(auth(role)).expect(role === 'other' ? 404 : 403);
});
test('US-13/14 history excludes active inspections; own completed detail includes findings, inspector and times', async () => {
  const id = await start(); const vehicleId = (await db.query('SELECT vehicle_id FROM appointments WHERE id = $1', [appointment])).rows[0].vehicle_id;
  const list = () => request(app).get(`/api/vehicles/${vehicleId}/inspections`).set(auth('customer')).expect(200);
  assert.deepEqual((await list()).body, []);
  await request(app).get(`/api/inspections/${id}`).set(auth('customer')).expect(404);
  await grade(id); await request(app).post(`/api/inspections/${id}/complete`).set(auth()).expect(200);
  assert.equal((await list()).body.length, 1);
  const data = (await request(app).get(`/api/inspections/${id}`).set(auth('customer')).expect(200)).body;
  assert.equal(data.items.length, 7); assert.equal(data.inspectorName, 'inspector'); assert.equal(data.status, 'COMPLETED'); assert.ok(data.startedAt && data.completedAt);
  assert.ok(data.items.every((i: { defects: unknown[] }) => i.defects.length === 0));
  await db.query('UPDATE vehicles SET owner_id = $1 WHERE id = $2', [ids.admin, vehicleId]);
  await request(app).get(`/api/vehicles/${vehicleId}/inspections`).set(auth('customer')).expect(404);
  await request(app).get(`/api/inspections/${id}`).set(auth('customer')).expect(404);
});
test('US-15 admin reads appointments and active/completed findings but cannot change them', async () => {
  const before = (await request(app).get(`/api/appointments/${appointment}`).set(auth('admin')).expect(200)).body; assert.equal(before.inspectionId, null);
  const id = await start(); await grade(id, 'FAIL'); const item = (await detail(id)).items[0]; await addDefect(id, item.id);
  const data = (await request(app).get(`/api/inspections/${id}`).set(auth('admin')).expect(200)).body;
  assert.equal(data.finalResult, null); assert.equal(data.items[0].defects.length, 1);
  assert.equal((await request(app).get('/api/inspections').set(auth('admin')).expect(200)).body.length, 1);
  await request(app).patch(`/api/inspections/${id}/items/${item.id}`).set(auth('admin')).send({ result: 'PASS' }).expect(403);
  await request(app).patch(`/api/inspections/${id}`).set(auth('admin')).send({ notes: 'bad' }).expect(403);
  await request(app).get('/api/inspections').set(auth('customer')).expect(403);
});
