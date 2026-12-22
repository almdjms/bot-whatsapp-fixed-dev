// @ts-nocheck
/* ============================================================
FANCY_STYLES_SYSTEM_V1
Sistema de 6 estilos fancy personalizables por usuario
============================================================ */

export function fancyLimbu(text: string): string {
  const map: Record<string, string> = {
    'a': '\u1972', 'b': '\u1472', 'c': '\u1974',
    'd': '\u13E7', 'e': '\u1971', 'g': '\u0261',
    'i': '\u03B9', 'l': '\u1963', 'm': '\u0271',
    'n': '\u1952', 'p': '\u03C1', 'r': '\u027E',
    'u': '\u03C5', 'v': '\u03BD', 'y': '\u10E7'
  };
  let result = '';
  for (const ch of String(text || '')) {
    result += map[ch] || ch;
  }
  return result;
}

export function fancyProfile(text: string): string {
  const map: Record<string, string> = {
    'a': '\u1972', 'e': '\u1971', 'i': '\u03B9', 'l': '\u1963',
    'n': '\u1952', 'u': '\u1959', 'c': '\u1974', 'p': '\u03C1',
    'w': '\u1955', 'y': '\u10E7',
    '\u00E1': '\u1972\u0301', '\u00E9': '\u1971\u0301', '\u00ED': '\u03B9\u0301',
    '\u00F1': '\u1952\u0303', '\u00FA': '\u1959\u0301'
  };
  return String(text || '').split('').map(ch => map[ch] || ch).join('');
}

export function fancyGriego(text: string): string {
  const map: Record<string, string> = {
    'a': 'α', 'b': 'β', 'c': 'ψ', 'd': 'δ', 'e': 'ε',
    'f': 'φ', 'g': 'γ', 'h': 'η', 'i': 'ι', 'j': 'ξ',
    'k': 'κ', 'l': 'λ', 'm': 'μ', 'n': 'ν', 'o': 'ο',
    'p': 'π', 'q': 'θ', 'r': 'ρ', 's': 'σ', 't': 'τ',
    'u': 'υ', 'v': 'ω', 'w': 'ς', 'x': 'χ', 'y': 'υ', 'z': 'ζ'
  };
  return String(text || '').toLowerCase().split('').map(ch => map[ch] || ch).join('');
}

export function fancyBold(text: string): string {
  return String(text).replace(/[A-Za-z0-9]/g, character => {
    const code = character.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1D400 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D41A + code - 97);
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1D7CE + code - 48);
    return character;
  });
}

export function fancySmallCaps(text: string): string {
  const map: Record<string, string> = {
    'a': '\u1D00', 'b': '\u0299', 'c': '\u1D04', 'd': '\u1D05',
    'e': '\u1D07', 'f': '\uA730', 'g': '\u0262', 'h': '\u029C',
    'i': '\u026A', 'j': '\u1D0A', 'k': '\u1D0B', 'l': '\u029F',
    'm': '\u1D0D', 'n': '\u0274', 'o': '\u1D0F', 'p': '\u1D18',
    'q': '\u01EB', 'r': '\u0280', 's': '\uA731', 't': '\u1D1B',
    'u': '\u1D1C', 'v': '\u1D20', 'w': '\u1D21', 'x': 'x',
    'y': '\u028F', 'z': '\u1D22'
  };
  return String(text || '').toLowerCase().split('').map(ch => map[ch] || ch).join('');
}

export function fancyMathBoldItalic(text: string): string {
  return String(text).replace(/[A-Za-z]/g, character => {
    const code = character.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1D468 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D482 + code - 97);
    return character;
  });
}

export function applyFancyStyle(text: string, styleId: number): string {
 if (!text || typeof text !== 'string') return text;
 switch (styleId) {
 case 1: return fancyLimbu(text);
 case 2: return fancyProfile(text);
 case 3: return fancyGriego(text);
 case 4: return fancyBold(text);
 case 5: return fancySmallCaps(text);
 case 6: return fancyMathBoldItalic(text);
 case 7: return fancyBubble(text);
 case 8: return fancyDoubleStruck(text);
 case 9: return fancyScript(text);
 case 10: return fancyFraktur(text);
 case 11: return fancyFullwidth(text);
 default: return text;
 }
}

export function getFancyStyleName(styleId: number): string {
 const names: Record<number, string> = {
 1: 'Fancy ES (Limbu)',
 2: 'Fancy Profile',
 3: 'Fancy Griego',
 4: 'Bold Unicode',
 5: 'Small Caps',
 6: 'Math Bold Italic',
 7: 'Bubble Text',
 8: 'Double Struck',
 9: 'Script Cursive',
 10: 'Fraktur Gothic',
 11: 'Fullwidth'
 };
 return names[styleId] || 'Normal';
}

// ============================================================
// 7. BUBBLE TEXT (Letras en círculos)
// ============================================================
export function fancyBubble(text: string): string {
  return String(text).replace(/[a-z]/g, character => {
    const code = character.charCodeAt(0);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x24D0 + code - 97);
    return character;
  });
}

// ============================================================
// 8. DOUBLE STRUCK (Doble trazo)
// ============================================================
export function fancyDoubleStruck(text: string): string {
  return String(text).replace(/[a-z]/g, character => {
    const code = character.charCodeAt(0);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D552 + code - 97);
    return character;
  });
}

// ============================================================
// 9. SCRIPT CURSIVE (Cursiva elegante)
// ============================================================
export function fancyScript(text: string): string {
  return String(text).replace(/[a-z]/g, character => {
    const code = character.charCodeAt(0);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D4EA + code - 97);
    return character;
  });
}

// ============================================================
// 10. FRAKTUR GOTHIC (Letra gótica)
// ============================================================
export function fancyFraktur(text: string): string {
  return String(text).replace(/[a-z]/g, character => {
    const code = character.charCodeAt(0);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D51E + code - 97);
    return character;
  });
}

// ============================================================
// 11. FULLWIDTH (Letras anchas)
// ============================================================
export function fancyFullwidth(text: string): string {
  return String(text).replace(/[a-z]/g, character => {
    const code = character.charCodeAt(0);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0xFF41 + code - 97);
    return character;
  });
}
// ============================================================
// REVERTIR FANCY DEL BOT A ASCII (para evitar doble transformación)
// ============================================================
export function revertFancyToAscii(text: string): string {
  if (!text || typeof text !== 'string') return text;

  const reverseMap: Record<string, string> = {
    '\u1972': 'a',
    '\u1472': 'b',
    '\u1974': 'c',
    '\u13E7': 'd',
    '\u1971': 'e',
    '\u0261': 'g',
    '\u03B9': 'i',
    '\u1963': 'l',
    '\u0271': 'm',
    '\u1952': 'n',
    '\u03C1': 'p',
    '\u027E': 'r',
    '\u03C5': 'u',
    '\u03BD': 'v',
    '\u10E7': 'y',
    '\u1972\u0301': 'á',
    '\u1971\u0301': 'é',
    '\u03B9\u0301': 'í',
    '\u1952\u0303': 'ñ',
    '\u1959\u0301': 'ú'
  };

  let result = text;
  const sortedKeys = Object.keys(reverseMap).sort((a, b) => b.length - a.length);

  for (const key of sortedKeys) {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedKey, 'g');
    result = result.replace(regex, reverseMap[key]);
  }

  return result;
}