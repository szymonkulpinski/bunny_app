import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearTrophies, listTrophies, saveTrophy } from './gallery';

describe('gallery', () => {
  beforeEach(async () => {
    await clearTrophies();
  });

  it('saves and lists trophies in insertion order', async () => {
    await saveTrophy({ ts: 100, points: 150, blob: new Blob(['a'], { type: 'image/jpeg' }) });
    await saveTrophy({ ts: 200, points: 100, blob: new Blob(['b'], { type: 'image/jpeg' }) });
    const all = await listTrophies();
    expect(all).toHaveLength(2);
    expect(all[0].points).toBe(150);
    expect(all[1].ts).toBe(200);
    expect(all[0].id).toBeDefined();
  });

  it('persists across separate calls (new connection each time)', async () => {
    await saveTrophy({ ts: 1, points: 100, blob: new Blob(['x']) });
    expect(await listTrophies()).toHaveLength(1);
  });

  it('clearTrophies empties the store', async () => {
    await saveTrophy({ ts: 1, points: 100, blob: new Blob(['x']) });
    await clearTrophies();
    expect(await listTrophies()).toHaveLength(0);
  });
});
