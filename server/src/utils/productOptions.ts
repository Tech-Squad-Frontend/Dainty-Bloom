import type { IProductOptionGroup } from '../models/Product';

const LEGACY_COLOR_HEX: Readonly<Record<string, string>> = {
  beige: '#F5F5DC',
  black: '#000000',
  blue: '#0000FF',
  brown: '#A52A2A',
  cyan: '#00FFFF',
  gold: '#FFD700',
  gray: '#808080',
  green: '#008000',
  grey: '#808080',
  lime: '#00FF00',
  magenta: '#FF00FF',
  maroon: '#800000',
  navy: '#000080',
  orange: '#FFA500',
  pink: '#FFC0CB',
  purple: '#800080',
  red: '#FF0000',
  silver: '#C0C0C0',
  teal: '#008080',
  white: '#FFFFFF',
  yellow: '#FFFF00',
};

export function normalizeProductOptionGroups(
  groups: readonly IProductOptionGroup[],
): IProductOptionGroup[] {
  const colorGroups = groups.filter(isColorGroup);
  const hasLegacyColorGroup = colorGroups.some((group) =>
    colorHex(group.label),
  );
  if (!hasLegacyColorGroup) return [...groups];

  const consumedGroups = new Set(colorGroups);
  const firstGroup = colorGroups[0];
  if (!firstGroup) return [...groups];

  const values = new Map<string, IProductOptionGroup['values'][number]>();
  for (const group of colorGroups) {
    const label = group.label.trim();
    const labelHex = colorHex(label);
    if (labelHex) {
      const value = label.toLowerCase();
      values.set(value, {
        label,
        value,
        priceModifierMinor: 0,
        hex: labelHex,
        isAvailable: true,
      });
    }

    for (const option of group.values) {
      const value = option.value.trim().toLowerCase();
      if (!value) continue;
      const hex =
        option.hex ?? colorHex(option.label) ?? colorHex(option.value);
      values.set(value, {
        ...option,
        ...(hex ? { hex } : {}),
      });
    }
  }

  const normalizedGroup: IProductOptionGroup = {
    key: firstGroup.key,
    label: firstGroup.key === 'colour' ? 'Colour' : 'Color',
    required: colorGroups.some((group) => group.required) || values.size > 1,
    values: [...values.values()],
  };
  let inserted = false;
  return groups.flatMap((group) => {
    if (!consumedGroups.has(group)) return [group];
    if (inserted) return [];
    inserted = true;
    return [normalizedGroup];
  });
}

export function findProductOptionGroup(
  groups: readonly IProductOptionGroup[],
  key: string,
): IProductOptionGroup | undefined {
  const exactMatch = groups.find((group) => group.key === key);
  if (exactMatch) return exactMatch;
  if (key !== 'color' && key !== 'colour') return undefined;
  return groups.find(isColorGroup);
}

function isColorGroup(group: IProductOptionGroup): boolean {
  return group.key === 'color' || group.key === 'colour';
}

function colorHex(label: string): string | undefined {
  return LEGACY_COLOR_HEX[label.trim().toLowerCase()];
}
