import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEALS, MEAL_ICON, MEAL_REELS, mealFits, mealKey, mergeMeals, mealRound } from '../meals.js';
import { reset, setup, post, get, GUEST } from './helpers.mjs';
import { mealArt } from '../meal-art.js';
import { readFile } from 'node:fs/promises';

test('기본 메뉴마다 대표 그림이 있고, 직접 추가한 음식은 종류에 맞춰 보여요', async () => {
  const used = new Set();
  for (const [name] of MEALS) {
    const { sheet, cell } = mealArt(name);
    assert.ok([1, 2, 3, 4].includes(sheet) && Number.isInteger(cell) && cell >= 0 && cell < 36, name);
    assert.notDeepEqual({ sheet, cell }, mealArt(''), name);
    used.add(sheet + ':' + cell);
  }
  assert.equal(used.size, 143);
  assert.deepEqual(mealArt('하가우'), { sheet: 1, cell: 0 });
  assert.deepEqual(mealArt('우리집샐러드', '샐러드'), mealArt('시저샐러드'));
  for (const sheet of [1, 2, 3, 4]) {
    const image = await readFile(new URL(`../meal-${sheet}.webp`, import.meta.url));
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
  }
});

test('기본 메뉴 이름은 겹치지 않고, 모든 태그에 아이콘과 메뉴가 있어요', () => {
  assert.ok(MEALS.length >= 450);
  assert.equal(new Set(MEALS.map(m => mealKey(m[0]))).size, MEALS.length);
  for (const [name, kinds, lands, spicy] of MEALS) {
    assert.ok(name.trim() && name.length <= 20, name);
    assert.ok([0, 1].includes(spicy), name);
    for (const [i, tags] of [kinds, lands].entries()) {
      for (const tag of tags.split(' ')) assert.ok(MEAL_REELS[i].includes(tag), name + ' ' + tag);
    }
  }
  for (const [i, tags] of MEAL_REELS.entries()) for (const tag of tags) {
    const locks = [null, null, null];
    locks[i] = tag;
    assert.ok(MEAL_ICON[tag] && MEALS.some(m => mealFits(m, ...locks)), tag);
  }
});

test('아무거나로 돌려도 모든 기본 메뉴가 핀볼 후보에 들어갈 수 있어요', () => {
  // 태그 선택은 첫 값으로 고정하고, 조합을 정할 메뉴와 첫 번째 칸에 올 메뉴를 차례대로 지정해요.
  const groups = new Map();
  for (const [i, m] of MEALS.entries()) {
    const key = [m[1].split(' ')[0], m[2].split(' ')[0], m[3]].join('/');
    const pos = groups.get(key) || 0;
    groups.set(key, pos + 1);
    let first = false;
    const round = mealRound(MEALS, [], n => {
      if (n === MEALS.length) { first = true; return i; }
      if (first) { first = false; return pos; }
      return 0;
    });
    assert.equal(round.cands[0], m[0]);
  }
});

test('종류·나라·맵기를 잠근 모든 조합에서 후보는 조건에 맞고 중복 없이 최대 다섯 개예요', () => {
  for (const k of MEAL_REELS[0]) for (const c of MEAL_REELS[1]) for (const s of MEAL_REELS[2]) {
    const locks = [k, c, s];
    const names = MEALS.filter(m => mealFits(m, ...locks)).map(m => m[0]);
    const round = mealRound(MEALS, locks, n => n - 1);
    if (!names.length) { assert.equal(round, null); continue; }
    assert.deepEqual(round.reels, locks);
    assert.equal(round.cands.length, Math.min(names.length, 5));
    assert.equal(new Set(round.cands).size, round.cands.length);
    assert.ok(round.cands.every(name => names.includes(name)));
  }
});

test('예전에 친구가 추가한 메뉴와 겹칠 때 태그와 작성자를 유지하고 한 번만 세요', () => {
  const custom = { n: '전복 죽', k: '밥', c: '한식', s: 0, by: '친구' };
  const ms = mergeMeals([custom]);
  assert.equal(ms.length, MEALS.length);
  const m = ms.find(x => x[0] === custom.n);
  assert.ok(mealFits(m, '죽') && mealFits(m, '밥'));
  assert.equal(m[4].by, custom.by);
});

test('새 태그로 메뉴를 추가하고 후보가 하나인 방에서도 돌려요', async () => {
  reset();
  const room = await setup();
  const add = { action: 'addMeal', name: '테스트샐러드', kinds: ['샐러드', '면'], lands: ['멕시코'], spicy: true };
  assert.equal((await post(add, GUEST)).body.error, 'need_nick');
  assert.equal((await post(add)).status, 200);
  assert.equal((await post({ ...add, name: '테스트 샐러드' })).body.error, 'meal_dup');
  assert.equal((await post({ ...add, name: '타코 샐러드' })).body.error, 'meal_dup');
  const [saved] = (await get()).body.meals;
  assert.deepEqual([saved.k, saved.c, saved.s], ['샐러드 면', '멕시코', 1]);
  const spin = { action: 'spinMeal', room, reels: ['샐러드', '멕시코', '매운 거'], cands: [add.name] };
  assert.equal((await post(spin)).body.room.meal.menu, add.name);
  assert.equal((await post({ ...spin, cands: [] })).status, 400);
});
