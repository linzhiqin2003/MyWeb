import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { computeSpreadSlots, computeFanCards, PLAYABLE_RADIUS, CARD_REST_Y } from './spreadLayout.js';
import { moveInAtelier, motionDelta, ROOM_WALK_RADIUS, TABLE_EXCLUSION_RADIUS } from './navigation.js';

const fallback = JSON.parse(
  fs.readFileSync(new URL('../../data/tarotFallback.json', import.meta.url), 'utf8'),
);

test('all 12 spreads fit inside circular velvet playable bounds on desktop and mobile', () => {
  assert.equal(fallback.spreads.length, 12);
  for (const spread of fallback.spreads) {
    for (const isPortrait of [false, true]) {
      const slots = computeSpreadSlots(spread, { isPortrait });
      assert.equal(slots.length, spread.card_count, `${spread.name} slot count`);
      for (const slot of slots) {
        const dist = Math.hypot(slot.x, slot.z);
        assert.ok(
          dist <= PLAYABLE_RADIUS + 1e-6,
          `${spread.name} portrait=${isPortrait} slot ${slot.index} exceeded table radius: ${dist}`,
        );
        assert.ok(slot.y >= CARD_REST_Y, 'slot rests on or above velvet surface');
      }
    }
  }
});

test('celtic cross overlay card is rotated 90 degrees and elevated cleanly above card 0', () => {
  const celtic = fallback.spreads.find((s) => s.name === 'celtic_cross');
  const slots = computeSpreadSlots(celtic, { isPortrait: false });
  assert.equal(slots.length, 10);
  assert.equal(slots[1].overlay, true);
  assert.ok(Math.abs(Math.abs(slots[1].rotY) - Math.PI / 2) < 1e-6);
  assert.ok(slots[1].y - slots[0].y >= 0.012, 'overlay card must clear base card without z-fighting');
});

test('desktop and mobile card fans stay symmetric and non-NaN', () => {
  for (const isPortrait of [false, true]) {
    const count = isPortrait ? 15 : 22;
    const fan = computeFanCards(count, { isPortrait });
    assert.equal(fan.length, count);
    assert.ok(Math.abs(fan[0].x + fan[fan.length - 1].x) < 1e-6, 'fan should be symmetric around X=0');
    for (const item of fan) {
      assert.ok(Number.isFinite(item.x) && Number.isFinite(item.y) && Number.isFinite(item.z));
    }
  }
});

test('atelier navigation blocks tunneling through central table and outer walls', () => {
  // Attempt giant jump straight through center table
  const afterTable = moveInAtelier({ x: 0, z: 2.2 }, 0, -4.0);
  assert.ok(Math.hypot(afterTable.x, afterTable.z) >= TABLE_EXCLUSION_RADIUS - 1e-3);

  // Attempt giant jump past octagonal wall
  const afterWall = moveInAtelier({ x: 0, z: 2.2 }, 10, 10);
  assert.ok(Math.hypot(afterWall.x, afterWall.z) <= ROOM_WALK_RADIUS + 1e-6);

  // Forward at yaw = 0 moves along -Z
  const step = motionDelta(0, 1, 0, 1.0);
  assert.ok(Math.abs(step.x) < 1e-6);
  assert.ok(Math.abs(step.z + 1.0) < 1e-6);
});
