'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CatalogCard, Category } from '@/lib/api/types';
import { getProductImageAlt } from '@/lib/productImageAlt';

interface FeaturedCategory {
  category: Category;
  product: CatalogCard & {
    primaryImage: NonNullable<CatalogCard['primaryImage']>;
  };
}

export function HomeCategoryCarousel({
  categories,
}: {
  categories: FeaturedCategory[];
}) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const updateControls = () => {
      setCanScrollBack(track.scrollLeft > 2);
      setCanScrollForward(
        track.scrollLeft + track.clientWidth < track.scrollWidth - 2,
      );
    };

    updateControls();
    const resizeObserver = new ResizeObserver(updateControls);
    resizeObserver.observe(track);
    return () => resizeObserver.disconnect();
  }, [categories.length]);

  function scroll(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>(
      '.home-category-carousel__item',
    );
    const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
    track.scrollBy({
      left: direction * ((card?.offsetWidth ?? track.clientWidth / 2) + gap),
      behavior: 'smooth',
    });
  }

  return (
    <div className="home-category-carousel">
      {categories.length > 1 && (canScrollBack || canScrollForward) ? (
        <div
          className="home-category-carousel__controls"
          role="group"
          aria-label="Browse categories"
        >
          <button
            type="button"
            aria-label="Show previous categories"
            disabled={!canScrollBack}
            onClick={() => scroll(-1)}
          >
            <ArrowLeft aria-hidden="true" size={18} />
          </button>
          <button
            type="button"
            aria-label="Show more categories"
            disabled={!canScrollForward}
            onClick={() => scroll(1)}
          >
            <ArrowRight aria-hidden="true" size={18} />
          </button>
        </div>
      ) : null}
      <ul
        className="home-category-carousel__track"
        aria-label="Browse product categories"
        onScroll={(event) => {
          const track = event.currentTarget;
          setCanScrollBack(track.scrollLeft > 2);
          setCanScrollForward(
            track.scrollLeft + track.clientWidth < track.scrollWidth - 2,
          );
        }}
        ref={trackRef}
      >
        {categories.map(({ category, product }) => (
          <li className="home-category-carousel__item" key={category._id}>
            <Link
              className="home-category-card"
              href={`/category/${encodeURIComponent(category.slug)}`}
            >
              <div className="home-category-card__image">
                <Image
                  src={
                    product.primaryImage.variants.large ||
                    product.primaryImage.url
                  }
                  alt={getProductImageAlt(
                    product.title,
                    product.primaryImage.alt,
                  )}
                  fill
                  sizes="(max-width: 719px) 48vw, (max-width: 1023px) 32vw, 24vw"
                />
                <div className="home-category-card__image-title">
                  <h3>{category.name}</h3>
                </div>
              </div>
              <div className="home-category-card__body">
                <p>{category.description || `Discover ${category.name}.`}</p>
                <span className="home-category-card__action">
                  Explore collection
                  <span aria-hidden="true">
                    <ArrowRight size={17} />
                  </span>
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
