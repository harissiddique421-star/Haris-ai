import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OUTFITS, outfitModelUrl, parseOutfitCommand } from '../shared/character/outfits';

test('outfit asked by voice or text in Roman Urdu and English', () => {
  assert.equal(parseOutfitCommand('school dress pehno'), 'school');
  assert.equal(parseOutfitCommand('Haris, casual kapre pehen lo'), 'casual');
  assert.equal(parseOutfitCommand('desi wala dress lagao'), 'traditional');
  assert.equal(parseOutfitCommand('put on the elegant gown'), 'elegant');
  assert.equal(parseOutfitCommand('combat style karo'), 'combat');
  assert.equal(parseOutfitCommand('pajama pehen lo'), 'relaxed');
  assert.equal(parseOutfitCommand('Casual'), 'casual');
  assert.equal(parseOutfitCommand('school uniform'), 'school');
});

test('ordinary talk never changes her clothes', () => {
  assert.equal(parseOutfitCommand('aaj school jana hai'), null);
  assert.equal(parseOutfitCommand('mera school kaisa tha?'), null);
  assert.equal(parseOutfitCommand('kya haal hai'), null);
  assert.equal(parseOutfitCommand(''), null);
  assert.equal(parseOutfitCommand('casual?'), null);
});

test('every outfit has a model path', () => {
  assert.equal(OUTFITS.length, 6);
  for (const o of OUTFITS) assert.equal(outfitModelUrl(o.id), `/assets/characters/haris/${o.id}.glb`);
});

test('kurti, scripts and long voice transcripts', () => {
  assert.equal(parseOutfitCommand('kurti wali dress pehno'), 'traditional');
  assert.equal(parseOutfitCommand('Kurti wali larki lao'), 'traditional');
  assert.equal(parseOutfitCommand('kurti'), 'traditional');
  assert.equal(parseOutfitCommand('دیسی ڈریس پہنو'), 'traditional');
  assert.equal(parseOutfitCommand('देसी ड्रेस पहनो'), 'traditional');
  assert.equal(parseOutfitCommand('Haan theek hai, aaj mausam achha hai. Desi dress pehno.'), 'traditional');
  assert.equal(parseOutfitCommand('Hoodie wali'), 'casual');
});
