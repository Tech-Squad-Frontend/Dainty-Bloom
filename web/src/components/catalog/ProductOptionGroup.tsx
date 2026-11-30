import { formatMoney } from '@/lib/utils/formatMoney';
import type { PublicProduct } from '@/lib/api/types';

type ProductOptionGroupData = PublicProduct['optionGroups'][number];

function isColorOptionGroup(group: ProductOptionGroupData) {
  return /colou?r/i.test(`${group.key} ${group.label}`);
}

export function ProductOptionGroup({
  group,
  currency,
  selectedValue,
  onChange,
}: {
  group: ProductOptionGroupData;
  currency: string;
  selectedValue?: string;
  onChange: (value: string) => void;
}) {
  const selectedColor = isColorOptionGroup(group)
    ? group.values.find((item) => item.value === selectedValue)
    : undefined;

  return (
    <fieldset className="product-option-group">
      <legend>
        {group.label}
        {group.required ? (
          <span className="required-label">Required</span>
        ) : null}
        {selectedColor ? (
          <span className="selected-option-name">{selectedColor.label}</span>
        ) : null}
      </legend>
      {isColorOptionGroup(group) ? (
        <div
          aria-label={`Choose ${group.label.toLowerCase()}`}
          className="option-color-values"
          role="group"
        >
          {group.values.map((value) => (
            <button
              type="button"
              key={value.value}
              title={value.label}
              className={`option-color${selectedValue === value.value ? ' is-selected' : ''}`}
              aria-label={`${value.label}${value.isAvailable ? '' : ', unavailable'}${value.priceModifierMinor ? `, ${formatMoney(value.priceModifierMinor, currency)} price difference` : ''}`}
              aria-pressed={selectedValue === value.value}
              disabled={!value.isAvailable}
              onClick={() => onChange(value.value)}
            >
              <span
                className="option-color__swatch"
                style={{ backgroundColor: value.hex ?? '#E2E8F0' }}
              />
            </button>
          ))}
        </div>
      ) : !/size|capacity/i.test(`${group.key} ${group.label}`) &&
        group.values.length > 5 ? (
        <select
          aria-label={group.label}
          value={selectedValue ?? ''}
          required={group.required}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Choose {group.label.toLowerCase()}</option>
          {group.values.map((value) => (
            <option
              disabled={!value.isAvailable}
              key={value.value}
              value={value.value}
            >
              {value.label}
              {!value.isAvailable ? ' (Unavailable)' : ''}
              {value.priceModifierMinor
                ? ` (${value.priceModifierMinor > 0 ? '+' : ''}${formatMoney(value.priceModifierMinor, currency)})`
                : ''}
            </option>
          ))}
        </select>
      ) : (
        <div className="option-pill-values">
          {group.values.map((value) => (
            <button
              key={value.value}
              type="button"
              className={selectedValue === value.value ? 'is-selected' : ''}
              aria-pressed={selectedValue === value.value}
              disabled={!value.isAvailable}
              onClick={() => onChange(value.value)}
            >
              {value.label}
              {value.priceModifierMinor !== 0 ? (
                <small>
                  {value.priceModifierMinor > 0 ? '+' : ''}
                  {formatMoney(value.priceModifierMinor, currency)}
                </small>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
