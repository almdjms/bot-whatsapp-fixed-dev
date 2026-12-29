// lib/context.ts
// BotContext: contiene TODAS las dependencias de los comandos.
// Ningún comando debe importar directamente de index.ts (evita circulares).

export interface BotContext {
  // STAFF_V2
  awardStaffStatus?: typeof import('../commands/staff/sistema.js').awardStaffStatus;
  canUseStaffCommand?: typeof import('../commands/staff/sistema.js').canUseStaffCommand;
  STAFF_REWARD_IDS?: typeof import('../commands/staff/sistema.js').STAFF_REWARD_IDS;

  // Base de datos
  db: any;
  saveDB: () => any;

  // Usuarios / grupos / economia
  initUser: (sender: string, pushName?: string) => any;
  initGroup: (jid: string) => any;
  getGroupEconomy: (groupId: string, sender: string) => any;
  getGroupCooldowns: (groupId: string, sender: string) => any;
  getBotCurrency: (sock: any) => string;

  // Personajes / media
  getCharacterMedia: (character: any) => Promise<any>;
  getCharacterImages: (key: string) => string[];
  notifyEvents: (sock: any, text: string, mentions?: string[]) => Promise<void>;
  findCharacter: (query: string) => any;
  characterKeyMap: Map<string, any>;
  characterMap: Map<string, any>;
  charactersCache: any[];

  // i18n / estilo
  t: (sender: string, key: string, vars?: any) => string;
  tCmd: (sender: string, es: string, en: string) => string;
  getUserLanguage: (sender: string) => string;
  applyLangStyle: (text: string, lang: string) => string;

  // Premium
  hasPremium: (user: any) => boolean;
  hasXPremium: (user: any) => boolean;
  getPremiumCooldown: (user: any) => number;

  // Helpers varios
  rememberRwResultMessage: (jid: string, result: any) => void;
  buildRwCaption: (character: any, estadoTxt: string, creatorName: string, sender: string) => string;
  getCharacterCreatorName: (character: any) => string;
  rwMediaRetry: (character: any, intentos?: number) => Promise<any>;
  getRandomCharacter: (sender: string, groupId: string, excludedKeys?: Set<string>) => any;

  // Config
  OWNER_NUMBER: string;
  OWNER_CONTACT_NUMBER: string;
  isMainOwnerId?: (id: string) => boolean;
  isSecondaryOwnerId?: (id: string) => boolean;
}

