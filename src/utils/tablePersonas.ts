import {
  DEALER_VIP_CLAIRE_AVATAR,
  DEALER_VIP_MEI_AVATAR,
  DEALER_VIP_ASTRID_AVATAR,
  DEALER_VIP_JULIAN_AVATAR,
  DEALER_VIP_MARCO_AVATAR,
  BOT_PLAYER_VIPER_AVATAR,
  BOT_PLAYER_SCARLETT_AVATAR,
  BOT_PLAYER_SLICK_AVATAR,
  BOT_PLAYER_KIRA_AVATAR,
  BOT_PLAYER_DUCHESS_AVATAR,
} from './personaAvatarsData';

export interface TableFeltTheme {
  id: string;
  label: string;
  baseBg: string;
  feltGradient: string;
  railGradient: string;
  railBorder: string;
  innerLineBorder: string;
  ambientShadow: string;
  backdropAura: string;
}

export interface DealerPersona {
  id: string;
  name: string;
  gender: 'female' | 'male';
  styleLabel: string;
  avatar: string;
  feltTheme: TableFeltTheme;
}

export interface BotPersona {
  id: string;
  name: string;
  gender: 'female' | 'male';
  styleLabel: string;
  avatar: string;
}

export type TablePersona = DealerPersona;

/**
 * 5 dedicated front-facing VIP casino Dealers (3 female + 2 male) in glamorous,
 * professional high-stakes croupier attire. Completely separate from Bot players.
 * Each Dealer brings a signature luxury table felt & ambient lighting theme.
 */
export const DEALER_PERSONAS: DealerPersona[] = [
  {
    id: 'dealer_claire',
    name: 'Claire',
    gender: 'female',
    styleLabel: 'Royal Sapphire',
    avatar: DEALER_VIP_CLAIRE_AVATAR,
    feltTheme: {
      id: 'sapphire',
      label: 'Royal Sapphire',
      baseBg: '#091833',
      feltGradient:
        'radial-gradient(ellipse at 50% 45%, #1e4b8c 0%, #0f2852 50%, #061126 100%)',
      railGradient:
        'linear-gradient(180deg, #35271c 0%, #1e1610 55%, #110c09 100%)',
      railBorder: 'rgba(216, 179, 106, 0.42)',
      innerLineBorder: 'rgba(216, 179, 106, 0.28)',
      ambientShadow:
        '0 28px 78px rgba(18, 56, 122, 0.52), 0 24px 64px rgba(0, 0, 0, 0.9), inset 0 1px 1px rgba(240, 216, 158, 0.36)',
      backdropAura:
        'radial-gradient(ellipse at 50% 48%, rgba(28, 76, 152, 0.22) 0%, transparent 70%)',
    },
  },
  {
    id: 'dealer_mei',
    name: 'Mei',
    gender: 'female',
    styleLabel: 'Emerald Salon',
    avatar: DEALER_VIP_MEI_AVATAR,
    feltTheme: {
      id: 'emerald',
      label: 'Emerald Salon',
      baseBg: '#072b1e',
      feltGradient:
        'radial-gradient(ellipse at 50% 45%, #166c4c 0%, #0b412e 50%, #041d14 100%)',
      railGradient:
        'linear-gradient(180deg, #3d2819 0%, #24170e 55%, #140c07 100%)',
      railBorder: 'rgba(224, 194, 122, 0.48)',
      innerLineBorder: 'rgba(224, 194, 122, 0.32)',
      ambientShadow:
        '0 28px 78px rgba(14, 102, 70, 0.5), 0 24px 64px rgba(0, 0, 0, 0.9), inset 0 1px 1px rgba(245, 223, 157, 0.36)',
      backdropAura:
        'radial-gradient(ellipse at 50% 48%, rgba(20, 118, 82, 0.22) 0%, transparent 70%)',
    },
  },
  {
    id: 'dealer_astrid',
    name: 'Astrid',
    gender: 'female',
    styleLabel: 'Obsidian Club',
    avatar: DEALER_VIP_ASTRID_AVATAR,
    feltTheme: {
      id: 'obsidian',
      label: 'Obsidian Club',
      baseBg: '#0f1b24',
      feltGradient:
        'radial-gradient(ellipse at 50% 45%, #274052 0%, #152531 52%, #080f16 100%)',
      railGradient:
        'linear-gradient(180deg, #2a2f38 0%, #171a21 55%, #0c0e13 100%)',
      railBorder: 'rgba(203, 213, 225, 0.36)',
      innerLineBorder: 'rgba(203, 213, 225, 0.26)',
      ambientShadow:
        '0 28px 78px rgba(42, 74, 98, 0.45), 0 24px 64px rgba(0, 0, 0, 0.92), inset 0 1px 1px rgba(226, 232, 240, 0.28)',
      backdropAura:
        'radial-gradient(ellipse at 50% 48%, rgba(56, 94, 120, 0.2) 0%, transparent 70%)',
    },
  },
  {
    id: 'dealer_julian',
    name: 'Julian',
    gender: 'male',
    styleLabel: 'Bordeaux Reserve',
    avatar: DEALER_VIP_JULIAN_AVATAR,
    feltTheme: {
      id: 'bordeaux',
      label: 'Bordeaux Reserve',
      baseBg: '#2b0b16',
      feltGradient:
        'radial-gradient(ellipse at 50% 45%, #752038 0%, #461222 50%, #1e060e 100%)',
      railGradient:
        'linear-gradient(180deg, #3e201b 0%, #24110e 55%, #130907 100%)',
      railBorder: 'rgba(232, 198, 125, 0.48)',
      innerLineBorder: 'rgba(232, 198, 125, 0.32)',
      ambientShadow:
        '0 28px 78px rgba(118, 26, 52, 0.54), 0 24px 64px rgba(0, 0, 0, 0.9), inset 0 1px 1px rgba(245, 214, 158, 0.36)',
      backdropAura:
        'radial-gradient(ellipse at 50% 48%, rgba(132, 32, 60, 0.22) 0%, transparent 70%)',
    },
  },
  {
    id: 'dealer_marco',
    name: 'Marco',
    gender: 'male',
    styleLabel: 'Amethyst Lounge',
    avatar: DEALER_VIP_MARCO_AVATAR,
    feltTheme: {
      id: 'amethyst',
      label: 'Amethyst Lounge',
      baseBg: '#190e2e',
      feltGradient:
        'radial-gradient(ellipse at 50% 45%, #462878 0%, #261546 50%, #0f071f 100%)',
      railGradient:
        'linear-gradient(180deg, #2e2136 0%, #1a1220 55%, #0e0a12 100%)',
      railBorder: 'rgba(216, 179, 106, 0.45)',
      innerLineBorder: 'rgba(216, 179, 106, 0.30)',
      ambientShadow:
        '0 28px 78px rgba(74, 38, 130, 0.52), 0 24px 64px rgba(0, 0, 0, 0.9), inset 0 1px 1px rgba(235, 210, 150, 0.34)',
      backdropAura:
        'radial-gradient(ellipse at 50% 48%, rgba(88, 48, 152, 0.22) 0%, transparent 70%)',
    },
  },
];

/**
 * 5 completely distinct Poker Bot Player personas (3 female + 2 male) with unique
 * casino player archetypes — zero overlap with Dealer portraits.
 */
export const BOT_PERSONAS: BotPersona[] = [
  {
    id: 'bot_viper',
    name: 'Viper',
    gender: 'male',
    styleLabel: 'High-Roller Shark',
    avatar: BOT_PLAYER_VIPER_AVATAR,
  },
  {
    id: 'bot_scarlett',
    name: 'Scarlett',
    gender: 'female',
    styleLabel: 'Club Moto Rebel',
    avatar: BOT_PLAYER_SCARLETT_AVATAR,
  },
  {
    id: 'bot_slick',
    name: 'Slick',
    gender: 'male',
    styleLabel: 'Vegas Veteran',
    avatar: BOT_PLAYER_SLICK_AVATAR,
  },
  {
    id: 'bot_kira',
    name: 'Kira',
    gender: 'female',
    styleLabel: 'Esports Prodigy',
    avatar: BOT_PLAYER_KIRA_AVATAR,
  },
  {
    id: 'bot_duchess',
    name: 'Duchess',
    gender: 'female',
    styleLabel: 'VIP Socialite',
    avatar: BOT_PLAYER_DUCHESS_AVATAR,
  },
];

export const TABLE_PERSONAS = DEALER_PERSONAS;

/**
 * Curated Dealer + Bot pairings ordered so every single click switches to a
 * different front-facing VIP Dealer + distinct table felt atmosphere AND pairs
 * with a distinct Bot player archetype.
 */
const PERSONA_PAIRINGS: Array<{ dealerIdx: number; botStartIdx: number }> = [
  { dealerIdx: 0, botStartIdx: 0 }, // Claire (Sapphire) + Viper
  { dealerIdx: 1, botStartIdx: 2 }, // Mei (Emerald) + Slick
  { dealerIdx: 3, botStartIdx: 1 }, // Julian (Bordeaux) + Scarlett
  { dealerIdx: 2, botStartIdx: 3 }, // Astrid (Obsidian) + Kira
  { dealerIdx: 4, botStartIdx: 4 }, // Marco (Amethyst) + Duchess
  { dealerIdx: 0, botStartIdx: 3 }, // Claire (Sapphire) + Kira
  { dealerIdx: 1, botStartIdx: 1 }, // Mei (Emerald) + Scarlett
  { dealerIdx: 3, botStartIdx: 4 }, // Julian (Bordeaux) + Duchess
  { dealerIdx: 2, botStartIdx: 0 }, // Astrid (Obsidian) + Viper
  { dealerIdx: 4, botStartIdx: 2 }, // Marco (Amethyst) + Slick
];

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function getTableDealerPersona(tableId: string, comboOffset = 0): DealerPersona {
  const baseIdx = hashSeed(tableId || 'table_1') % PERSONA_PAIRINGS.length;
  const pair = PERSONA_PAIRINGS[(baseIdx + Math.abs(comboOffset)) % PERSONA_PAIRINGS.length];
  return DEALER_PERSONAS[pair.dealerIdx];
}

export function getTableBotPersona(
  tableId: string,
  seatIdx: number,
  comboOffset = 0,
  botUserId?: string | null
): BotPersona {
  const baseIdx = hashSeed(tableId || 'table_1') % PERSONA_PAIRINGS.length;
  const pair = PERSONA_PAIRINGS[(baseIdx + Math.abs(comboOffset)) % PERSONA_PAIRINGS.length];

  if (!botUserId || botUserId === 'bot_dealer') {
    return BOT_PERSONAS[pair.botStartIdx % BOT_PERSONAS.length];
  }
  const extraOffset = Math.abs(hashSeed(`${botUserId}:${seatIdx}`)) % BOT_PERSONAS.length;
  return BOT_PERSONAS[(pair.botStartIdx + extraOffset) % BOT_PERSONAS.length];
}
