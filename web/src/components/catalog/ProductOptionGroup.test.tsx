import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicProduct } from '@/lib/api/types';
import { ProductOptionGroup } from './ProductOptionGroup';

afterEach(cleanup);

const colors: PublicProduct['optionGroups'][number] = {
  key: 'colour',
  label: 'Colour',
  required: true,
  values: [
    {
      label: 'Lavender',
      value: 'lavender',
      priceModifierMinor: 0,
      hex: '#9D8DF1',
      isAvailable: true,
    },
    {
      label: 'Mint',
      value: 'mint',
      priceModifierMinor: 150,
      hex: '#A8E6CF',
      isAvailable: true,
    },
    {
      label: 'Peach',
      value: 'peach',
      priceModifierMinor: 0,
      hex: '#FFD3B6',
      isAvailable: false,
    },
  ],
};

describe('ProductOptionGroup', () => {
  it('shows accessible color swatches and disables unavailable colors', () => {
    const onChange = vi.fn();
    render(
      <ProductOptionGroup
        group={colors}
        currency="GBP"
        selectedValue="lavender"
        onChange={onChange}
      />,
    );

    expect(screen.getByText('Lavender')).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Lavender' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      screen
        .getByRole('button', { name: 'Peach, unavailable' })
        .hasAttribute('disabled'),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Mint/ }));
    expect(onChange).toHaveBeenCalledWith('mint');
  });

  it('does not show a placeholder instead of the available swatches', () => {
    render(
      <ProductOptionGroup group={colors} currency="GBP" onChange={vi.fn()} />,
    );

    expect(screen.queryByText('Choose a colour')).toBeNull();
    expect(screen.getByRole('button', { name: 'Lavender' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mint/ })).toBeTruthy();
  });
});
