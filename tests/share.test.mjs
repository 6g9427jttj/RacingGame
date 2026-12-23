import { test } from 'node:test';
import assert from 'node:assert/strict';

import { qrPath, REPO_URL } from '../js/game/share-panel.js';
import { QR_ROWS, QR_TEXT } from '../js/render/qr-data.js';

test('the QR code points at the published game, the link at its repository', () => {
  assert.equal(QR_TEXT, 'https://6g9427jttj.github.io/RacingGame/');
  assert.equal(REPO_URL, 'https://github.com/6g9427jttj/RacingGame');
});

test('the code is square and has its three finder squares', () => {
  const size = QR_ROWS.length;
  assert.equal((size - 17) % 4, 0, 'a valid QR size');
  for (const row of QR_ROWS) assert.match(row, new RegExp(`^[01]{${size}}$`));
  const finder = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
  for (const [left, top] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
    finder.forEach((line, i) => assert.equal(QR_ROWS[top + i].slice(left, left + 7), line));
  }
});

test('the drawing covers exactly the dark modules', () => {
  const path = qrPath(['110', '001', '101'], 4);
  assert.equal(path, 'M4 4h2v1h-2zM6 5h1v1h-1zM4 6h1v1h-1zM6 6h1v1h-1z');
  const area = [...qrPath().matchAll(/h(\d+)v1/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  assert.equal(area, QR_ROWS.join('').replaceAll('0', '').length);
});
