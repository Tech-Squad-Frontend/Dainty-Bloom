type CheckoutStep = 'cart' | 'details';

const steps: Array<{ id: CheckoutStep | 'payment'; label: string }> = [
  { id: 'cart', label: 'Your bag' },
  { id: 'details', label: 'Your details' },
  { id: 'payment', label: 'Payment' },
];

export function CheckoutProgress({ activeStep }: { activeStep: CheckoutStep }) {
  const activeIndex = steps.findIndex((step) => step.id === activeStep);

  return (
    <nav className="commerce-progress" aria-label="Checkout progress">
      <ol>
        {steps.map((step, index) => (
          <li
            className={[
              'commerce-progress__step',
              index < activeIndex ? 'is-complete' : '',
              index === activeIndex ? 'is-current' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            key={step.id}
            aria-current={index === activeIndex ? 'step' : undefined}
          >
            <span className="commerce-progress__number">{index + 1}</span>
            <span>{step.label}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
