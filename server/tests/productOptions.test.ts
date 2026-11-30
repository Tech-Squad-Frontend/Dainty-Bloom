import { describe, expect, it } from 'vitest';

import { calculateUnitPrice } from '../src/services/pricing.service';
import {
  findProductOptionGroup,
  normalizeProductOptionGroups,
} from '../src/utils/productOptions';

const legacyGroups = [
  { key: 'colour', label: 'Red', required: false, values: [] },
  { key: 'color', label: 'Blue', required: false, values: [] },
];

describe('product option normalization', () => {
  it('converts legacy color-named empty groups into selectable swatches', () => {
    expect(normalizeProductOptionGroups(legacyGroups)).toEqual([
      {
        key: 'colour',
        label: 'Colour',
        required: true,
        values: [
          {
            label: 'Red',
            value: 'red',
            priceModifierMinor: 0,
            hex: '#FF0000',
            isAvailable: true,
          },
          {
            label: 'Blue',
            value: 'blue',
            priceModifierMinor: 0,
            hex: '#0000FF',
            isAvailable: true,
          },
        ],
      },
    ]);
  });

  it('accepts normalized colors during server-side price validation', () => {
    const product = {
      basePriceMinor: 1800,
      optionGroups: legacyGroups,
      quantityPricing: [],
      minOrderQuantity: 1,
      maxOrderQuantity: 10,
      stock: {
        trackInventory: false,
        quantity: 0,
        lowStockThreshold: 0,
        allowBackorder: true,
        reserveBlanksForMadeToOrder: false,
      },
    };

    expect(
      calculateUnitPrice(product, [{ key: 'colour', value: 'red' }], 1)
        .unitPriceMinor,
    ).toBe(1800);
    expect(
      calculateUnitPrice(product, [{ key: 'colour', value: 'blue' }], 1)
        .unitPriceMinor,
    ).toBe(1800);
  });

  it('merges configured values with legacy color-named groups', () => {
    const configured = [
      {
        key: 'color',
        label: 'Color',
        required: true,
        values: [
          {
            label: 'Ocean blue',
            value: 'ocean-blue',
            priceModifierMinor: 0,
            hex: '#1C4E80',
            isAvailable: true,
          },
        ],
      },
      ...legacyGroups,
    ];

    expect(normalizeProductOptionGroups(configured)).toEqual([
      {
        key: 'color',
        label: 'Color',
        required: true,
        values: [
          {
            label: 'Ocean blue',
            value: 'ocean-blue',
            priceModifierMinor: 0,
            hex: '#1C4E80',
            isAvailable: true,
          },
          {
            label: 'Red',
            value: 'red',
            priceModifierMinor: 0,
            hex: '#FF0000',
            isAvailable: true,
          },
          {
            label: 'Blue',
            value: 'blue',
            priceModifierMinor: 0,
            hex: '#0000FF',
            isAvailable: true,
          },
        ],
      },
    ]);
  });

  it('keeps new color values and restores legacy choices beside them', () => {
    const updatedGroups = [
      {
        key: 'colour',
        label: 'Red',
        required: false,
        values: [
          {
            label: 'Green',
            value: 'green',
            priceModifierMinor: 0,
            hex: '#008000',
            isAvailable: true,
          },
        ],
      },
      { key: 'color', label: 'Blue', required: false, values: [] },
    ];

    expect(normalizeProductOptionGroups(updatedGroups)[0]?.values).toEqual([
      {
        label: 'Red',
        value: 'red',
        priceModifierMinor: 0,
        hex: '#FF0000',
        isAvailable: true,
      },
      {
        label: 'Green',
        value: 'green',
        priceModifierMinor: 0,
        hex: '#008000',
        isAvailable: true,
      },
      {
        label: 'Blue',
        value: 'blue',
        priceModifierMinor: 0,
        hex: '#0000FF',
        isAvailable: true,
      },
    ]);
    expect(
      calculateUnitPrice(
        {
          basePriceMinor: 1800,
          optionGroups: updatedGroups,
          quantityPricing: [],
          minOrderQuantity: 1,
          maxOrderQuantity: 10,
          stock: {
            trackInventory: false,
            quantity: 0,
            lowStockThreshold: 0,
            allowBackorder: true,
            reserveBlanksForMadeToOrder: false,
          },
        },
        [{ key: 'colour', value: 'green' }],
        1,
      ).unitPriceMinor,
    ).toBe(1800);
  });

  it('accepts cart selections saved with the previous color key', () => {
    const product = {
      basePriceMinor: 1800,
      optionGroups: [
        {
          key: 'color',
          label: 'Color',
          required: true,
          values: [
            {
              label: 'Green',
              value: 'green',
              priceModifierMinor: 0,
              hex: '#008000',
              isAvailable: true,
            },
          ],
        },
      ],
      quantityPricing: [],
      minOrderQuantity: 1,
      maxOrderQuantity: 10,
      stock: {
        trackInventory: false,
        quantity: 0,
        lowStockThreshold: 0,
        allowBackorder: true,
        reserveBlanksForMadeToOrder: false,
      },
    };

    expect(
      calculateUnitPrice(product, [{ key: 'colour', value: 'green' }], 1)
        .unitPriceMinor,
    ).toBe(1800);
    expect(
      findProductOptionGroup(
        normalizeProductOptionGroups(product.optionGroups),
        'colour',
      )?.key,
    ).toBe('color');

    const unavailableProduct = {
      ...product,
      optionGroups: product.optionGroups.map((group) => ({
        ...group,
        values: group.values.map((value) => ({
          ...value,
          isAvailable: false,
        })),
      })),
    };
    expect(() =>
      calculateUnitPrice(
        unavailableProduct,
        [{ key: 'colour', value: 'green' }],
        1,
      ),
    ).toThrow('Option "color" is invalid or unavailable');
  });
});
