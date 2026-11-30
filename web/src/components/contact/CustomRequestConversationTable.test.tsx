import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CustomRequestConversationTable } from './CustomRequestConversationTable';

afterEach(cleanup);

describe('CustomRequestConversationTable', () => {
  it('shows studio updates as accessible two-column message rows', () => {
    render(
      <CustomRequestConversationTable
        entries={[
          {
            id: 'response-1',
            author: 'Dainty Bloom Studio',
            label: 'Request accepted',
            body: 'We can make this custom canvas for you.',
            createdAt: '2026-11-29T10:32:00.000Z',
            notificationFailed: true,
          },
        ]}
      />,
    );

    const table = screen.getByRole('table', {
      name: 'Messages and updates from the studio',
    });
    expect(
      within(table).getByRole('columnheader', { name: 'Studio update' }),
    ).toBeTruthy();
    expect(
      within(table).getByRole('columnheader', { name: 'Message' }),
    ).toBeTruthy();
    expect(
      within(table).getByRole('row', {
        name: /Request accepted Dainty Bloom Studio 29\/11\/2026 We can make this custom canvas for you/,
      }),
    ).toBeTruthy();
    expect(
      within(table).getByText(/email notification could not be sent/),
    ).toBeTruthy();
  });
});
