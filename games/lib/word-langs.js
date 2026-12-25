// games/lib/word-langs.js — word banks in more languages than Chinese and English (Draw and Guess, Charades,
// Code Contact). state._lang only says zh or en; state._wordLang is the room's own language when it has a bank here.
const BANKS = { ja: require('./words/ja'), ko: require('./words/ko'), es: require('./words/es') };

// 'zh', 'en' or one of BANKS
function wordLang(state) {
  const own = state && state._wordLang;
  if (Object.prototype.hasOwnProperty.call(BANKS, own)) return own;
  return state && state._lang === 'en' ? 'en' : 'zh';
}

// { word, also } of a bank entry: 'ネコ/猫' is shown as ネコ, and 猫 counts too
function entry(text) {
  const [word, ...also] = text.split('/');
  return { word, also };
}

// The ways to write a word that also count, per bank
const also = {};
for (const [id, bank] of Object.entries(BANKS)) {
  also[id] = new Map();
  for (const text of [...Object.values(bank.drawguess).flat(), ...Object.values(bank.codewords)]) {
    const e = entry(text), key = e.word.toLowerCase();
    if (e.also.length) also[id].set(key, [...new Set([...(also[id].get(key) || []), ...e.also])]);
  }
}
const alsoWritten = (lang, word) => (also[lang] && also[lang].get(String(word).toLowerCase())) || [];

// Same word whatever the keyboard: カメラ = かめら, Camión = camion
function fold(text) {
  // The Android build's Node has no ICU, so normalize() does nothing there: map the Spanish accents first
  return String(text || '').replace(/[áéíóúüñÁÉÍÓÚÜÑ]/g, (ch) => 'aeiouunAEIOUUN'['áéíóúüñÁÉÍÓÚÜÑ'.indexOf(ch)])
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

module.exports = { BANKS, wordLang, entry, alsoWritten, fold };
