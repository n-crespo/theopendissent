import { ButtonHTMLAttributes } from "react";

const gradientClass =
  "inline-flex w-full items-center justify-center gap-2 rounded-full bg-linear-to-r from-logo-red via-logo-green to-logo-blue animate-shimmer bg-size-[200%_auto] px-4 py-2.5 text-sm font-semibold text-white cursor-pointer transition-all hover:brightness-110";

const Arrow = () => (
  <i className="bi bi-arrow-right transition-transform animate-bounceHorizontal"></i>
);

/** Full-width call to action, the primary button in the welcome modal. */
export const GradientButton = ({
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button className={gradientClass} {...props}>
    {children}
    <Arrow />
  </button>
);
