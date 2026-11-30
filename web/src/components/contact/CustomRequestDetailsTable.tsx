import type { ReactNode } from 'react';
import type { AdminMessageRequestDetails } from '@/lib/api/types';
import { formatDate } from '@/lib/utils/formatDate';

const imagePurposeLabels: Record<
  NonNullable<AdminMessageRequestDetails['imagePurpose']>,
  string
> = {
  no_image: 'No image — idea described in the request',
  my_design: 'Customer design — intended for the custom product',
  reference: 'Reference image — inspiration for a unique result',
  example: 'Example image — customer explains desired details',
};

function displayProductType(value: string): string {
  return value.replaceAll('_', ' ');
}

export function CustomRequestDetailsTable({
  details,
  fallbackDescription,
}: {
  details: AdminMessageRequestDetails | null;
  fallbackDescription?: string;
}) {
  if (!details) return null;

  const rows: Array<{ label: string; value: ReactNode }> = [
    ...(details.productName
      ? [{ label: 'Product name', value: details.productName }]
      : []),
    ...(details.productType
      ? [
          {
            label: 'Product type',
            value: [
              displayProductType(details.productType),
              details.otherProductType,
            ]
              .filter(Boolean)
              .join(' — '),
          },
        ]
      : []),
    ...((details.description ?? fallbackDescription)
      ? [
          {
            label: 'Request description',
            value: details.description ?? fallbackDescription,
          },
        ]
      : []),
    ...(details.approximateSize
      ? [{ label: 'Approximate size', value: details.approximateSize }]
      : []),
    ...(details.preferredColour
      ? [{ label: 'Preferred colour', value: details.preferredColour }]
      : []),
    ...(details.preferredMaterial
      ? [{ label: 'Preferred material', value: details.preferredMaterial }]
      : []),
    ...(details.quantity !== undefined
      ? [{ label: 'Quantity', value: String(details.quantity) }]
      : []),
    ...(details.budget
      ? [{ label: 'Budget range', value: details.budget }]
      : []),
    ...(details.neededByDate
      ? [{ label: 'Needed by', value: formatDate(details.neededByDate) }]
      : []),
    ...(details.imagePurpose
      ? [
          {
            label: 'Image purpose',
            value: imagePurposeLabels[details.imagePurpose],
          },
        ]
      : []),
    ...(details.phone
      ? [
          {
            label: 'Preferred contact number',
            value: <a href={`tel:${details.phone}`}>{details.phone}</a>,
          },
        ]
      : []),
  ];

  if (!rows.length) return null;

  return (
    <div className="custom-request-details-table-wrap">
      <table className="custom-request-details-table">
        <caption className="visually-hidden">
          Custom product request details
        </caption>
        <thead>
          <tr>
            <th scope="col">Detail</th>
            <th scope="col">Customer response</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
