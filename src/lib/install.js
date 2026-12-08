// Підказка «Встановити застосунок» після успішної заявки — один раз (R2-6).

export const INSTALL_HINT_KEY = 'nep_install_hint_shown';

/** @param {{storage?: {getItem(k: string): string|null, setItem(k: string, v: string): void}|null}} [opts] */
export function createInstallHint({ storage = null } = {}) {
  let shownInSession = false;
  const shownBefore = () => {
    if (shownInSession) return true;
    try {
      return storage?.getItem(INSTALL_HINT_KEY) === '1';
    } catch {
      return false;
    }
  };
  return {
    /** Показувати лише якщо браузер дав prompt, застосунок ще не встановлено і підказки ще не було. */
    shouldShow({ hasPrompt = false, standalone = false } = {}) {
      return Boolean(hasPrompt) && !standalone && !shownBefore();
    },
    markShown() {
      shownInSession = true;
      try {
        storage?.setItem(INSTALL_HINT_KEY, '1');
      } catch {
        /* лишається позначка в пам'яті сесії */
      }
    },
  };
}
