// Сторінка політики: email береться з data.js — єдиного джерела контактів.
import { EMAIL } from './lib/data.js';

const a = document.getElementById('privacy-email');
if (a && EMAIL) {
  a.href = `mailto:${EMAIL}`;
  a.textContent = EMAIL;
}
