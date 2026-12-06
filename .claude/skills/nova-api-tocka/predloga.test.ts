// Predloga za nov backend test. Kopiraj v backend/test/<podrocje>.test.ts
// in jo dodaj v skripti "test" in "test:coverage" v backend/package.json.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { profileStore } from '../src/profiles.js';
import type { Pool } from '../src/db.js';

// Testni uporabniki: žeton v glavi Authorization je kar ime ključa
const ids = {
  customer: '10000000-0000-4000-8000-000000000001',
  other: '10000000-0000-4000-8000-000000000002',
  inspector: '10000000-0000-4000-8000-000000000003',
  admin: '10000000-0000-4000-8000-000000000004',
};

// Baza v pomnilniku (PGlite) namesto Supabase
const db = new PGlite();
let tail = Promise.resolve();
const pool: Pool = {
  query: (sql, values) => db.query(sql, values),
  async connect() {
    // PGlite ima eno povezavo, zato transakcije čakajo v vrsti
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>(resolve => { release = resolve; });
    await previous;
    return { query: (sql, values) => db.query(sql, values), release };
  },
};
const app = createApp({ pool, profiles: profileStore(pool), verifyToken: async token => token in ids ? { id: ids[token as keyof typeof ids] } : null });
const as = (user: keyof typeof ids) => ({ Authorization: `Bearer ${user}` });

before(async () => {
  await db.exec('CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY); CREATE ROLE anon; CREATE ROLE authenticated;');
  // Shema in vse spremembe po vrsti (dodaj novo datoteko iz database/changes/, če obstaja)
  for (const file of ['schema.sql', 'changes/01-vehicles-slots-appointments.sql', 'changes/02-inspections-checklist.sql', 'changes/03-defects.sql']) {
    await db.exec(await readFile(new URL(`../../database/${file}`, import.meta.url), 'utf8'));
  }
});
after(async () => { await db.close(); });
beforeEach(async () => {
  await db.exec('TRUNCATE defects, inspection_items, inspections, appointments, appointment_slots, vehicles, profiles, auth.users;');
  for (const [name, id] of Object.entries(ids)) {
    await db.query('INSERT INTO auth.users VALUES ($1)', [id]);
    await db.query('INSERT INTO profiles (id, name, role) VALUES ($1, $2, $3)', [id, name, name === 'other' ? 'CUSTOMER' : name.toUpperCase()]);
  }
});

test('US-XX: kriterij 1 – uspešen primer', async () => {
  const response = await request(app).get('/api/vehicles').set(as('customer')).expect(200);
  assert.deepEqual(response.body, []);
});

test('US-XX: brez prijave vrne 401, napačna vloga 403', async () => {
  await request(app).get('/api/vehicles').expect(401);
  await request(app).get('/api/vehicles').set(as('inspector')).expect(403);
});