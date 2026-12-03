'use strict';

const SudokuGenerator = (() => {
 const size = 81;
 const full = 0x1ff;
 const indices = Array.from({length: size}, (_, i) => i);
 const rows = indices.map(i => Math.floor(i / 9));
 const cols = indices.map(i => i % 9);
 const boxes = indices.map(i => Math.floor(rows[i] / 3) * 3 + Math.floor(cols[i] / 3));
 const horizontal = indices.map(i => rows[i] * 3 + Math.floor(cols[i] / 3));
 const vertical = indices.map(i => cols[i] * 3 + Math.floor(rows[i] / 3));
 const counts = new Uint8Array(full + 1);
 const digits = new Uint8Array(full + 1);
 for (let m = 1; m <= full; m++) counts[m] = counts[m >> 1] + (m & 1);
 for (let d = 1; d <= 9; d++) digits[1 << (d - 1)] = d;
 const levels = {
  easy: {clues: 43, minVisits: 0, maxVisits: 39},
  medium: {clues: 35, minVisits: 0, maxVisits: 61},
  hard: {clues: 29, minVisits: 68, maxVisits: 300},
  extreme: {clues: 25, minVisits: 310, maxVisits: 4000}
 };

 function shuffled(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
   const j = Math.floor(random() * (i + 1));
   [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
 }

 // Stop at the second solution or the budget. A limited search cannot certify uniqueness.
 function search(grid, order, limit, budget, random) {
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);
  // The randomized search starts empty. Reject a candidate as soon as it
  // would complete a three-digit group already used in that direction.
  const horizontalMask = random && new Uint16Array(27);
  const verticalMask = random && new Uint16Array(27);
  const usedHorizontal = random && new Uint8Array(full + 1);
  const usedVertical = random && new Uint8Array(full + 1);
  let visits = 0;
  let found = 0;
  let solution = null;
  let limited = false;
  for (const i of indices) {
   if (!grid[i]) continue;
   const bit = 1 << (grid[i] - 1);
   if ((rowMask[rows[i]] | colMask[cols[i]] | boxMask[boxes[i]]) & bit) {
    return {found, solution, limited, visits};
   }
   rowMask[rows[i]] |= bit;
   colMask[cols[i]] |= bit;
   boxMask[boxes[i]] |= bit;
  }

  function visit() {
   if (visits >= budget) {
    limited = true;
    return;
   }
   visits++;
   let index = -1;
   let candidates = 0;
   let best = 10;
   for (const i of order) {
    if (grid[i]) continue;
    let mask = full & ~(rowMask[rows[i]] | colMask[cols[i]] | boxMask[boxes[i]]);
    if (random) {
     const h = horizontalMask[horizontal[i]], v = verticalMask[vertical[i]];
     if (counts[h] === 2 || counts[v] === 2) {
      for (let choices = mask; choices; choices &= choices - 1) {
       const bit = choices & -choices;
       if ((counts[h] === 2 && usedHorizontal[h | bit])
        || (counts[v] === 2 && usedVertical[v | bit])) mask ^= bit;
      }
     }
    }
    const count = counts[mask];
    if (!count) return;
    if (count < best) {
     best = count;
     index = i;
     candidates = mask;
     if (count === 1) break;
    }
   }
   if (index === -1) {
    found++;
    if (found === 1) solution = grid.join('');
    return;
   }

   const row = rows[index], col = cols[index], box = boxes[index];
   while (candidates && found < limit && !limited) {
    let bit = candidates & -candidates;
    if (random && counts[candidates] > 1) {
     let remaining = candidates;
     let choice = Math.floor(random() * counts[candidates]);
     while (choice-- > 0) remaining &= remaining - 1;
     bit = remaining & -remaining;
    }
    candidates ^= bit;
    grid[index] = digits[bit];
    rowMask[row] |= bit;
    colMask[col] |= bit;
    boxMask[box] |= bit;
    if (random) {
     const h = horizontalMask[horizontal[index]] |= bit;
     const v = verticalMask[vertical[index]] |= bit;
     if (counts[h] === 3) usedHorizontal[h] = 1;
     if (counts[v] === 3) usedVertical[v] = 1;
    }
    visit();
    if (random) {
     const h = horizontalMask[horizontal[index]];
     const v = verticalMask[vertical[index]];
     if (counts[h] === 3) usedHorizontal[h] = 0;
     if (counts[v] === 3) usedVertical[v] = 0;
     horizontalMask[horizontal[index]] ^= bit;
     verticalMask[vertical[index]] ^= bit;
    }
    rowMask[row] ^= bit;
    colMask[col] ^= bit;
    boxMask[box] ^= bit;
    grid[index] = 0;
   }
  }

  visit();
  return {found, solution, limited, visits};
 }

 function analyze(givens, budget = 16000) {
  if (!/^[0-9]{81}$/.test(givens)) return {found: 0, solution: null, limited: false, visits: 0};
  return search(Uint8Array.from(givens, Number), indices, 2, budget);
 }

 function hasRepeatedPattern(solution) {
  for (const transpose of [false, true]) {
   const value = (line, position) => solution[transpose ? position * 9 + line : line * 9 + position];
   const triples = new Set();
   const rotations = new Set();
   for (let line = 0; line < 9; line++) {
    let digitsOnLine = '';
    for (let start = 0; start < 9; start += 3) {
     let triple = 0;
     for (let i = start; i < start + 3; i++) {
      const digit = value(line, i);
      triple |= 1 << (digit - 1);
      digitsOnLine += digit;
     }
     if (triples.has(triple)) return true;
     triples.add(triple);
    }
    const first = digitsOnLine.indexOf('1');
    const rotation = digitsOnLine.slice(first) + digitsOnLine.slice(0, first);
    if (rotations.has(rotation)) return true;
    rotations.add(rotation);
   }
  }
  return false;
 }

 function generate(level, random = Math.random, attempts = 40) {
  const {clues, minVisits, maxVisits} = levels[level] || levels.medium;
  for (let attempt = 0; attempt < attempts; attempt++) {
   const fullBoard = search(new Uint8Array(size), shuffled(indices, random), 1, 2000, random).solution;
   if (!fullBoard || hasRepeatedPattern(fullBoard)) continue;
   const givens = Uint8Array.from(fullBoard, Number);
   let remaining = size;
   for (const i of shuffled(indices, random)) {
    const digit = givens[i];
    givens[i] = 0;
    const result = search(givens, indices, 2, 4000);
    if (result.found !== 1 || result.limited) {
     givens[i] = digit;
     continue;
    }
    if (--remaining === clues) {
     if (result.visits >= minVisits && result.visits <= maxVisits) {
      return {givens: givens.join(''), solution: fullBoard};
     }
     break;
    }
   }
  }
  return null;
 }

 return {generate, analyze, hasRepeatedPattern, shuffled};
})();

if (typeof module === 'object' && module.exports) module.exports = SudokuGenerator;
