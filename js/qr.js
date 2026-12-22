/**
 * PopFrame Self-Contained QR Code Generator (ISO/IEC 18004, Byte Mode, EC Level M)
 * Works 100% offline with zero external dependencies. Supports Versions 1–10 (up to 213 UTF-8 bytes).
 */

// Version table for Error Correction Level M:
// [version, totalCodewords, ecPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksGroup2, dataPerBlockG2, alignCoords]
const VERSION_TABLE_M = [
  null,
  [1, 26, 10, 1, 16, 0, 0, []],
  [2, 44, 16, 1, 28, 0, 0, [6, 18]],
  [3, 70, 26, 1, 44, 0, 0, [6, 22]],
  [4, 100, 18, 2, 32, 0, 0, [6, 26]],
  [5, 134, 24, 2, 43, 0, 0, [6, 30]],
  [6, 172, 16, 4, 27, 0, 0, [6, 34]],
  [7, 196, 18, 4, 31, 0, 0, [6, 22, 38]],
  [8, 242, 22, 2, 38, 2, 39, [6, 24, 42]],
  [9, 292, 22, 3, 36, 2, 37, [6, 26, 46]],
  [10, 346, 26, 4, 43, 1, 44, [6, 28, 50]],
];

// GF(256) exp/log tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function bchFormatBits(ecBits2, maskPattern3) {
  const data = (ecBits2 << 3) | maskPattern3;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionBits(version) {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

export function encodeQR(text) {
  const utf8 = new TextEncoder().encode(text);

  // Pick smallest version M that holds header + utf8 bytes
  let vInfo = null;
  for (let v = 1; v < VERSION_TABLE_M.length; v++) {
    const row = VERSION_TABLE_M[v];
    const dataCapacity = row[3] * row[4] + row[5] * row[6];
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + utf8.length * 8;
    if (neededBits <= dataCapacity * 8) {
      vInfo = row;
      break;
    }
  }
  if (!vInfo) {
    throw new Error('URL too long for QR code');
  }

  const [version, , ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignCoords] = vInfo;
  const totalDataBytes = g1Blocks * g1Data + g2Blocks * g2Data;

  // Build bit stream
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(utf8.length, version <= 9 ? 8 : 16);
  for (const b of utf8) pushBits(b, 8);

  // Terminator (up to 4 zero bits)
  const capBits = totalDataBytes * 8;
  const term = Math.min(4, capBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  // Pack to bytes & pad with 0xEC, 0x11
  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i + b];
    dataBytes.push(val);
  }
  const padSeq = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < totalDataBytes) {
    dataBytes.push(padSeq[padIdx++ & 1]);
  }

  // Split into blocks and compute Reed-Solomon EC codewords
  const blocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1Blocks; i++) {
    const blk = dataBytes.slice(offset, offset + g1Data);
    offset += g1Data;
    blocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }
  for (let i = 0; i < g2Blocks; i++) {
    const blk = dataBytes.slice(offset, offset + g2Data);
    offset += g2Data;
    blocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }

  // Interleave data codewords + EC codewords
  const codewords = [];
  const maxDataLen = Math.max(g1Data, g2Data);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of blocks) {
      if (i < blk.length) codewords.push(blk[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      codewords.push(ec[i]);
    }
  }

  // Build matrix
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = dark ? 1 : 0;
    isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        const dark = dist !== 2 && dist !== 4;
        setFunc(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 0; i < size; i++) {
    if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
    if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (let i = 0; i < alignCoords.length; i++) {
    for (let j = 0; j < alignCoords.length; j++) {
      const r = alignCoords[i];
      const c = alignCoords[j];
      if (isFunc[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(r + dr, c + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info areas + dark module
  setFunc(size - 8, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = size - 8; i < size; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }

  // Version info for v >= 7
  if (version >= 7) {
    const vBits = bchVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vBits >> i) & 1);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data bits zig-zag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (!isFunc[r][c]) {
          let dark = 0;
          if (bitIdx < totalBits) {
            dark = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          modules[r][c] = dark;
        }
      }
    }
  }

  // Evaluate masks 0..7 and pick lowest penalty
  const maskFns = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  const writeFormat = (grid, mask) => {
    // Level M = 00 (binary 0)
    const fmt = bchFormatBits(0b00, mask);
    for (let i = 0; i <= 5; i++) grid[8][i] = (fmt >> (14 - i)) & 1;
    grid[8][7] = (fmt >> 8) & 1;
    grid[8][8] = (fmt >> 7) & 1;
    grid[7][8] = (fmt >> 6) & 1;
    for (let i = 0; i <= 5; i++) grid[5 - i][8] = (fmt >> (5 - i)) & 1;

    for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = (fmt >> i) & 1;
    for (let i = 0; i < 7; i++) grid[size - 1 - i][8] = (fmt >> (14 - i)) & 1;
  };

  const penaltyScore = (grid) => {
    let score = 0;
    // Runs in rows & cols
    for (let r = 0; r < size; r++) {
      let runVal = grid[r][0], runLen = 1;
      for (let c = 1; c < size; c++) {
        if (grid[r][c] === runVal) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runVal = grid[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c++) {
      let runVal = grid[0][c], runLen = 1;
      for (let r = 1; r < size; r++) {
        if (grid[r][c] === runVal) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runVal = grid[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }
    // 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
          score += 3;
        }
      }
    }
    // Balance
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) darkCount += grid[r][c];
    }
    const pct = (darkCount * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  };

  let bestGrid = null;
  let bestScore = Infinity;

  for (let mask = 0; mask < 8; mask++) {
    const grid = modules.map((row) => Uint8Array.from(row));
    const fn = maskFns[mask];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && fn(r, c)) {
          grid[r][c] ^= 1;
        }
      }
    }
    writeFormat(grid, mask);
    const sc = penaltyScore(grid);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = grid;
    }
  }

  return { size, modules: bestGrid };
}

/**
 * Draws a crisp QR code onto a <canvas> with quiet zone and optional rounded studio frame.
 */
export function renderQRToCanvas(canvas, text, pixelSize = 260) {
  const { size, modules } = encodeQR(text);
  const quiet = 4;
  const totalModules = size + quiet * 2;
  const scale = Math.max(2, Math.floor(pixelSize / totalModules));
  const actualPx = totalModules * scale;

  canvas.width = actualPx;
  canvas.height = actualPx;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, actualPx, actualPx);

  ctx.fillStyle = '#1E293B';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
}
