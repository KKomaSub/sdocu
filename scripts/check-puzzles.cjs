'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {generate} = require('../assets/sudoku-generator.js');

const range = Array.from({length: 9}, (_, i) => i);
const index = (row, col) => row * 9 + col;
const transpose = board => range.map(col => range.map(row => board[index(row, col)]).join('')).join('');
const lines = board => range.map(row => board.slice(row * 9, row * 9 + 9));

function verify(givens, solution) {
 assert.match(givens, /^[0-9]{81}$/);
 assert.match(solution, /^[1-9]{81}$/);
 const expected = [...'123456789'];
 for (const orientation of [solution, transpose(solution)]) {
  const seen = new Set();
  for (const row of lines(orientation)) {
   assert.deepEqual([...row].sort(), expected);
   for (const part of row.match(/.{3}/g)) {
    const trio = [...part].sort().join('');
    assert.ok(!seen.has(trio), 'Duplicate three-digit group ' + trio);
    seen.add(trio);
   }
  }
 }
 for (const boxRow of [0, 3, 6]) {
  for (const boxCol of [0, 3, 6]) {
   const box = [0, 1, 2].flatMap(r => [...solution.slice(index(boxRow + r, boxCol), index(boxRow + r, boxCol) + 3)]);
   assert.deepEqual(box.sort(), expected);
  }
 }
 assert.ok([...givens].every((digit, i) => digit === '0' || digit === solution[i]));
 // Independent solver. Start with the published answer, then check for an alternative.
 const cells = [...givens];
 const units = [
  ...range.map(r => new Set(range.map(c => index(r, c)))),
  ...range.map(c => new Set(range.map(r => index(r, c)))),
  ...range.map(b => new Set(range.map(i => index(3 * Math.floor(b / 3) + Math.floor(i / 3), 3 * (b % 3) + i % 3))))
 ];
 const neighbors = cells.map((_, i) => [...new Set(units.filter(unit => unit.has(i)).flatMap(unit => [...unit]))]);
 function alternative(differs) {
  let cell = -1, options = expected;
  for (let i = 0; i < cells.length; i++) {
   if (cells[i] !== '0') continue;
   const used = new Set(neighbors[i].map(peer => cells[peer]));
   const candidates = expected.filter(digit => !used.has(digit));
   if (!candidates.length) return false;
   if (candidates.length < options.length || cell === -1) {
    cell = i;
    options = candidates;
    if (options.length === 1) break;
   }
  }
  if (cell === -1) return differs;
  for (const digit of options) {
   cells[cell] = digit;
   if (alternative(differs || digit !== solution[cell])) return true;
  }
  cells[cell] = '0';
  return false;
 }
 assert.ok(!alternative(false), 'Multiple solutions for ' + givens);
}

// Cycle lengths between pairs of rows (and columns) are invariant under digit,
// row, column and box-group permutations. Different signatures prove different shapes.
function fingerprint(board) {
 const type = (a, b) => {
  const map = Object.fromEntries([...a].map((digit, i) => [digit, b[i]]));
  const seen = new Set();
  const lengths = [];
  for (const digit of a) {
   if (seen.has(digit)) continue;
   let next = digit, length = 0;
   while (!seen.has(next)) {
    seen.add(next);
    next = map[next];
    length++;
   }
   lengths.push(length);
  }
  return lengths.sort().join('');
 };
 return [board, transpose(board)].map(value => {
  const rows = lines(value);
  const pairs = [[], []];
  for (let i = 0; i < 9; i++) {
   for (let j = i + 1; j < 9; j++) pairs[Math.floor(i / 3) === Math.floor(j / 3) ? 0 : 1].push(type(rows[i], rows[j]));
  }
  return pairs.map(group => group.sort().join(',')).join('|');
 }).sort().join('/');
}

const file = fs.readFileSync(path.join(__dirname, '../assets/puzzle-catalog-v2.js'), 'utf8');
const catalog = vm.runInNewContext(file + '\nBUILTINS');
assert.equal(catalog.length, 300);
assert.equal(new Set(catalog.map(([, solution]) => fingerprint(solution))).size, 300);
const levels = [['easy', 43], ['medium', 35], ['hard', 29], ['extreme', 25]];
for (const [rank, [level, clues]] of levels.entries()) {
 for (const [givens, solution] of catalog.slice(rank * 75, rank * 75 + 75)) {
  assert.equal(givens.replaceAll('0', '').length, clues);
  verify(givens, solution);
 }
 const generated = new Set();
 for (let i = 0; i < 25; i++) {
  const result = generate(level);
  assert.ok(result, 'Could not generate ' + level);
  assert.equal(result.givens.replaceAll('0', '').length, clues);
  assert.ok(!generated.has(result.solution));
  generated.add(result.solution);
  verify(result.givens, result.solution);
 }
}
console.log('Checked 300 catalog puzzles and 100 freshly generated puzzles independently.');
