import assert from 'node:assert/strict';
import test from 'node:test';
import { DraftSyncController } from '../services/localDraft.ts';
import {
  addOutlineItem,
  countVietnameseWords,
  deleteOutlineItem,
  moveOutlineItem,
  parseOutlineSections,
  replaceDraftParagraph,
  splitDraftParagraphs,
} from './draftUtils.ts';

test('outline parsing, reordering, adding, and deleting preserve numbering cleanly', () => {
  const raw =
    'Tiêu đề đề xuất: Lễ tuyên hứa\n\n1. Mở đầu sự kiện\n\n2. Diễn biến chính\n\n3. Kết thúc';
  const parsed = parseOutlineSections(raw);
  assert.equal(parsed.preambleLines.length, 1);
  assert.equal(parsed.items.length, 3);

  const moved = moveOutlineItem(raw, 1, -1);
  const movedParsed = parseOutlineSections(moved);
  assert.deepEqual(movedParsed.items, [
    'Diễn biến chính',
    'Mở đầu sự kiện',
    'Kết thúc',
  ]);

  const deleted = deleteOutlineItem(moved, 0);
  assert.equal(parseOutlineSections(deleted).items.length, 2);

  const added = addOutlineItem(deleted, 'Ghi nhận của phụ huynh');
  assert.equal(parseOutlineSections(added).items.length, 3);
});

test('splitDraftParagraphs and replaceDraftParagraph handle section rewrites accurately', () => {
  const draft = 'Đoạn mở đầu.\n\nĐoạn giữa cần sửa.\n\nĐoạn kết.';
  const parts = splitDraftParagraphs(draft);
  assert.deepEqual(parts, ['Đoạn mở đầu.', 'Đoạn giữa cần sửa.', 'Đoạn kết.']);

  const updated = replaceDraftParagraph(draft, 1, 'Đoạn giữa mới tinh.');
  assert.equal(updated, 'Đoạn mở đầu.\n\nĐoạn giữa mới tinh.\n\nĐoạn kết.');
  assert.equal(countVietnameseWords('Sáng Chủ nhật trời trong'), 5);
});

test('simulated full article lifecycle with DraftSyncController stays far below 300 Firestore writes', async () => {
  let simulatedFirestoreWrites = 0;
  const controller = new DraftSyncController<{ stage: string; text: string }>(
    'cnt_sim',
    async () => {
      simulatedFirestoreWrites += 1;
    }
  );

  // Rapid typing in idea (20 keystroke bursts) -> collapsed by 2.5s debounce into 1 flush
  for (let i = 0; i < 20; i += 1) {
    controller.scheduleSave({ stage: 'idea', text: `idea_${i}` });
  }
  await controller.flush();

  // Outline generation + 2 item reorders -> 1 flush
  controller.scheduleSave({ stage: 'outline', text: '1. A\n2. B' });
  controller.scheduleSave({ stage: 'outline', text: '1. B\n2. A' });
  await controller.flush();

  // Draft generation + 10 editing bursts + 1 section rewrite + finalize -> ~3 flushes
  for (let i = 0; i < 10; i += 1) {
    controller.scheduleSave({ stage: 'draft', text: `draft_v${i}` });
  }
  await controller.flush();

  controller.scheduleSave({ stage: 'draft', text: 'draft_section_rewritten' });
  await controller.flush();

  controller.scheduleSave({ stage: 'final', text: 'draft_section_rewritten' });
  await controller.flush();

  controller.dispose();

  assert.ok(simulatedFirestoreWrites <= 10);
  assert.equal(simulatedFirestoreWrites, 5);
});
