import { describe, expect, it } from 'vitest';

import {
  buildAppleReminderContent,
  planAppleReminderChanges,
  readReminderId,
  type AppleItem,
  type AppleReminderChange,
  type SyncRecord,
} from '@/domain/appleReminderPlan';

const NINE = { hour: 9, minute: 0 };
const ID = '0b0e8a52-6d0f-4c57-9a55-3f1f6f0c1a11';

const record = (overrides: Partial<SyncRecord> = {}): SyncRecord => ({
  reminderId: ID,
  reminderDate: '2027-04-01',
  status: 'pending',
  changedAt: '2026-12-27T10:00:00.000Z',
  serviceId: 's',
  serviceType: 'winter_tires',
  serviceDate: '2026-12-27',
  vehicleId: 'v',
  plate: '34ABC123',
  customerId: 'c',
  customerName: 'Ahmet Yılmaz',
  phone: '+905321234567',
  deleted: false,
  appleReminderId: null,
  appleSyncKey: null,
  ...overrides,
});

const plan = (records: SyncRecord[], items: AppleItem[]) =>
  planAppleReminderChanges(records, items, NINE);

/** Applies a plan the way the phone does, so a second run can be checked. */
function apply(records: SyncRecord[], items: AppleItem[], changes: AppleReminderChange[]) {
  let nextId = items.length;
  let currentItems = [...items];
  const currentRecords = records.map((r) => ({ ...r }));
  for (const change of changes) {
    if (change.kind === 'delete') {
      currentItems = currentItems.filter((item) => item.id !== change.itemId);
      continue;
    }
    const target = currentRecords.find((r) => r.reminderId === change.reminderId);
    if (!target) throw new Error('unknown record');
    let itemId: string;
    if (change.kind === 'create') {
      itemId = `apple-${(nextId += 1)}`;
      const { notes, completed } = change.content;
      currentItems.push({ id: itemId, notes, completed });
    } else {
      itemId = change.itemId;
      if (change.kind === 'update') {
        const { notes, completed } = change.content;
        currentItems = currentItems.map((item) =>
          item.id === itemId ? { id: itemId, notes, completed } : item,
        );
      }
    }
    target.appleReminderId = itemId;
    target.appleSyncKey = change.syncKey;
  }
  return { records: currentRecords, items: currentItems };
}

describe('planAppleReminderChanges', () => {
  it('writes name, phone, plate, service and our id into the reminder', () => {
    const content = buildAppleReminderContent(record(), NINE);
    expect(content.title).toBe('Ahmet Yılmaz · 34 ABC 123');
    expect(content.notes).toContain('yazlık lastik değişimi');
    expect(content.notes).toContain('0532 123 45 67');
    expect(readReminderId(content.notes)).toBe(ID);
    expect(content.dueAt).toEqual(new Date(2027, 3, 1, 9, 0));
  });

  it('creates once and has nothing to do on the second run', () => {
    const changes = plan([record()], []);
    expect(changes.map((c) => c.kind)).toEqual(['create']);
    const state = apply([record()], [], changes);
    expect(plan(state.records, state.items)).toEqual([]);
  });

  it('updates after postponing and completes when the reminder is closed', () => {
    const state = apply([record()], [], plan([record()], []));
    const postponed = { ...state.records[0], reminderDate: '2027-04-08' };
    const [update] = plan([postponed], state.items);
    expect(update).toMatchObject({
      kind: 'update',
      content: { completed: false, dueAt: new Date(2027, 3, 8, 9, 0) },
    });

    for (const status of ['called', 'came', 'not_interested'] as const) {
      const [close] = plan([{ ...state.records[0], status }], state.items);
      expect(close).toMatchObject({ kind: 'update', content: { completed: true } });
    }
  });

  it('removes the item of a deleted reminder', () => {
    const state = apply([record()], [], plan([record()], []));
    expect(plan([{ ...state.records[0], deleted: true }], state.items)).toEqual([
      { kind: 'delete', itemId: state.items[0].id },
    ]);
    expect(plan([record({ deleted: true })], [])).toEqual([]);
  });

  it('adopts the iCloud copy after a restore instead of creating a second one', () => {
    const old = apply([record()], [], plan([record()], []));
    const onNewPhone = [{ ...old.items[0], id: 'new-phone-id' }];
    const changes = plan(old.records, onNewPhone);
    expect(changes).toMatchObject([{ kind: 'link', reminderId: ID, itemId: 'new-phone-id' }]);
    const state = apply(old.records, onNewPhone, changes);
    expect(state.items).toHaveLength(1);
    expect(plan(state.records, state.items)).toEqual([]);
  });

  it('removes a duplicate that arrives from iCloud later', () => {
    const state = apply([record()], [], plan([record()], []));
    const items = [{ ...state.items[0], id: 'late-copy' }, ...state.items];
    expect(plan(state.records, items)).toEqual([{ kind: 'delete', itemId: 'late-copy' }]);
  });

  it('leaves unknown items alone, so an empty new phone does not wipe iCloud', () => {
    const old = apply([record()], [], plan([record()], []));
    const own = { id: 'own', notes: 'Süt al', completed: false };
    expect(plan([], [...old.items, own])).toEqual([]);
  });

  it('keeps the edits the owner makes in Apple Reminders', () => {
    const state = apply([record()], [], plan([record()], []));
    expect(plan(state.records, [{ ...state.items[0], completed: true }])).toEqual([]);
    const withoutId = [{ ...state.items[0], notes: 'Kendi notum' }];
    expect(plan(state.records, withoutId)).toEqual([]);
  });

  it('does not create items for reminders that are already closed', () => {
    expect(plan([record({ status: 'came' })], [])).toEqual([]);
  });
});
