'use client';

import Image from 'next/image';
import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Paperclip,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AdminConfirmDialog,
  AdminStatusBadge,
  PageHeader,
} from '@/components/admin';
import { Button, ErrorState } from '@/components/ui';
import { AdminSearchField } from '@/components/admin/AdminSearchField';
import { api, ApiError } from '@/lib/api/client';
import type {
  AdminMessageListItem,
  AdminMessageStatus,
  AdminMessageType,
  AdminCategory,
  CustomOfferProductType,
  CustomOfferSummary,
  CustomRequestStatus,
} from '@/lib/api/types';
import { CustomRequestDetailsTable } from '@/components/contact/CustomRequestDetailsTable';

const MESSAGE_TYPES: Array<{ value: '' | AdminMessageType; label: string }> = [
  { value: 'custom_3d_request', label: 'Custom requests' },
  { value: '', label: 'All messages' },
  { value: 'general', label: 'General enquiries' },
  { value: 'bulk_quote', label: 'Bulk quote requests' },
];

const MESSAGE_STATUSES: Array<{
  value: '' | AdminMessageStatus;
  label: string;
}> = [
  { value: '', label: 'All statuses' },
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'quoted', label: 'Quoted' },
  { value: 'resolved', label: 'Resolved' },
];

function formatDate(value: string | undefined): string {
  if (!value) return 'Not provided';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
}

function formatInboxDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return new Intl.DateTimeFormat(
    'en-GB',
    isToday ? { timeStyle: 'short' } : { dateStyle: 'medium' },
  ).format(date);
}

function messageInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?'
  );
}

function messageTypeLabel(type: AdminMessageType): string {
  if (type === 'custom_3d_request') return 'Custom request';
  if (type === 'bulk_quote') return 'Bulk quote';
  return 'General enquiry';
}

interface ConversationEntry {
  id: string;
  kind: 'customer' | 'staff' | 'decision';
  sender: string;
  body: string;
  createdAt: string;
  label?: string;
  delivery?: 'pending' | 'sent' | 'failed' | 'not_verified';
}

function customRequestStatusLabel(status: CustomRequestStatus | null): string {
  const labels: Record<CustomRequestStatus, string> = {
    submitted: 'Submitted',
    under_review: 'Under review',
    accepted: 'Accepted',
    declined: 'Declined',
    offer_created: 'Offer created',
    changes_requested: 'Changes requested',
    completed: 'Completed',
  };
  return status ? labels[status] : 'Not a custom request';
}

function notificationStatusLabel(
  status: 'pending' | 'sent' | 'failed' | 'not_verified',
): string {
  if (status === 'sent') return 'Email sent';
  if (status === 'failed') return 'Email failed — response remains saved';
  if (status === 'not_verified')
    return 'Email skipped — customer email is not verified';
  return 'Email pending';
}

function imagePurposeLabel(
  purpose: NonNullable<AdminMessageListItem['requestDetails']>['imagePurpose'],
): string {
  switch (purpose) {
    case 'no_image':
      return 'No image — idea described in the request';
    case 'my_design':
      return 'Customer design — intended for the custom product';
    case 'reference':
      return 'Reference image — inspiration for a unique result';
    case 'example':
      return 'Example image — customer explains desired details';
    default:
      return 'Purpose not specified (older request)';
  }
}

function emailDeliveryLabel(
  status: AdminMessageListItem['emailDeliveryStatus'],
) {
  const labels: Record<AdminMessageListItem['emailDeliveryStatus'], string> = {
    not_tracked: 'Not tracked (legacy enquiry)',
    not_required: 'Not sent for this request type',
    pending: 'Pending',
    sent: 'Accepted by SMTP (delivery not confirmed)',
    failed: 'Failed',
  };
  return labels[status];
}

const PRIVATE_OFFER_PRODUCT_TYPES: Array<{
  value: CustomOfferProductType;
  label: string;
}> = [
  { value: 'tshirt', label: 'T-shirt' },
  { value: 'mug', label: 'Mug' },
  { value: 'canvas_paint_yourself', label: 'Paint-it-yourself canvas' },
  { value: 'canvas_custom_print', label: 'Custom canvas print' },
  { value: 'three_d_printed', label: '3D-printed product' },
  { value: 'hoodie', label: 'Hoodie' },
  { value: 'canvas', label: 'Canvas' },
  { value: 'poster', label: 'Poster' },
  { value: 'tote_bag', label: 'Tote bag' },
  { value: 'banner', label: 'Banner' },
  { value: 'signage', label: 'Signage' },
  { value: 'accessory', label: 'Accessory' },
  { value: 'other', label: 'Other' },
];

function flattenActiveCategories(
  categories: AdminCategory[],
): Array<{ id: string; name: string }> {
  return categories.flatMap((category) => [
    ...(category.isActive ? [{ id: category._id, name: category.name }] : []),
    ...flattenActiveCategories(category.children),
  ]);
}

function formatOfferPrice(offer: CustomOfferSummary): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: offer.currency,
  }).format(offer.agreedPriceMinor / 100);
}

function offerStatusLabel(status: CustomOfferSummary['status']): string {
  const labels: Record<CustomOfferSummary['status'], string> = {
    available: 'Ready for customer review',
    reserved: 'Reserved',
    purchased: 'Purchased',
    expired: 'Expired',
    cancelled: 'Cancelled',
  };
  return labels[status];
}

type RequiredOfferField =
  HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function validateOfferStep(fieldset: HTMLFieldSetElement): string | null {
  const invalidFields = Array.from(
    fieldset.querySelectorAll<RequiredOfferField>('[required]'),
  ).filter((field) =>
    field instanceof HTMLInputElement && field.type === 'file'
      ? !field.files?.length
      : !field.validity.valid,
  );
  if (!invalidFields.length) return null;

  invalidFields[0]?.reportValidity();
  const labels = invalidFields
    .map((field) => field.closest('label')?.firstChild?.textContent?.trim())
    .filter((label): label is string => Boolean(label));
  return labels.length
    ? `Complete these required fields: ${labels.join(', ')}.`
    : 'Complete the required fields in this step.';
}

export function AdminMessagesManagement() {
  const [type, setType] = useState<'' | AdminMessageType>('custom_3d_request');
  const [status, setStatus] = useState<'' | AdminMessageStatus>('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    subject: string;
    type: AdminMessageType;
  } | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [offerBuilderOpen, setOfferBuilderOpen] = useState(false);
  const [offerStep, setOfferStep] = useState(0);
  const [customResponseMessage, setCustomResponseMessage] = useState('');
  const [customResponseError, setCustomResponseError] = useState('');
  const [offerFormError, setOfferFormError] = useState('');
  const queryClient = useQueryClient();
  const categories = useQuery({
    queryKey: ['admin-categories'],
    queryFn: api.adminCategories,
  });
  const availableCategories = flattenActiveCategories(categories.data ?? []);
  const filters = {
    page,
    limit: 25,
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(query ? { q: query } : {}),
  };
  const messages = useQuery({
    queryKey: ['admin-messages', filters],
    queryFn: () => api.adminMessages(filters),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const items = messages.data?.items ?? [];
  const activeId = items.some((item) => item.id === selectedId)
    ? selectedId
    : (items[0]?.id ??
      (messages.isPending || messages.isError ? selectedId : ''));
  const selectedMessage = useQuery({
    queryKey: ['admin-message', activeId],
    queryFn: () => api.adminMessage(activeId),
    enabled: Boolean(activeId),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
  const updateStatus = useMutation({
    mutationFn: (input: { id: string; status: AdminMessageStatus }) =>
      api.updateAdminMessage(input.id, { status: input.status }),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-messages'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin-message', variables.id],
        }),
      ]);
    },
  });
  const reply = useMutation({
    mutationFn: (input: {
      id: string;
      body: string;
      quotedPriceMinor?: number;
      note?: string;
    }) =>
      api.replyAdminMessage(input.id, {
        body: input.body,
        ...(input.quotedPriceMinor !== undefined
          ? { quotedPriceMinor: input.quotedPriceMinor }
          : {}),
        ...(input.note ? { note: input.note } : {}),
      }),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-messages'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin-message', variables.id],
        }),
      ]);
    },
  });
  const transitionCustomRequest = useMutation({
    mutationFn: (input: {
      id: string;
      status: Extract<
        CustomRequestStatus,
        'under_review' | 'accepted' | 'declined'
      >;
      message?: string;
    }) =>
      api.transitionAdminCustomRequest(input.id, {
        status: input.status,
        ...(input.message ? { message: input.message } : {}),
      }),
    onSuccess: async (_data, variables) => {
      setCustomResponseMessage('');
      setCustomResponseError('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-messages'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin-message', variables.id],
        }),
      ]);
    },
  });
  const createCustomOffer = useMutation({
    mutationFn: (input: { id: string; formData: FormData }) =>
      api.createAdminCustomOffer(input.id, input.formData),
    onSuccess: async (_offer, variables) => {
      setOfferFormError('');
      setOfferBuilderOpen(false);
      setOfferStep(0);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-messages'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin-message', variables.id],
        }),
        queryClient.invalidateQueries({
          queryKey: ['customer-custom-requests'],
        }),
      ]);
    },
  });
  const deleteMessage = useMutation({
    mutationFn: (id: string) => api.deleteAdminMessage(id),
    onSuccess: async (_result, id) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-messages'] });
      queryClient.removeQueries({ queryKey: ['admin-message', id] });
      setSelectedId('');
      setMobileDetailOpen(false);
      setDeleteTarget(null);
    },
  });
  const [replyValidationError, setReplyValidationError] = useState('');

  const detail = selectedMessage.data;
  const conversation: ConversationEntry[] = detail
    ? [
        {
          id: `request-${detail.id}`,
          kind: 'customer' as const,
          sender: detail.name,
          body:
            detail.type === 'custom_3d_request'
              ? detail.requestDetails?.description || detail.message
              : detail.message,
          createdAt: detail.createdAt,
          label:
            detail.type === 'custom_3d_request'
              ? 'Custom request'
              : 'Customer enquiry',
        },
        ...detail.customRequestResponses.map((response, index) => ({
          id: response.id ?? `decision-${index}-${response.createdAt}`,
          kind: 'decision' as const,
          sender: response.authorName ?? 'Dainty Bloom team',
          body: response.message,
          createdAt: response.createdAt,
          label: (
            {
              under_review: 'Under review',
              accepted: 'Request accepted',
              declined: 'Request declined',
              offer_created: 'Private offer ready',
              changes_requested: 'Customer requested changes',
            } as const
          )[response.status],
          delivery: response.notificationStatus,
        })),
        ...detail.replies.map((response, index) => ({
          id: response.id ?? `reply-${index}-${response.createdAt}`,
          kind: 'staff' as const,
          sender: response.authorName ?? 'Dainty Bloom team',
          body: response.body,
          createdAt: response.createdAt,
          label: 'Reply',
        })),
      ]
        .filter((entry) => entry.body.trim().length > 0)
        .sort(
          (left, right) =>
            new Date(left.createdAt).getTime() -
            new Date(right.createdAt).getTime(),
        )
    : [];

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applySearch();
  }

  function applySearch() {
    setQuery(search.trim());
    setPage(1);
  }

  function clearSearch() {
    setSearch('');
    setQuery('');
    setPage(1);
  }

  function submitCustomOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOfferFormError('');
    const currentStep = event.currentTarget.querySelector<HTMLFieldSetElement>(
      `[data-offer-step="${offerStep}"]`,
    );
    const validationMessage = currentStep
      ? validateOfferStep(currentStep)
      : 'The offer step could not be validated. Please go back and try again.';
    if (validationMessage) {
      setOfferFormError(validationMessage);
      return;
    }
    const formData = new FormData(event.currentTarget);
    const mockup = formData.get('file');
    if (mockup instanceof File && !mockup.name) formData.delete('file');
    const price = String(formData.get('agreedPrice') ?? '').trim();
    const priceParts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(price);
    if (!priceParts) {
      setOfferFormError('Enter a price with no more than two decimal places.');
      return;
    }
    const agreedPriceMinor =
      Number(priceParts[1]) * 100 +
      Number((priceParts[2] ?? '').padEnd(2, '0'));
    if (!Number.isSafeInteger(agreedPriceMinor) || agreedPriceMinor < 1) {
      setOfferFormError('The agreed total price must be greater than zero.');
      return;
    }
    formData.delete('agreedPrice');
    formData.set('agreedPriceMinor', String(agreedPriceMinor));
    formData.set('currency', 'GBP');
    createCustomOffer.mutate({ id: detail?.id ?? '', formData });
  }

  function continueOfferStep(form: HTMLFormElement | null) {
    if (!form) return;
    const currentStep = form.querySelector<HTMLFieldSetElement>(
      `[data-offer-step="${offerStep}"]`,
    );
    const validationMessage = currentStep
      ? validateOfferStep(currentStep)
      : 'The offer step could not be validated. Please go back and try again.';
    if (validationMessage) {
      setOfferFormError(validationMessage);
      return;
    }
    setOfferFormError('');
    setOfferStep((current) => Math.min(current + 1, 2));
  }

  const hasAdditionalFilters = Boolean(query || status);
  const emptyMessage =
    type === 'custom_3d_request' && !hasAdditionalFilters
      ? 'No custom product requests have been received.'
      : !type && !hasAdditionalFilters
        ? 'No messages yet.'
        : 'No messages match these filters.';

  return (
    <div className="admin-messages-page">
      <PageHeader
        title={offerBuilderOpen ? 'Create a private offer' : 'Messages'}
        description={
          offerBuilderOpen
            ? 'Prepare a clear, customer-specific offer in a few simple steps.'
            : 'A clear view of customer conversations and custom requests.'
        }
        actions={
          !offerBuilderOpen ? (
            <Button
              variant="secondary"
              aria-label="Refresh messages"
              onClick={() => {
                void Promise.all([
                  messages.refetch(),
                  ...(activeId ? [selectedMessage.refetch()] : []),
                ]);
              }}
            >
              <RefreshCw size={16} aria-hidden="true" /> Refresh
            </Button>
          ) : undefined
        }
      />

      {!offerBuilderOpen ? (
        <form className="admin-message-toolbar" onSubmit={submitSearch}>
          <AdminSearchField
            id="messages-search"
            label="Messages"
            placeholder="Name, email, subject or order number"
            value={search}
            appliedValue={query}
            onChange={setSearch}
            onSearch={applySearch}
            onClear={clearSearch}
          />
          <label className="admin-message-filter">
            Message type
            <select
              className="input"
              value={type}
              onChange={(event) => {
                const selection = MESSAGE_TYPES.find(
                  (option) => option.value === event.currentTarget.value,
                );
                if (selection) setType(selection.value);
                setPage(1);
              }}
            >
              {MESSAGE_TYPES.map((option) => (
                <option key={option.label} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-message-filter">
            Status
            <select
              className="input"
              value={status}
              onChange={(event) => {
                const selection = MESSAGE_STATUSES.find(
                  (option) => option.value === event.currentTarget.value,
                );
                if (selection) setStatus(selection.value);
                setPage(1);
              }}
            >
              {MESSAGE_STATUSES.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </form>
      ) : null}

      <div
        className={`admin-message-layout${mobileDetailOpen ? ' is-detail-open' : ''}${offerBuilderOpen ? ' is-offer-builder' : ''}`}
      >
        <section
          className="admin-panel admin-message-inbox"
          aria-labelledby="message-list-title"
        >
          <div className="admin-panel-heading">
            <div>
              <h2 id="message-list-title">Inbox</h2>
              <p>
                {messages.data
                  ? `${items.length} shown · ${messages.data.pagination.total} total`
                  : 'Customer conversations'}
              </p>
            </div>
          </div>
          {messages.isError ? (
            <div className="admin-message-state admin-message-state--error">
              <ErrorState title="Messages could not be loaded">
                {messages.error instanceof ApiError
                  ? messages.error.message
                  : messages.error instanceof Error
                    ? messages.error.message
                    : 'The message list is unavailable right now.'}
              </ErrorState>
              <Button
                variant="secondary"
                onClick={() => void messages.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : messages.isPending ? (
            <p className="admin-message-state" role="status">
              Loading messages…
            </p>
          ) : items.length ? (
            <ul className="admin-message-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`admin-message-list-item${item.id === activeId ? ' is-selected' : ''}`}
                    aria-pressed={item.id === activeId}
                    aria-label={`Open ${item.subject} from ${item.name}`}
                    onClick={() => {
                      setSelectedId(item.id);
                      setMobileDetailOpen(true);
                      setOfferBuilderOpen(false);
                      setOfferStep(0);
                    }}
                  >
                    <span
                      className="admin-message-list-item__avatar"
                      aria-hidden="true"
                    >
                      {messageInitials(item.name)}
                    </span>
                    <span className="admin-message-list-item__content">
                      <span className="admin-message-list-item__topline">
                        <strong>{item.name}</strong>
                        <time dateTime={item.createdAt}>
                          {formatInboxDate(item.createdAt)}
                        </time>
                      </span>
                      <span className="admin-message-list-item__subject">
                        {item.subject}
                      </span>
                      <span className="admin-message-list-item__preview">
                        {item.message}
                      </span>
                      <span className="admin-message-list-item__footer">
                        <AdminStatusBadge status={item.status} />
                        <small>{messageTypeLabel(item.type)}</small>
                        {item.hasAttachment ? (
                          <small className="admin-message-list-item__attachment">
                            <Paperclip size={13} aria-hidden="true" />
                            Attachment
                          </small>
                        ) : null}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-message-state" role="status">
              {emptyMessage}
            </p>
          )}
          {messages.data ? (
            <div className="admin-message-pagination">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <span>
                Page {messages.data.pagination.page} of{' '}
                {Math.max(1, messages.data.pagination.totalPages)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={!messages.data.pagination.hasNextPage}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </section>

        <section
          className={`admin-panel admin-message-detail${offerBuilderOpen ? ' is-offer-builder' : ''}`}
          aria-labelledby={
            offerBuilderOpen
              ? 'custom-offer-workspace-title'
              : 'message-detail-title'
          }
        >
          <button
            type="button"
            className="admin-message-back"
            onClick={() => setMobileDetailOpen(false)}
          >
            <ArrowLeft size={17} aria-hidden="true" />
            Back to inbox
          </button>
          {selectedMessage.isPending && activeId ? (
            <p role="status">Loading message details…</p>
          ) : selectedMessage.isError ? (
            <>
              <ErrorState title="Message details could not be loaded">
                {selectedMessage.error instanceof ApiError
                  ? selectedMessage.error.message
                  : selectedMessage.error instanceof Error
                    ? selectedMessage.error.message
                    : 'The selected message is unavailable right now.'}
              </ErrorState>
              <Button
                variant="secondary"
                onClick={() => void selectedMessage.refetch()}
              >
                Try again
              </Button>
            </>
          ) : detail ? (
            <>
              <header className="admin-message-detail__header">
                <div className="admin-message-detail__identity">
                  <p className="admin-message-detail__eyebrow">
                    {messageTypeLabel(detail.type)}
                  </p>
                  <h2 id="message-detail-title">{detail.subject}</h2>
                  <div className="admin-message-customer">
                    <span
                      className="admin-message-customer__avatar"
                      aria-hidden="true"
                    >
                      {messageInitials(detail.name)}
                    </span>
                    <span className="admin-message-customer__identity">
                      <strong>{detail.name}</strong>
                      <a href={`mailto:${detail.email}`}>{detail.email}</a>
                    </span>
                    <span className="admin-message-customer__received">
                      Received
                      <time dateTime={detail.createdAt}>
                        {formatDate(detail.createdAt)}
                      </time>
                    </span>
                  </div>
                </div>
                <div className="admin-message-detail__status">
                  <AdminStatusBadge status={detail.status} />
                  {detail.type === 'custom_3d_request' ? (
                    <span className="admin-message-custom-status">
                      Request ·{' '}
                      {customRequestStatusLabel(detail.customRequestStatus)}
                    </span>
                  ) : null}
                  {!offerBuilderOpen && detail.customOffer ? (
                    <span className="admin-operation-note">
                      This request cannot be deleted while its private offer
                      exists.
                    </span>
                  ) : !offerBuilderOpen ? (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={deleteMessage.isPending}
                      onClick={() =>
                        setDeleteTarget({
                          id: detail.id,
                          subject: detail.subject,
                          type: detail.type,
                        })
                      }
                    >
                      <Trash2 size={16} aria-hidden="true" />
                      Delete
                    </Button>
                  ) : null}
                </div>
              </header>
              <dl className="admin-message-fields">
                {detail.orderNumber ? (
                  <>
                    <dt>Order number</dt>
                    <dd>{detail.orderNumber}</dd>
                  </>
                ) : null}
                {detail.type === 'custom_3d_request' ? (
                  <>
                    <dt>Linked customer account</dt>
                    <dd>
                      {detail.customer
                        ? `${detail.customer.name} (${detail.customer.email})`
                        : 'No linked account (historical request)'}
                    </dd>
                  </>
                ) : null}
                {detail.type === 'general' ? (
                  <>
                    <dt>Owner email delivery</dt>
                    <dd>{emailDeliveryLabel(detail.emailDeliveryStatus)}</dd>
                  </>
                ) : null}
              </dl>

              <section
                className="admin-message-conversation"
                aria-labelledby="message-conversation-title"
              >
                <div className="admin-message-conversation__heading">
                  <div>
                    <h3 id="message-conversation-title">Conversation</h3>
                    <p>Customer messages and team updates, in order</p>
                  </div>
                  <span>
                    {conversation.length}{' '}
                    {conversation.length === 1 ? 'message' : 'messages'}
                  </span>
                </div>
                <ol className="admin-message-conversation__list">
                  {conversation.map((entry) => (
                    <li
                      key={entry.id}
                      className={`admin-message-bubble admin-message-bubble--${entry.kind}`}
                    >
                      <div className="admin-message-bubble__meta">
                        <strong>{entry.sender}</strong>
                        <span>{entry.label}</span>
                        <time dateTime={entry.createdAt}>
                          {formatDate(entry.createdAt)}
                        </time>
                      </div>
                      <p className="admin-message-body">{entry.body}</p>
                      {entry.delivery ? (
                        <small>{notificationStatusLabel(entry.delivery)}</small>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </section>

              {detail.requestDetails ? (
                <section
                  className="admin-message-request-details"
                  aria-labelledby="request-details-title"
                >
                  <h3 id="request-details-title">
                    Custom product request details
                  </h3>
                  <CustomRequestDetailsTable details={detail.requestDetails} />
                </section>
              ) : null}

              {detail.attachment ? (
                <p className="admin-message-attachment">
                  <strong>
                    Private attachment —{' '}
                    {imagePurposeLabel(
                      detail.requestDetails?.imagePurpose,
                    ).toLowerCase()}
                    :
                  </strong>{' '}
                  <a
                    href={`/api/admin/messages/${encodeURIComponent(detail.id)}/attachment`}
                  >
                    Download {detail.attachment.originalFilename}
                  </a>
                </p>
              ) : null}
              {detail.type === 'custom_3d_request' ? (
                <section
                  className={`admin-operation-actions admin-message-request-workflow${offerBuilderOpen ? ' is-offer-builder' : ''}`}
                  aria-labelledby={
                    offerBuilderOpen
                      ? 'custom-offer-workspace-title'
                      : 'custom-request-lifecycle-heading'
                  }
                >
                  {!offerBuilderOpen ? (
                    <>
                      <h3 id="custom-request-lifecycle-heading">
                        Custom request lifecycle
                      </h3>
                      <p>
                        Current status:{' '}
                        <strong>
                          {customRequestStatusLabel(detail.customRequestStatus)}
                        </strong>
                      </p>
                    </>
                  ) : null}
                  {detail.customOffer ? (
                    <section
                      className="admin-operation-actions"
                      aria-labelledby="custom-offer-detail-heading"
                    >
                      <h4 id="custom-offer-detail-heading">
                        Private offer ·{' '}
                        {offerStatusLabel(detail.customOffer.status)}
                      </h4>
                      <dl className="admin-message-fields">
                        <dt>Title</dt>
                        <dd>{detail.customOffer.product.title}</dd>
                        <dt>Description</dt>
                        <dd>{detail.customOffer.product.description}</dd>
                        <dt>Product type</dt>
                        <dd>{detail.customOffer.product.productType}</dd>
                        <dt>Agreed total price</dt>
                        <dd>{formatOfferPrice(detail.customOffer)}</dd>
                        <dt>Agreed quantity</dt>
                        <dd>{detail.customOffer.agreedQuantity}</dd>
                        <dt>Offer expiry</dt>
                        <dd>{formatDate(detail.customOffer.expiresAt)}</dd>
                        <dt>Specifications</dt>
                        <dd>
                          <ul>
                            {detail.customOffer.specifications.map(
                              (specification) => (
                                <li key={specification.label}>
                                  <strong>{specification.label}:</strong>{' '}
                                  {specification.value}
                                </li>
                              ),
                            )}
                          </ul>
                        </dd>
                      </dl>
                      {detail.customOffer.image ? (
                        <figure>
                          <Image
                            src={detail.customOffer.image.url}
                            alt={`Private offer mockup: ${detail.customOffer.image.originalFilename}`}
                            width={detail.customOffer.image.width ?? 800}
                            height={detail.customOffer.image.height ?? 600}
                            unoptimized
                          />
                          <figcaption>
                            Private mockup:{' '}
                            {detail.customOffer.image.originalFilename}
                          </figcaption>
                        </figure>
                      ) : null}
                      <p>
                        The private product is not available in public
                        catalogues, wishlist, cart, or checkout.
                      </p>
                    </section>
                  ) : null}
                  {detail.customRequestStatus === 'submitted' ||
                  detail.customRequestStatus === 'under_review' ? (
                    <>
                      <label>
                        Decision message to customer
                        <textarea
                          className="input"
                          rows={3}
                          maxLength={2000}
                          value={customResponseMessage}
                          onChange={(event) =>
                            setCustomResponseMessage(event.currentTarget.value)
                          }
                        />
                      </label>
                      <div className="button-row">
                        {detail.customRequestStatus === 'submitted' ? (
                          <Button
                            variant="secondary"
                            disabled={transitionCustomRequest.isPending}
                            onClick={() =>
                              transitionCustomRequest.mutate({
                                id: detail.id,
                                status: 'under_review',
                              })
                            }
                          >
                            Mark under review
                          </Button>
                        ) : null}
                        <Button
                          disabled={transitionCustomRequest.isPending}
                          onClick={() =>
                            transitionCustomRequest.mutate({
                              id: detail.id,
                              status: 'accepted',
                              ...(customResponseMessage.trim()
                                ? { message: customResponseMessage.trim() }
                                : {}),
                            })
                          }
                        >
                          Accept request
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={transitionCustomRequest.isPending}
                          onClick={() => {
                            if (!customResponseMessage.trim()) {
                              setCustomResponseError(
                                'Enter an explanatory message before declining.',
                              );
                              return;
                            }
                            transitionCustomRequest.mutate({
                              id: detail.id,
                              status: 'declined',
                              message: customResponseMessage.trim(),
                            });
                          }}
                        >
                          Decline request
                        </Button>
                      </div>
                      {customResponseError ? (
                        <p className="admin-operation-error" role="alert">
                          {customResponseError}
                        </p>
                      ) : null}
                      {transitionCustomRequest.isError &&
                      transitionCustomRequest.variables?.id === detail.id ? (
                        <p className="admin-operation-error" role="alert">
                          {transitionCustomRequest.error instanceof ApiError
                            ? transitionCustomRequest.error.message
                            : 'The request status could not be updated.'}
                        </p>
                      ) : null}
                      {transitionCustomRequest.isSuccess &&
                      transitionCustomRequest.variables?.id === detail.id ? (
                        <p role="status">
                          Request status saved.{' '}
                          {transitionCustomRequest.data.customRequestResponses.at(
                            -1,
                          )?.notificationStatus === 'failed'
                            ? 'The response email failed; the saved response is visible in the customer account.'
                            : 'The customer response is recorded.'}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                  {detail.customRequestStatus === 'accepted' &&
                  !detail.customOffer &&
                  detail.customer ? (
                    offerBuilderOpen ? (
                      <form
                        className="admin-operation-actions admin-message-offer-form"
                        noValidate
                        onSubmit={submitCustomOffer}
                      >
                        <div className="admin-message-offer-heading">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setOfferBuilderOpen(false);
                              setOfferStep(0);
                            }}
                          >
                            <ArrowLeft size={16} aria-hidden="true" />
                            Back to request
                          </Button>
                          <p className="admin-message-detail__eyebrow">
                            Private offer workspace
                          </p>
                          <h2 id="custom-offer-workspace-title">
                            Build the offer
                          </h2>
                          <p>
                            Prepare a private offer for {detail.customer.name}.
                            It will not be listed in the public shop.
                          </p>
                          <div className="admin-message-offer-context">
                            <span>Accepted request</span>
                            <strong>{detail.subject}</strong>
                            <small>
                              {detail.name} · {detail.email}
                            </small>
                          </div>
                        </div>

                        <ol
                          className="admin-message-offer-steps"
                          aria-label="Offer creation progress"
                        >
                          {[
                            'Product',
                            'Specifications',
                            'Price and delivery',
                          ].map((label, index) => (
                            <li
                              key={label}
                              aria-current={
                                offerStep === index ? 'step' : undefined
                              }
                              className={
                                offerStep === index
                                  ? 'is-current'
                                  : offerStep > index
                                    ? 'is-complete'
                                    : undefined
                              }
                            >
                              <span>{index + 1}</span>
                              {label}
                            </li>
                          ))}
                        </ol>

                        <fieldset
                          className="admin-message-offer-step"
                          data-offer-step="0"
                          hidden={offerStep !== 0}
                        >
                          <legend>Product and agreement</legend>
                          <p>Name the work and choose how it will be made.</p>
                          <label>
                            Offer title
                            <input
                              className="input"
                              name="title"
                              required
                              maxLength={200}
                            />
                          </label>
                          <label>
                            Agreed work description
                            <textarea
                              className="input"
                              name="description"
                              required
                              minLength={20}
                              maxLength={5000}
                              rows={4}
                            />
                          </label>
                          <label>
                            Product category
                            <select
                              className="input"
                              name="categoryId"
                              required
                              defaultValue=""
                            >
                              <option value="" disabled>
                                Select a category
                              </option>
                              {availableCategories.map((category) => (
                                <option key={category.id} value={category.id}>
                                  {category.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Product type
                            <select
                              className="input"
                              name="productType"
                              defaultValue="other"
                              required
                            >
                              {PRIVATE_OFFER_PRODUCT_TYPES.map(
                                (productType) => (
                                  <option
                                    key={productType.value}
                                    value={productType.value}
                                  >
                                    {productType.label}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                          {categories.isError ? (
                            <ErrorState title="Categories could not be loaded">
                              {categories.error instanceof ApiError
                                ? categories.error.message
                                : 'Reload the page and try again.'}
                            </ErrorState>
                          ) : null}
                        </fieldset>

                        <fieldset
                          className="admin-message-offer-step"
                          data-offer-step="1"
                          hidden={offerStep !== 1}
                        >
                          <legend>Specifications</legend>
                          <p>
                            Capture the agreed size, materials, and
                            personalisation.
                          </p>
                          <label>
                            Size and dimensions
                            <input
                              className="input"
                              name="size"
                              required
                              maxLength={200}
                            />
                          </label>
                          <label>
                            Colours
                            <input
                              className="input"
                              name="colours"
                              maxLength={300}
                            />
                          </label>
                          <label>
                            Materials
                            <input
                              className="input"
                              name="materials"
                              maxLength={300}
                            />
                          </label>
                          <label>
                            Personalisation details
                            <textarea
                              className="input"
                              name="personalisation"
                              maxLength={500}
                              rows={2}
                            />
                          </label>
                          <label>
                            Additional instructions
                            <textarea
                              className="input"
                              name="additionalInstructions"
                              maxLength={1000}
                              rows={2}
                            />
                          </label>
                          <label>
                            Agreed quantity
                            <input
                              className="input"
                              type="number"
                              name="agreedQuantity"
                              required
                              min={1}
                              max={10000}
                              step={1}
                              defaultValue={
                                detail.requestDetails?.quantity ?? 1
                              }
                            />
                          </label>
                        </fieldset>

                        <fieldset
                          className="admin-message-offer-step"
                          data-offer-step="2"
                          hidden={offerStep !== 2}
                        >
                          <legend>Price and delivery</legend>
                          <p>
                            Confirm the total and expiry. A private mockup is
                            optional.
                          </p>
                          <label>
                            Agreed total price (GBP)
                            <input
                              className="input"
                              type="number"
                              name="agreedPrice"
                              required
                              min="0.01"
                              max="1000000"
                              step="0.01"
                            />
                            <small className="admin-message-offer-hint">
                              Required to create the offer.
                            </small>
                          </label>
                          <label>
                            Offer currency
                            <input
                              className="input"
                              name="currency"
                              value="GBP"
                              readOnly
                            />
                          </label>
                          <label>
                            Offer expiry
                            <input
                              className="input"
                              type="datetime-local"
                              name="expiresAt"
                              required
                              min={new Date().toISOString().slice(0, 16)}
                            />
                            <small className="admin-message-offer-hint">
                              Required to create the offer.
                            </small>
                          </label>
                          <label>
                            Private product image or mockup
                            <input
                              className="input"
                              type="file"
                              name="file"
                              accept="image/jpeg,image/png,image/webp"
                            />
                            <small className="admin-message-offer-hint">
                              Optional. Uploads require malware scanning; leave
                              this blank while scanning is unavailable.
                            </small>
                          </label>
                        </fieldset>

                        {offerFormError ? (
                          <p className="admin-operation-error" role="alert">
                            {offerFormError}
                          </p>
                        ) : null}
                        {createCustomOffer.isError &&
                        createCustomOffer.variables?.id === detail.id ? (
                          <p className="admin-operation-error" role="alert">
                            {createCustomOffer.error instanceof ApiError
                              ? createCustomOffer.error.message
                              : 'The private offer could not be created.'}
                          </p>
                        ) : null}
                        <div className="admin-message-offer-navigation">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={offerStep === 0}
                            onClick={() =>
                              setOfferStep((current) =>
                                Math.max(current - 1, 0),
                              )
                            }
                          >
                            Back
                          </Button>
                          {offerStep < 2 ? (
                            <Button
                              type="button"
                              onClick={(event) =>
                                continueOfferStep(event.currentTarget.form)
                              }
                            >
                              Continue
                              <ArrowRight size={16} aria-hidden="true" />
                            </Button>
                          ) : (
                            <Button
                              type="submit"
                              disabled={
                                createCustomOffer.isPending ||
                                categories.isPending ||
                                availableCategories.length === 0
                              }
                              loading={createCustomOffer.isPending}
                            >
                              {createCustomOffer.isPending
                                ? 'Creating private offer…'
                                : 'Create private offer'}
                            </Button>
                          )}
                        </div>
                      </form>
                    ) : (
                      <div className="admin-message-offer-prompt">
                        <span className="admin-message-detail__eyebrow">
                          Next step
                        </span>
                        <h4>Prepare the private offer</h4>
                        <p>
                          Add the agreed product details, specifications, price,
                          and optional mockup in a guided setup.
                        </p>
                        <Button
                          type="button"
                          onClick={() => {
                            setOfferStep(0);
                            setOfferBuilderOpen(true);
                          }}
                        >
                          Build private offer
                          <ArrowRight size={16} aria-hidden="true" />
                        </Button>
                      </div>
                    )
                  ) : null}
                  {detail.customRequestStatus === 'accepted' &&
                  !detail.customer ? (
                    <p>
                      This historical request has no linked customer account, so
                      a private offer cannot be created.
                    </p>
                  ) : null}
                </section>
              ) : null}
              {!(
                detail.type === 'custom_3d_request' &&
                (detail.customRequestStatus === 'submitted' ||
                  detail.customRequestStatus === 'under_review')
              ) ? (
                <form
                  className="admin-operation-actions admin-message-composer"
                  key={`message-reply-${detail.id}`}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    const body = String(data.get('replyBody') ?? '').trim();
                    const priceText = String(
                      data.get('quotedPrice') ?? '',
                    ).trim();
                    const note = String(data.get('quoteNote') ?? '').trim();
                    let quotedPriceMinor: number | undefined;
                    if (priceText) {
                      if (!/^\d+(?:\.\d{1,2})?$/.test(priceText)) {
                        setReplyValidationError(
                          'Enter a non-negative quote with up to two decimal places.',
                        );
                        return;
                      }
                      const [whole, fraction = ''] = priceText.split('.');
                      const parsed =
                        Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
                      if (!Number.isSafeInteger(parsed)) {
                        setReplyValidationError(
                          'The quote amount is too large.',
                        );
                        return;
                      }
                      quotedPriceMinor = parsed;
                    }
                    setReplyValidationError('');
                    if (body) {
                      reply.mutate({
                        id: detail.id,
                        body,
                        ...(quotedPriceMinor !== undefined
                          ? { quotedPriceMinor }
                          : {}),
                        ...(note ? { note } : {}),
                      });
                    }
                  }}
                >
                  <h3>
                    {detail.replies.length ||
                    detail.customRequestResponses.length
                      ? 'Continue conversation'
                      : 'Reply to customer'}
                  </h3>
                  <label>
                    Reply
                    <textarea
                      className="input"
                      name="replyBody"
                      required
                      rows={5}
                      maxLength={10000}
                    />
                  </label>
                  <label>
                    Quote amount in GBP (optional)
                    <input
                      className="input"
                      name="quotedPrice"
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                    />
                  </label>
                  <label>
                    Quote note (optional)
                    <input
                      className="input"
                      name="quoteNote"
                      maxLength={2000}
                    />
                  </label>
                  <p className="admin-operation-note">
                    Replies use the configured email service. If delivery is
                    unavailable, the API reports an error.
                  </p>
                  <Button type="submit" disabled={reply.isPending}>
                    {reply.isPending ? 'Sending…' : 'Send reply'}
                  </Button>
                  {replyValidationError ? (
                    <p className="admin-operation-error" role="alert">
                      {replyValidationError}
                    </p>
                  ) : null}
                  {reply.isError && reply.variables?.id === detail.id ? (
                    <p className="admin-operation-error" role="alert">
                      {reply.error instanceof ApiError
                        ? reply.error.message
                        : 'The reply could not be sent.'}
                    </p>
                  ) : null}
                  {reply.isSuccess && reply.variables?.id === detail.id ? (
                    <p role="status">Reply sent.</p>
                  ) : null}
                </form>
              ) : null}
              <section
                className="admin-operation-actions"
                aria-labelledby="message-status-heading"
              >
                <h3 id="message-status-heading">Enquiry status</h3>
                <div className="button-row">
                  {(['new', 'in_progress', 'resolved'] as const).map(
                    (nextStatus) => (
                      <Button
                        key={nextStatus}
                        variant={
                          detail.status === nextStatus ? 'primary' : 'secondary'
                        }
                        disabled={
                          detail.status === nextStatus || updateStatus.isPending
                        }
                        onClick={() =>
                          updateStatus.mutate({
                            id: detail.id,
                            status: nextStatus,
                          })
                        }
                      >
                        {nextStatus === 'in_progress'
                          ? 'In progress'
                          : nextStatus.charAt(0).toUpperCase() +
                            nextStatus.slice(1)}
                      </Button>
                    ),
                  )}
                </div>
                {updateStatus.isError &&
                updateStatus.variables?.id === detail.id ? (
                  <p className="admin-operation-error" role="alert">
                    {updateStatus.error instanceof ApiError
                      ? updateStatus.error.message
                      : 'The message status could not be updated.'}
                  </p>
                ) : null}
                {updateStatus.isSuccess &&
                updateStatus.variables?.id === detail.id ? (
                  <p role="status">Message status updated.</p>
                ) : null}
              </section>
            </>
          ) : messages.isSuccess && !items.length ? (
            <p role="status">
              No message details are available because the inbox has no matching
              messages.
            </p>
          ) : (
            <p role="status">Select a message to view its details.</p>
          )}
        </section>
      </div>
      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteMessage.isPending) setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (deleteTarget && !deleteMessage.isPending) {
            deleteMessage.mutate(deleteTarget.id);
          }
        }}
        title={
          deleteTarget?.type === 'custom_3d_request'
            ? 'Delete custom request?'
            : 'Delete message?'
        }
      >
        <>
          This permanently removes “{deleteTarget?.subject ?? 'this message'}”
          and its unreferenced private attachment.
          {deleteMessage.isError ? (
            <span className="admin-operation-error" role="alert">
              {deleteMessage.error instanceof ApiError
                ? deleteMessage.error.message
                : 'The message could not be deleted.'}
            </span>
          ) : null}
        </>
      </AdminConfirmDialog>
    </div>
  );
}
