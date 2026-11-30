'use client';

import { useEffect, useState, type ReactNode } from 'react';

type ProductInformationTab = 'shipping' | 'reviews';

const tabOrder: ProductInformationTab[] = ['shipping', 'reviews'];

const tabLabels: Record<ProductInformationTab, string> = {
  shipping: 'Shipping information',
  reviews: 'Reviews',
};

export function ProductInformationTabs({
  shipping,
  reviews,
}: {
  shipping: ReactNode;
  reviews: ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<ProductInformationTab>('shipping');

  function selectTab(tab: ProductInformationTab) {
    setActiveTab(tab);
    if (tab === 'shipping' && window.location.hash === '#reviews') {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }

  useEffect(() => {
    const selectReviews = () => setActiveTab('reviews');
    const selectReviewsFromHash = () => {
      if (window.location.hash === '#reviews') setActiveTab('reviews');
    };

    selectReviewsFromHash();
    window.addEventListener('hashchange', selectReviewsFromHash);
    window.addEventListener('product:show-reviews', selectReviews);
    return () => {
      window.removeEventListener('hashchange', selectReviewsFromHash);
      window.removeEventListener('product:show-reviews', selectReviews);
    };
  }, []);

  return (
    <section
      className="product-information-tabs"
      id="reviews"
      aria-label="Product information"
    >
      <div
        className="product-tabs"
        role="group"
        aria-label="Product information"
      >
        {tabOrder.map((tab) => (
          <button
            aria-controls="product-information-panel"
            aria-pressed={activeTab === tab}
            id={`product-information-tab-${tab}`}
            key={tab}
            onClick={() => selectTab(tab)}
            type="button"
          >
            {tabLabels[tab]}
          </button>
        ))}
      </div>
      <div
        aria-labelledby={`product-information-tab-${activeTab}`}
        className="product-information-panel"
        id="product-information-panel"
        role="region"
        tabIndex={0}
      >
        {activeTab === 'shipping' ? shipping : reviews}
      </div>
    </section>
  );
}
