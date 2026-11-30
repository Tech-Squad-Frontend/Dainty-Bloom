import { describe, expect, it } from 'vitest';
import { findCategoryBySlug } from './normalizers';
import type { Category } from './types';

const categories: Category[] = [
  {
    _id: 'root-id',
    name: '3D Printed Goods',
    slug: '3d-printed-goods',
    sortOrder: 1,
    productCount: 0,
    children: [
      {
        _id: 'child-id',
        name: 'Pet Bowl Stands',
        slug: 'pet-bowl-stands',
        sortOrder: 1,
        productCount: 0,
        children: [],
      },
    ],
  },
];

describe('findCategoryBySlug', () => {
  it('finds categories nested within the active category tree', () => {
    expect(findCategoryBySlug(categories, 'pet-bowl-stands')?.name).toBe(
      'Pet Bowl Stands',
    );
  });

  it('returns undefined when a category is absent from the active tree', () => {
    expect(findCategoryBySlug(categories, 'retired-category')).toBeUndefined();
  });
});
