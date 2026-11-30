import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminSearchField } from './AdminSearchField';

afterEach(cleanup);

describe('AdminSearchField', () => {
  it('searches a draft value and offers a clear action after it is applied', () => {
    const onSearch = vi.fn();
    const onClear = vi.fn();
    const onChange = vi.fn();

    const { rerender } = render(
      <AdminSearchField
        id="products-search"
        label="Products"
        placeholder="Search products"
        value="mugs"
        onChange={onChange}
        onSearch={onSearch}
        onClear={onClear}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Search products' }));
    expect(onSearch).toHaveBeenCalledOnce();

    rerender(
      <AdminSearchField
        id="products-search"
        label="Products"
        placeholder="Search products"
        value="mugs"
        appliedValue="mugs"
        onChange={onChange}
        onSearch={onSearch}
        onClear={onClear}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear products' }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('searches when Enter is pressed in the input', () => {
    const onSearch = vi.fn();

    render(
      <AdminSearchField
        id="products-search"
        label="Products"
        placeholder="Search products"
        value="mugs"
        onChange={vi.fn()}
        onSearch={onSearch}
        onClear={vi.fn()}
      />,
    );

    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Products' }), {
      key: 'Enter',
    });

    expect(onSearch).toHaveBeenCalledOnce();
  });
});
