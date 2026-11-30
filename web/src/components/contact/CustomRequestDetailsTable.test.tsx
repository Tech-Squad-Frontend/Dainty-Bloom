import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CustomRequestDetailsTable } from './CustomRequestDetailsTable';

afterEach(cleanup);

describe('CustomRequestDetailsTable', () => {
  it('presents custom request answers in labeled two-column rows', () => {
    render(
      <CustomRequestDetailsTable
        details={{
          productName: 'Mia canvas',
          productType: 'canvas_custom_print',
          approximateSize: '40 x 60 cm',
          preferredColour: 'Lavender',
          quantity: 2,
          imagePurpose: 'no_image',
        }}
        fallbackDescription="A Halloween scene with a girl in an abandoned home."
      />,
    );

    const table = screen.getByRole('table', {
      name: 'Custom product request details',
    });
    expect(
      within(table).getByRole('columnheader', { name: 'Detail' }),
    ).toBeTruthy();
    expect(
      within(table).getByRole('columnheader', {
        name: 'Customer response',
      }),
    ).toBeTruthy();
    expect(
      within(table).getByRole('row', {
        name: 'Approximate size 40 x 60 cm',
      }),
    ).toBeTruthy();
    expect(
      within(table).getByRole('row', {
        name: 'Request description A Halloween scene with a girl in an abandoned home.',
      }),
    ).toBeTruthy();
  });
});
