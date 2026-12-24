// 目前的語言與文字查詢。
import { STRINGS } from './strings.js';

const PREFIX = { ja: 'ja', zh: 'zh-Hant', en: 'en' };

export function pickLanguage(preferred) {
  for (const tag of preferred) {
    const match = PREFIX[tag.toLowerCase().split('-')[0]];
    if (match) return match;
  }
  return 'en';
}

export function createI18n(language) {
  const listeners = [];
  return {
    get language() {
      return language;
    },
    t(key, params = {}) {
      const text = STRINGS[language][key];
      if (text === undefined) throw new Error(`沒有這個文字：${key}`);
      return text.replace(/\{(\w+)\}/g, (_, name) => params[name]);
    },
    set(next) {
      language = next;
      for (const listener of listeners) listener(language);
    },
    onChange: (listener) => listeners.push(listener),
  };
}
