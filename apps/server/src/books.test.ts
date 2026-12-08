import { Book } from '@bookbinder/shared';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, loginCookie, type TestApp } from './test/helpers.js';

describe('books CRUD', () => {
  let t: TestApp;
  let cookie: string;
  beforeAll(async () => {
    t = await createTestApp();
    cookie = await loginCookie(t.app);
  });
  afterAll(async () => {
    await t.cleanup();
  });

  it('creates the sqlite database inside DATA_DIR', () => {
    expect(existsSync(join(t.dataDir, 'bookbinder.sqlite'))).toBe(true);
    expect(existsSync(join(t.dataDir, 'cache'))).toBe(true);
    expect(existsSync(join(t.dataDir, 'exports'))).toBe(true);
  });

  it('requires auth', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/books' })).statusCode).toBe(401);
  });

  it('round-trips create, list, get, update, delete', async () => {
    const empty = await t.app.inject({ method: 'GET', url: '/api/books', headers: { cookie } });
    expect(empty.json()).toEqual([]);

    const created = await t.app.inject({
      method: 'POST',
      url: '/api/books',
      headers: { cookie },
      payload: {
        title: 'Portugal 2026',
        formatId: 'square-8.5',
        themeId: 'warm-editorial',
        rules: { sources: [{ kind: 'favorites' }] },
      },
    });
    expect(created.statusCode).toBe(201);
    const book = Book.parse(created.json());
    expect(book.status).toBe('draft');
    expect(book.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(book.pages).toEqual([]);
    expect(book.rules?.targetPages).toBe(48);
    expect(book.createdAt).toBe(book.updatedAt);

    const list = await t.app.inject({ method: 'GET', url: '/api/books', headers: { cookie } });
    expect(list.json()).toEqual([
      expect.objectContaining({ id: book.id, title: 'Portugal 2026', status: 'draft', pageCount: 0 }),
    ]);

    const got = await t.app.inject({ method: 'GET', url: `/api/books/${book.id}`, headers: { cookie } });
    expect(got.statusCode).toBe(200);
    expect(got.json()).toEqual(created.json());

    const updatedBody: Book = {
      ...book,
      title: 'Portugal, May 2026',
      status: 'editing',
      pages: [{ id: 'p1', index: 0, templateId: 'OneUpFullBleed', slots: [{ slotId: 's1', assetId: 'a1' }] }],
      createdAt: '2000-01-01T00:00:00.000Z', // must be ignored
    };
    const updated = await t.app.inject({
      method: 'PUT',
      url: `/api/books/${book.id}`,
      headers: { cookie },
      payload: updatedBody,
    });
    expect(updated.statusCode).toBe(200);
    const after = Book.parse(updated.json());
    expect(after.title).toBe('Portugal, May 2026');
    expect(after.status).toBe('editing');
    expect(after.pages).toHaveLength(1);
    expect(after.createdAt).toBe(book.createdAt);
    expect(after.updatedAt >= book.updatedAt).toBe(true);

    const summary = (await t.app.inject({ method: 'GET', url: '/api/books', headers: { cookie } })).json();
    expect(summary[0]).toMatchObject({ title: 'Portugal, May 2026', status: 'editing', pageCount: 1 });

    const mismatch = await t.app.inject({
      method: 'PUT',
      url: `/api/books/${book.id}`,
      headers: { cookie },
      payload: { ...after, id: 'other' },
    });
    expect(mismatch.statusCode).toBe(400);

    // A save built on the copy from before the update is refused: the server's copy is newer.
    const stale = await t.app.inject({ method: 'PUT', url: `/api/books/${book.id}`, headers: { cookie }, payload: { ...updatedBody, title: 'From an old tab' } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: 'stale', updatedAt: after.updatedAt });
    expect(Book.parse((await t.app.inject({ method: 'GET', url: `/api/books/${book.id}`, headers: { cookie } })).json()).title).toBe('Portugal, May 2026');
    // The same edit on the current copy goes through.
    const fresh = await t.app.inject({ method: 'PUT', url: `/api/books/${book.id}`, headers: { cookie }, payload: { ...after, title: 'From the current tab' } });
    expect(fresh.statusCode).toBe(200);

    const invalid = await t.app.inject({
      method: 'PUT',
      url: `/api/books/${book.id}`,
      headers: { cookie },
      payload: { ...after, title: '' },
    });
    expect(invalid.statusCode).toBe(400);

    const del = await t.app.inject({ method: 'DELETE', url: `/api/books/${book.id}`, headers: { cookie } });
    expect(del.statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: `/api/books/${book.id}`, headers: { cookie } })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'DELETE', url: `/api/books/${book.id}`, headers: { cookie } })).statusCode).toBe(404);
  });

  it('rejects invalid create bodies', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/books', headers: { cookie }, payload: { title: '' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/formatId/);
  });
});

describe('year-in-review state (R1)', () => {
  let t: TestApp;
  let cookie: string;
  beforeAll(async () => {
    t = await createTestApp();
    cookie = await loginCookie(t.app);
  });
  afterAll(async () => {
    await t.cleanup();
  });

  const LIS = '2026-05-10_2026-05-14';
  const state = {
    home: { lat: 46.0, lon: 2.0, label: 'Springfield', country: 'France', days: 200, source: 'auto' },
    homeGrouping: 'season',
    trips: [{ id: LIS, start: '2026-05-10', end: '2026-05-14', title: 'Voyage à Lisbonne', country: 'Portugal' }],
    homeTitles: {},
  };

  async function create(extra: Record<string, unknown> = {}): Promise<Book> {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/books',
      headers: { cookie },
      payload: {
        title: 'Rétrospective 2026',
        formatId: 'square-8.5',
        themeId: 'warm-editorial',
        locale: 'fr',
        rules: {
          sources: [{ kind: 'retrospective', takenAfter: '2026-01-01T00:00:00.000Z', takenBefore: '2026-12-31T23:59:59.999Z', keyPersonIds: ['p1'] }],
          chapters: 'retrospective',
          targetPages: 96,
        },
        ...extra,
      },
    });
    expect(res.statusCode).toBe(201);
    return Book.parse(res.json());
  }

  it('a new book can start with a grouping (the wizard’s season/month choice)', async () => {
    const book = await create({ retrospective: { homeGrouping: 'month' } });
    expect(book.retrospective).toEqual({ homeGrouping: 'month', trips: [], homeTitles: {} });
  });

  it('PUT /retrospective stores the edited state and returns the book', async () => {
    const book = await create();
    const edited = { ...state, trips: [{ ...state.trips[0], title: 'Portugal en famille', titleSource: 'user', included: false, includedSource: 'user' }] };
    const res = await t.app.inject({ method: 'PUT', url: `/api/books/${book.id}/retrospective`, headers: { cookie }, payload: edited });
    expect(res.statusCode).toBe(200);
    const saved = Book.parse(res.json());
    expect(saved.retrospective?.trips[0]).toMatchObject({ title: 'Portugal en famille', titleSource: 'user', included: false });
    expect(saved.updatedAt >= book.updatedAt).toBe(true);
    const got = Book.parse((await t.app.inject({ method: 'GET', url: `/api/books/${book.id}`, headers: { cookie } })).json());
    expect(got.retrospective).toEqual(saved.retrospective);
  });

  it('PUT /retrospective refuses reversed dates, bad bodies and unknown books', async () => {
    const book = await create();
    const reversed = { ...state, trips: [{ ...state.trips[0], start: '2026-05-14', end: '2026-05-10' }] };
    const bad = await t.app.inject({ method: 'PUT', url: `/api/books/${book.id}/retrospective`, headers: { cookie }, payload: reversed });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().message).toMatch(/2026-05-14/);
    const garbage = await t.app.inject({ method: 'PUT', url: `/api/books/${book.id}/retrospective`, headers: { cookie }, payload: { trips: 'x' } });
    expect(garbage.statusCode).toBe(400);
    const missing = await t.app.inject({ method: 'PUT', url: '/api/books/nope/retrospective', headers: { cookie }, payload: state });
    expect(missing.statusCode).toBe(404);
  });

  it('a chapter renamed in the editor is written back to the state, so a new layout keeps it', async () => {
    const book = await create();
    const withState = Book.parse(
      (await t.app.inject({ method: 'PUT', url: `/api/books/${book.id}/retrospective`, headers: { cookie }, payload: state })).json(),
    );
    const laidOut = Book.parse(
      (
        await t.app.inject({
          method: 'PUT',
          url: `/api/books/${book.id}`,
          headers: { cookie },
          payload: { ...withState, chapters: [{ id: `trip_${LIS}`, title: 'Voyage à Lisbonne', startsAtPage: 3 }, { id: 'home_2026-summer', title: 'Été', startsAtPage: 9 }] },
        })
      ).json(),
    );
    const res = await t.app.inject({
      method: 'PUT',
      url: `/api/books/${book.id}`,
      headers: { cookie },
      payload: { ...laidOut, chapters: [{ id: `trip_${LIS}`, title: 'Lisbonne !', startsAtPage: 3 }, { id: 'home_2026-summer', title: 'Été à Springfield', startsAtPage: 9 }] },
    });
    expect(res.statusCode).toBe(200);
    const saved = Book.parse(res.json());
    expect(saved.retrospective?.trips[0]).toMatchObject({ title: 'Lisbonne !', titleSource: 'user' });
    expect(saved.retrospective?.homeTitles).toEqual({ 'home_2026-summer': 'Été à Springfield' });
  });
});
