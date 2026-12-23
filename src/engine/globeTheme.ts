import type { Severity } from './types';

export type GlobeThemeId = 'deep-space' | 'crimson' | 'solar' | 'emerald';
export type GlobeThemeMode = 'auto' | GlobeThemeId;

export interface GlobeThemePalette {
  id: GlobeThemeId;
  label: string;
  swatch: string;
  /** Three.js numeric hex values */
  fogHex: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  keyHex: number;
  rim1Hex: number;
  rim2Hex: number;
  reactorColorHex: number;
  reactorEmissiveHex: number;
  shellColorHex: number;
  shellEmissiveHex: number;
  wireHex: number;
  glowHex: number;
  gyro1Hex: number;
  gyro2Hex: number;
  gyro3Hex: number;
  starHex: number;
  atmoHex: number;
  ringOuter1Hex: number;
  ringOuter2Hex: number;
  neuralPrimaryHex: number;
  neuralSecondaryHex: number;
  neuralAccentHex: number;
}

export const GLOBE_THEMES: Record<GlobeThemeId, GlobeThemePalette> = {
  'deep-space': {
    id: 'deep-space',
    label: 'Deep Space',
    swatch: '#38bdf8',
    fogHex: 0x04091a,
    hemiSkyHex: 0x67e8f9,
    hemiGroundHex: 0x3b0764,
    keyHex: 0xe0f2fe,
    rim1Hex: 0x22d3ee,
    rim2Hex: 0xa855f7,
    reactorColorHex: 0x67e8f9,
    reactorEmissiveHex: 0x22d3ee,
    shellColorHex: 0x091638,
    shellEmissiveHex: 0x312e81,
    wireHex: 0xc084fc,
    glowHex: 0x22d3ee,
    gyro1Hex: 0x22d3ee,
    gyro2Hex: 0xa855f7,
    gyro3Hex: 0x38bdf8,
    starHex: 0xc4b5fd,
    atmoHex: 0xa855f7,
    ringOuter1Hex: 0x38bdf8,
    ringOuter2Hex: 0xa855f7,
    neuralPrimaryHex: 0x22d3ee,
    neuralSecondaryHex: 0xa855f7,
    neuralAccentHex: 0x38bdf8,
  },
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    swatch: '#f43f5e',
    fogHex: 0x16040d,
    hemiSkyHex: 0xfda4af,
    hemiGroundHex: 0x1e1b4b,
    keyHex: 0xffe4e6,
    rim1Hex: 0xf43f5e,
    rim2Hex: 0x38bdf8,
    reactorColorHex: 0xfda4af,
    reactorEmissiveHex: 0xf43f5e,
    shellColorHex: 0x220715,
    shellEmissiveHex: 0x881337,
    wireHex: 0x38bdf8,
    glowHex: 0xf43f5e,
    gyro1Hex: 0xf43f5e,
    gyro2Hex: 0x38bdf8,
    gyro3Hex: 0xd946ef,
    starHex: 0xfda4af,
    atmoHex: 0xd946ef,
    ringOuter1Hex: 0xf43f5e,
    ringOuter2Hex: 0x38bdf8,
    neuralPrimaryHex: 0xf43f5e,
    neuralSecondaryHex: 0x38bdf8,
    neuralAccentHex: 0xe879f9,
  },
  solar: {
    id: 'solar',
    label: 'Solar',
    swatch: '#fbbf24',
    fogHex: 0x120b05,
    hemiSkyHex: 0xfde68a,
    hemiGroundHex: 0x0c4a6e,
    keyHex: 0xfef3c7,
    rim1Hex: 0xfbbf24,
    rim2Hex: 0x22d3ee,
    reactorColorHex: 0xfef08a,
    reactorEmissiveHex: 0xf59e0b,
    shellColorHex: 0x1c1406,
    shellEmissiveHex: 0x78350f,
    wireHex: 0x22d3ee,
    glowHex: 0xfbbf24,
    gyro1Hex: 0xfbbf24,
    gyro2Hex: 0x22d3ee,
    gyro3Hex: 0xf97316,
    starHex: 0xfde68a,
    atmoHex: 0xf97316,
    ringOuter1Hex: 0xfbbf24,
    ringOuter2Hex: 0x22d3ee,
    neuralPrimaryHex: 0xfbbf24,
    neuralSecondaryHex: 0x22d3ee,
    neuralAccentHex: 0xfb923c,
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    swatch: '#34d399',
    fogHex: 0x031312,
    hemiSkyHex: 0x6ee7b7,
    hemiGroundHex: 0x312e81,
    keyHex: 0xd1fae5,
    rim1Hex: 0x34d399,
    rim2Hex: 0x818cf8,
    reactorColorHex: 0xa7f3d0,
    reactorEmissiveHex: 0x10b981,
    shellColorHex: 0x05201e,
    shellEmissiveHex: 0x064e3b,
    wireHex: 0x818cf8,
    glowHex: 0x34d399,
    gyro1Hex: 0x34d399,
    gyro2Hex: 0x818cf8,
    gyro3Hex: 0x2dd4bf,
    starHex: 0x6ee7b7,
    atmoHex: 0x2dd4bf,
    ringOuter1Hex: 0x34d399,
    ringOuter2Hex: 0x818cf8,
    neuralPrimaryHex: 0x34d399,
    neuralSecondaryHex: 0x818cf8,
    neuralAccentHex: 0x2dd4bf,
  },
};

export const GLOBE_THEME_LIST: GlobeThemePalette[] = [
  GLOBE_THEMES['deep-space'],
  GLOBE_THEMES.crimson,
  GLOBE_THEMES.solar,
  GLOBE_THEMES.emerald,
];

export function resolveGlobeTheme(
  mode: GlobeThemeMode,
  severity?: Severity | null,
): GlobeThemeId {
  if (mode !== 'auto') return mode;
  if (severity === 'critical' || severity === 'high') return 'crimson';
  if (severity === 'medium' || severity === 'low') return 'solar';
  if (severity === 'none') return 'emerald';
  return 'deep-space';
}
