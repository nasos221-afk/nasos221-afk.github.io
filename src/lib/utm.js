// Побудова посилань на nep.ua з UTM-мітками.

export const UTM_SOURCE = 'nep_app';
export const UTM_MEDIUM = 'pwa';

/** Залишає лише безпечні символи в назві кампанії (розділу). */
export function sanitizeCampaign(campaign) {
  const s = String(campaign ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return s || 'general';
}

/**
 * Додає utm_source/utm_medium/utm_campaign, зберігаючи наявні параметри та якір.
 * Наявні utm_* з тими самими іменами перезаписуються.
 * Приймає лише http(s)-адреси; інакше кидає TypeError.
 * @param {string} url
 * @param {string} campaign
 * @returns {string}
 */
export function withUtm(url, campaign) {
  const u = new URL(url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new TypeError('Unsupported protocol');
  }
  u.searchParams.set('utm_source', UTM_SOURCE);
  u.searchParams.set('utm_medium', UTM_MEDIUM);
  u.searchParams.set('utm_campaign', sanitizeCampaign(campaign));
  return u.toString();
}
