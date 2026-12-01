// "Working with watch houses" list on the lower page.
import { $, t } from './dom.js';

const BRAND_KEYS = [
  'rolex', 'omega', 'cartier', 'patek', 'audemars', 'vacheron', 'jaeger', 'tudor', 'grandSeiko',
  'zenith', 'iwc', 'breguet', 'breitling', 'tagHeuer', 'longines', 'universalGeneve', 'kingSeiko', 'moser',
  'lange', 'richardMille', 'fpJourne', 'mbf', 'urwerk', 'czapek', 'laurentFerrier', 'doxa', 'baltic', 'oris', 'nivada',
];

export function initBrandBoard() {
  const list = $('brandBoardList');
  if (!list) return;
  list.replaceChildren();
  BRAND_KEYS.forEach((key, index) => {
    const item = document.createElement('li');
    item.className = 'brand-board__item';
    item.style.setProperty('--brand-delay', `${index * 55}ms`);
    const mark = document.createElement('span');
    mark.className = 'brand-board__mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = String(index + 1).padStart(2, '0');
    const name = document.createElement('span');
    name.textContent = t(`brands.${key}`);
    item.append(mark, name);
    list.append(item);
  });
}
