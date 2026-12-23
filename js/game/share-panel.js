// The two links on the main menu: a button that shows a QR code of the published game (to hand it to
// a phone) and a plain link to the source repository. Real DOM elements on top of the canvas, so the
// link behaves like any link and a phone opens it without popup blocking.

import { QR_ROWS, QR_TEXT } from '../render/qr-data.js';

export const REPO_URL = 'https://github.com/6g9427jttj/RacingGame';

const QUIET_ZONE = 4; // light modules around the code, needed by scanners

/** SVG path covering every dark module, one unit per module, offset by the quiet zone. */
export function qrPath(rows = QR_ROWS, margin = QUIET_ZONE) {
  let path = '';
  rows.forEach((row, y) => {
    // Runs of dark modules become one rectangle each.
    for (const run of row.matchAll(/1+/g)) {
      path += `M${run.index + margin} ${y + margin}h${run[0].length}v1h-${run[0].length}z`;
    }
  });
  return path;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function qrImage() {
  const ns = 'http://www.w3.org/2000/svg';
  const size = QR_ROWS.length + QUIET_ZONE * 2;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'share__qr');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `QR code for ${QR_TEXT}`);
  const paper = document.createElementNS(ns, 'rect');
  paper.setAttribute('width', size);
  paper.setAttribute('height', size);
  paper.setAttribute('fill', '#fff');
  const ink = document.createElementNS(ns, 'path');
  ink.setAttribute('d', qrPath());
  ink.setAttribute('fill', '#000');
  svg.append(paper, ink);
  return svg;
}

export class SharePanel {
  constructor(container = document.body) {
    // The bar along the bottom of the menu.
    this.bar = element('nav', 'menu-links');
    this.bar.hidden = true;
    this.openButton = element('button', 'menu-links__item', 'QR code');
    this.openButton.type = 'button';
    this.openButton.addEventListener('click', () => this.open());
    const repo = element('a', 'menu-links__item', 'GitHub ↗');
    repo.href = REPO_URL;
    repo.target = '_blank';
    repo.rel = 'noopener';
    this.bar.append(this.openButton, repo);

    // The dialog with the code.
    this.dialog = element('div', 'overlay share');
    this.dialog.hidden = true;
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-label', 'QR code of the game');
    const text = element('div', 'share__text');
    const address = element('a', 'share__link', QR_TEXT.replace(/^https:\/\//, '').replace(/\/$/, ''));
    address.href = QR_TEXT;
    address.target = '_blank';
    address.rel = 'noopener';
    this.closeButton = element('button', 'share__close', 'Close');
    this.closeButton.type = 'button';
    this.closeButton.addEventListener('click', () => this.close());
    text.append(
      element('p', 'overlay__title', 'Play on a phone'),
      element('p', 'overlay__text', 'Point the camera at the code.'),
      address,
      this.closeButton,
    );
    this.dialog.append(qrImage(), text);
    // A tap on the dimmed background closes too.
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.close();
    });
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Escape' && this.isOpen) this.close();
    });

    container.append(this.bar, this.dialog);
  }

  get isOpen() {
    return !this.dialog.hidden;
  }

  /** Shows the bar (main menu only). */
  show() {
    this.bar.hidden = false;
  }

  hide() {
    this.close();
    this.bar.hidden = true;
    this.#dropFocus(this.bar);
  }

  open() {
    this.dialog.hidden = false;
    this.closeButton.focus();
  }

  close() {
    if (!this.isOpen) return;
    this.dialog.hidden = true;
    this.#dropFocus(this.dialog);
  }

  /** A hidden button must not keep the keyboard focus, or the next key press would go nowhere. */
  #dropFocus(root) {
    if (root.contains(document.activeElement)) document.activeElement.blur();
  }
}
