// Запам'ятовування імені й телефону на цьому пристрої (за згодою користувача, з можливістю стерти).
import { normalizePhone } from './phone.js';
import { cleanText, MAX } from './lead.js';

export const REMEMBER_KEY = 'nep_contact';

/** @param {{storage?: {getItem(k: string): string|null, setItem(k: string, v: string): void, removeItem(k: string): void}|null}} [opts] */
export function createContactMemory({ storage = null } = {}) {
  return {
    /** Зберігає лише валідні нормалізовані значення. Повертає true, якщо збережено. */
    save({ name, phone } = {}) {
      const p = normalizePhone(phone);
      if (!p || !storage) return false;
      try {
        storage.setItem(REMEMBER_KEY, JSON.stringify({ name: cleanText(name, MAX.name), phone: p }));
        return true;
      } catch {
        return false;
      }
    },
    /** @returns {{name: string, phone: string}|null} */
    load() {
      try {
        const v = JSON.parse(storage?.getItem(REMEMBER_KEY) ?? 'null');
        const phone = normalizePhone(v?.phone);
        if (!phone) return null;
        return { name: cleanText(v.name, MAX.name), phone };
      } catch {
        return null;
      }
    },
    clear() {
      try {
        storage?.removeItem(REMEMBER_KEY);
      } catch {
        /* ignore */
      }
    },
  };
}
