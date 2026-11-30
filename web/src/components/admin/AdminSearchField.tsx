'use client';

import { Search, X } from 'lucide-react';

export function AdminSearchField({
  id,
  label,
  placeholder,
  value,
  appliedValue = '',
  onChange,
  onSearch,
  onClear,
  className,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  appliedValue?: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  onClear: () => void;
  className?: string;
}) {
  const searchIsApplied =
    Boolean(value.trim()) && value.trim() === appliedValue.trim();

  return (
    <div className={`admin-search-field${className ? ` ${className}` : ''}`}>
      <label className="visually-hidden" htmlFor={id}>
        {label}
      </label>
      <div className="admin-search-field__control">
        <input
          id={id}
          className="input"
          type="text"
          inputMode="search"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSearch();
            }
          }}
        />
        {searchIsApplied ? (
          <button
            type="button"
            className="admin-search-field__action"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={onClear}
          >
            <X size={17} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="admin-search-field__action"
            aria-label={`Search ${label.toLowerCase()}`}
            onClick={onSearch}
          >
            <Search size={17} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
