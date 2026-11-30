import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type {
  AdminCategory,
  AdminMessageDetail,
  AdminMessageList,
} from '@/lib/api/types';
import { AdminMessagesManagement } from './AdminMessagesManagement';

const mocks = vi.hoisted(() => ({
  queryClient: {
    invalidateQueries: vi.fn().mockResolvedValue(undefined),
  },
  createCustomOffer:
    vi.fn<(input: { id: string; formData: FormData }) => void>(),
}));

const category: AdminCategory = {
  _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  name: 'General',
  slug: 'general',
  sortOrder: 0,
  isActive: true,
  productCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  children: [],
};

const message: AdminMessageDetail = {
  id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
  name: 'Emma Example',
  email: 'emma@example.test',
  customer: {
    id: 'cccccccccccccccccccccccc',
    name: 'Emma Example',
    email: 'emma@example.test',
  },
  orderNumber: null,
  subject: 'Custom canvas request',
  message: 'A custom design for a gift.',
  type: 'custom_3d_request',
  customRequestStatus: 'accepted',
  emailDeliveryStatus: 'not_required',
  requestDetails: null,
  quotedPriceMinor: null,
  quotedPriceCurrency: null,
  quoteNote: null,
  status: 'in_progress',
  assignedTo: null,
  hasAttachment: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  customOffer: null,
  customRequestResponses: [],
  order: null,
  attachment: null,
  replies: [],
};

const messageList: AdminMessageList = {
  items: [message],
  pagination: {
    page: 1,
    limit: 25,
    total: 1,
    totalPages: 1,
    hasNextPage: false,
  },
};

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => {
    if (queryKey[0] === 'admin-categories') {
      return {
        data: [category],
        isPending: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      };
    }
    return {
      data: queryKey[0] === 'admin-messages' ? messageList : message,
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
  },
  useMutation: () => ({
    mutate: mocks.createCustomOffer,
    isPending: false,
    isError: false,
    isSuccess: false,
    error: null,
    variables: null,
    data: null,
  }),
  useQueryClient: () => mocks.queryClient,
}));

vi.mock('@/components/admin', () => ({
  AdminConfirmDialog: ({
    open,
    title,
    children,
    onClose,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    onClose: () => void;
    onConfirm: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <p>{children}</p>
        <button onClick={onClose}>Cancel</button>
        <button onClick={onConfirm}>Confirm</button>
      </div>
    ) : null,
  AdminStatusBadge: () => <span />,
  PageHeader: ({
    title,
    description,
    actions,
  }: {
    title: string;
    description: string;
    actions?: ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      <p>{description}</p>
      {actions}
    </header>
  ),
}));

vi.mock('@/components/ui', () => ({
  Button: ({
    children,
    variant,
    size,
    loading,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: string;
    size?: string;
    loading?: boolean;
  }) => {
    void variant;
    void size;
    void loading;
    return <button {...props}>{children}</button>;
  },
  ErrorState: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <strong>{title}</strong>
      {children}
    </div>
  ),
}));

vi.mock('@/lib/api/client', () => ({
  api: {
    adminCategories: vi.fn(),
    adminMessages: vi.fn(),
    adminMessage: vi.fn(),
    deleteAdminMessage: vi.fn(),
    updateAdminMessage: vi.fn(),
    replyAdminMessage: vi.fn(),
    transitionAdminCustomRequest: vi.fn(),
    createAdminCustomOffer: vi.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Admin custom offer workspace', () => {
  function openFinalStep() {
    render(<AdminMessagesManagement />);
    fireEvent.click(
      screen.getByRole('button', { name: /build private offer/i }),
    );
    fireEvent.change(screen.getByLabelText('Offer title'), {
      target: { value: 'Personalised canvas' },
    });
    fireEvent.change(screen.getByLabelText('Agreed work description'), {
      target: {
        value: 'A personalised canvas created to the customer specifications.',
      },
    });
    fireEvent.change(screen.getByLabelText('Product category'), {
      target: { value: category._id },
    });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    fireEvent.change(screen.getByLabelText('Size and dimensions'), {
      target: { value: '30 by 40 centimetres' },
    });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
  }

  it('opens a focused, three-step offer flow and preserves earlier fields', () => {
    const { container } = render(<AdminMessagesManagement />);

    fireEvent.click(
      screen.getByRole('button', { name: /build private offer/i }),
    );

    expect(
      screen.getByRole('heading', { name: 'Build the offer' }),
    ).not.toBeNull();
    expect(
      container.querySelector('.admin-message-layout.is-offer-builder'),
    ).not.toBeNull();
    expect(screen.queryByRole('heading', { name: 'Messages' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Offer title'), {
      target: { value: 'Personalised canvas' },
    });

    fireEvent.change(screen.getByLabelText('Agreed work description'), {
      target: {
        value: 'A personalised canvas created to the customer specifications.',
      },
    });
    fireEvent.change(screen.getByLabelText('Product category'), {
      target: { value: category._id },
    });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    expect(
      container
        .querySelector('fieldset[data-offer-step="1"]')
        ?.hasAttribute('hidden'),
    ).toBe(false);
    expect(
      container.querySelector<HTMLInputElement>('[name="title"]')?.value,
    ).toBe('Personalised canvas');

    fireEvent.click(screen.getByRole('button', { name: /^back$/i }));
    expect(
      container
        .querySelector('fieldset[data-offer-step="0"]')
        ?.hasAttribute('hidden'),
    ).toBe(false);
    expect(
      container.querySelector<HTMLInputElement>('[name="title"]')?.value,
    ).toBe('Personalised canvas');
  });

  it('requires confirmation before deleting a custom request', () => {
    render(<AdminMessagesManagement />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(
      screen.getByRole('heading', { name: 'Delete custom request?' }),
    ).not.toBeNull();
    expect(screen.getByText(/permanently removes/i)).not.toBeNull();
  });

  it('explains missing final-step fields instead of silently blocking submission', () => {
    openFinalStep();

    fireEvent.click(
      screen.getByRole('button', { name: /create private offer/i }),
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'Complete these required fields',
    );
    expect(mocks.createCustomOffer).not.toHaveBeenCalled();
  });

  it('submits the completed offer with the normalized price', () => {
    openFinalStep();
    fireEvent.change(
      screen.getByLabelText('Agreed total price (GBP)', { exact: false }),
      { target: { value: '25.50' } },
    );
    fireEvent.change(screen.getByLabelText('Offer expiry', { exact: false }), {
      target: { value: '2030-01-01T10:00' },
    });
    const mockupInput = screen.getByLabelText(
      'Private product image or mockup',
      { exact: false },
    ) as HTMLInputElement;
    fireEvent.change(mockupInput, {
      target: {
        files: [new File(['mockup'], 'offer.png', { type: 'image/png' })],
      },
    });
    expect(mockupInput.files?.length).toBe(1);

    fireEvent.click(
      screen.getByRole('button', { name: /create private offer/i }),
    );

    expect(mocks.createCustomOffer).toHaveBeenCalledOnce();
    const submission = mocks.createCustomOffer.mock.calls[0]?.[0];
    expect(submission).toBeDefined();
    if (!submission) throw new Error('Offer submission was not captured.');
    expect(submission.id).toBe(message.id);
    expect(submission.formData.get('agreedPriceMinor')).toBe('2550');
    expect(submission.formData.get('currency')).toBe('GBP');
  });

  it('allows creating the offer without a mockup', () => {
    openFinalStep();
    fireEvent.change(
      screen.getByLabelText('Agreed total price (GBP)', { exact: false }),
      { target: { value: '25.50' } },
    );
    fireEvent.change(screen.getByLabelText('Offer expiry', { exact: false }), {
      target: { value: '2030-01-01T10:00' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /create private offer/i }),
    );

    expect(mocks.createCustomOffer).toHaveBeenCalledOnce();
    const submission = mocks.createCustomOffer.mock.calls[0]?.[0];
    expect(submission?.formData.get('file')).toBeNull();
  });
});
