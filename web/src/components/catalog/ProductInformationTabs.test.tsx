import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProductInformationTabs } from './ProductInformationTabs';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('ProductInformationTabs', () => {
  it('shows shipping by default and switches between shipping and reviews', () => {
    render(
      <>
        <section id="description">A handmade ceramic vase.</section>
        <ProductInformationTabs
          shipping={<p>Delivery details</p>}
          reviews={<p>Customer reviews</p>}
        />
      </>,
    );

    expect(screen.getByText('A handmade ceramic vase.')).toBeTruthy();
    expect(screen.getByText('Delivery details')).toBeTruthy();
    expect(screen.queryByText('Customer reviews')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Description' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Reviews' }));
    expect(screen.queryByText('Delivery details')).toBeNull();
    expect(screen.getByText('Customer reviews')).toBeTruthy();
    expect(screen.getByText('A handmade ceramic vase.')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Shipping information' }),
    );
    expect(screen.queryByText('Customer reviews')).toBeNull();
    expect(screen.getByText('Delivery details')).toBeTruthy();
    expect(screen.getByText('A handmade ceramic vase.')).toBeTruthy();
  });

  it('opens the reviews panel when the review anchor is requested', () => {
    window.history.replaceState(null, '', '/product/example#reviews');

    render(
      <ProductInformationTabs
        shipping={<p>Delivery details</p>}
        reviews={<p>Customer reviews</p>}
      />,
    );

    expect(screen.getByText('Customer reviews')).toBeTruthy();
    expect(screen.queryByText('Delivery details')).toBeNull();
  });
});
