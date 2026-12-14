const BASE62_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = BASE62_DIGITS.length;
const INTEGER_ZERO = 'a0';
const SMALLEST_INTEGER = `A${'0'.repeat(26)}`;

function digitIndex(char: string): number {
  const index = BASE62_DIGITS.indexOf(char);
  if (index === -1) {
    throw new Error(`Invalid base-62 character: "${char}"`);
  }
  return index;
}

function assertBase62String(value: string): void {
  if (value.length === 0) {
    throw new Error('Order key must not be empty');
  }
  for (const char of value) {
    digitIndex(char);
  }
}

function getIntegerLength(head: string): number {
  if (head >= 'a' && head <= 'z') {
    return head.charCodeAt(0) - 'a'.charCodeAt(0) + 2;
  }
  if (head >= 'A' && head <= 'Z') {
    return 'Z'.charCodeAt(0) - head.charCodeAt(0) + 2;
  }
  return -1;
}

function isValidOrderKey(key: string): boolean {
  if (key.length < 2) {
    return false;
  }
  for (const char of key) {
    if (!BASE62_DIGITS.includes(char)) {
      return false;
    }
  }
  const intLen = getIntegerLength(key[0] ?? '');
  if (intLen < 2 || key.length < intLen) {
    return false;
  }
  if (key.length > intLen && key.at(-1) === '0') {
    return false;
  }
  return true;
}

function getIntegerPart(key: string): string {
  const intLen = getIntegerLength(key[0] ?? '');
  return key.slice(0, intLen);
}

function incrementInteger(intPart: string): string | null {
  const head = intPart[0] ?? '';
  const digits = intPart.slice(1).split('');
  let carry = true;

  for (let i = digits.length - 1; i >= 0 && carry; i -= 1) {
    const d = digitIndex(digits[i] ?? '0') + 1;
    if (d === BASE) {
      digits[i] = '0';
    } else {
      digits[i] = BASE62_DIGITS[d] ?? '0';
      carry = false;
    }
  }

  if (!carry) {
    return head + digits.join('');
  }
  if (head === 'Z') {
    return INTEGER_ZERO;
  }
  if (head === 'z') {
    return null;
  }

  const nextHead = String.fromCharCode(head.charCodeAt(0) + 1);
  if (nextHead > 'a') {
    digits.push('0');
  } else {
    digits.pop();
  }
  return nextHead + digits.join('');
}

function decrementInteger(intPart: string): string | null {
  const head = intPart[0] ?? '';
  const digits = intPart.slice(1).split('');
  let borrow = true;

  for (let i = digits.length - 1; i >= 0 && borrow; i -= 1) {
    const d = digitIndex(digits[i] ?? '0') - 1;
    if (d === -1) {
      digits[i] = BASE62_DIGITS[BASE - 1] ?? 'z';
    } else {
      digits[i] = BASE62_DIGITS[d] ?? '0';
      borrow = false;
    }
  }

  if (!borrow) {
    return head + digits.join('');
  }
  if (head === 'a') {
    return 'Zz';
  }
  if (head === 'A') {
    return null;
  }

  const prevHead = String.fromCharCode(head.charCodeAt(0) - 1);
  if (prevHead < 'Z') {
    digits.push(BASE62_DIGITS[BASE - 1] ?? 'z');
  } else {
    digits.pop();
  }
  return prevHead + digits.join('');
}

function midpoint(a: string, b: string | null): string {
  if (b !== null && a >= b) {
    throw new Error(`Invalid fractional bounds: "${a}" >= "${b}"`);
  }

  let prefix = '';
  let upper = b;
  let i = 0;

  while (true) {
    const chA = i < a.length ? (a[i] ?? '0') : '0';
    const digA = digitIndex(chA);

    if (upper === null) {
      const mid = Math.floor((digA + BASE) / 2);
      if (mid > digA && mid < BASE) {
        return prefix + (BASE62_DIGITS[mid] ?? 'V');
      }
      prefix += chA;
      i += 1;
      continue;
    }

    if (i >= upper.length) {
      throw new Error(`No base-62 key exists strictly between "${a}" and "${b}"`);
    }

    const chB = upper[i] ?? '0';
    const digB = digitIndex(chB);

    if (digA === digB) {
      prefix += chA;
      i += 1;
      continue;
    }

    if (digB - digA === 1) {
      prefix += chA;
      i += 1;
      upper = null;
      continue;
    }

    const mid = Math.floor((digA + digB) / 2);
    return prefix + (BASE62_DIGITS[mid] ?? 'V');
  }
}

function generateStructuredKey(a: string | null, b: string | null): string {
  if (a === null && b === null) {
    return INTEGER_ZERO;
  }

  if (a === null && b !== null) {
    const ib = getIntegerPart(b);
    const fb = b.slice(ib.length);
    if (ib === SMALLEST_INTEGER) {
      return ib + midpoint('', fb);
    }
    if (fb.length > 0) {
      return ib;
    }
    const dec = decrementInteger(ib);
    if (dec === null) {
      return ib + midpoint('', null);
    }
    return dec;
  }

  if (a !== null && b === null) {
    const ia = getIntegerPart(a);
    const fa = a.slice(ia.length);
    const inc = incrementInteger(ia);
    if (inc === null) {
      return ia + midpoint(fa, null);
    }
    return inc;
  }

  if (a !== null && b !== null) {
    const ia = getIntegerPart(a);
    const fa = a.slice(ia.length);
    const ib = getIntegerPart(b);
    const fb = b.slice(ib.length);

    if (ia === ib) {
      return ia + midpoint(fa, fb);
    }

    const inc = incrementInteger(ia);
    if (inc !== null && inc < b) {
      return inc;
    }
    return ia + midpoint(fa, null);
  }

  return INTEGER_ZERO;
}

function generateFallbackKey(a: string | null, b: string | null): string {
  if (a !== null) {
    assertBase62String(a);
  }
  if (b !== null) {
    assertBase62String(b);
  }
  if (a === null && b === null) {
    return INTEGER_ZERO;
  }
  if (a === null && b !== null) {
    if (b === '0') {
      throw new Error('Cannot generate a non-empty base-62 key strictly before "0"');
    }
    return midpoint('', b);
  }
  if (a !== null && b === null) {
    return midpoint(a, null);
  }
  return midpoint(a ?? '', b);
}

function normalizeBound(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return value;
}

/**
 * Generates a Base-62 lexicographic key strictly between `a` and `b` in JS UTF-16 order.
 *
 * Edge-case behavior for non-ordered bounds:
 * - If `a === b` (possible after concurrent offline insertions at the same position),
 *   returns a deterministic neighbor strictly greater than `a` (`generateKeyBetween(a, null)`).
 * - If `a > b`, swaps the bounds and returns a deterministic key strictly between `b` and `a`.
 */
export function generateKeyBetween(
  a: string | null | undefined,
  b: string | null | undefined,
): string {
  const normA = normalizeBound(a);
  const normB = normalizeBound(b);

  if (normA !== null && normB !== null) {
    if (normA === normB) {
      return generateKeyBetween(normA, null);
    }
    if (normA > normB) {
      return generateKeyBetween(normB, normA);
    }
  }

  const aStructured = normA === null || isValidOrderKey(normA);
  const bStructured = normB === null || isValidOrderKey(normB);

  if (aStructured && bStructured) {
    return generateStructuredKey(normA, normB);
  }

  return generateFallbackKey(normA, normB);
}

/**
 * Generates `count` sorted Base-62 keys strictly between `a` and `b`.
 * If `a === b`, generates `count` keys strictly greater than `a`.
 * If `a > b`, generates `count` keys strictly between `b` and `a`.
 */
export function generateNKeysBetween(
  a: string | null | undefined,
  b: string | null | undefined,
  count: number,
): string[] {
  if (!Number.isInteger(count)) {
    throw new Error(`Expected integer count, received ${String(count)}`);
  }
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [generateKeyBetween(a, b)];
  }

  let normA = normalizeBound(a);
  let normB = normalizeBound(b);

  if (normA !== null && normB !== null) {
    if (normA === normB) {
      normB = null;
    } else if (normA > normB) {
      const tmp = normA;
      normA = normB;
      normB = tmp;
    }
  }

  if (normB === null) {
    const keys: string[] = [];
    let current = generateKeyBetween(normA, null);
    keys.push(current);
    for (let i = 1; i < count; i += 1) {
      current = generateKeyBetween(current, null);
      keys.push(current);
    }
    return keys;
  }

  if (normA === null) {
    const keys: string[] = [];
    let current = generateKeyBetween(null, normB);
    keys.push(current);
    for (let i = 1; i < count; i += 1) {
      current = generateKeyBetween(null, current);
      keys.push(current);
    }
    keys.reverse();
    return keys;
  }

  const midIndex = Math.floor(count / 2);
  const midKey = generateKeyBetween(normA, normB);
  const left = generateNKeysBetween(normA, midKey, midIndex);
  const right = generateNKeysBetween(midKey, normB, count - midIndex - 1);
  return [...left, midKey, ...right];
}

/**
 * Generates `count` compact, evenly spaced Base-62 sortOrder keys.
 */
export function rebalanceSortOrders(count: number): string[] {
  if (!Number.isInteger(count)) {
    throw new Error(`Expected integer count, received ${String(count)}`);
  }
  if (count <= 0) {
    return [];
  }
  return generateNKeysBetween(null, null, count);
}
