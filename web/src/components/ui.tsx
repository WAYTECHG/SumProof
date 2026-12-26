import Link from "next/link";

export function Card({
  title,
  action,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={`glass-panel min-w-0 rounded-xl p-4 sm:p-5 ${className}`}
    >
      {(title || action) && (
        <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
          {title && (
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-ink">
              {title}
            </h2>
          )}
          {action && (
            <div className="ml-auto flex items-center gap-2">{action}</div>
          )}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function PageHead({
  title,
  description,
  right,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="ts-title text-[26px] text-ink sm:text-[30px]">
            {title}
          </h1>
          {description && (
            <p className="mt-1.5 max-w-[65ch] text-[15px] leading-[1.55] text-muted">
              {description}
            </p>
          )}
        </div>
        {right && (
          <div className="flex flex-wrap items-center gap-2.5">{right}</div>
        )}
      </div>
      {children}
    </div>
  );
}

const STATUS_STYLES = {
  good: {
    dot: "bg-good",
    text: "text-good",
  },
  warn: {
    dot: "bg-warn",
    text: "text-warn",
  },
  neutral: {
    dot: "bg-muted",
    text: "text-muted",
  },
} as const;

export function StatusText({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: keyof typeof STATUS_STYLES;
  children: React.ReactNode;
  className?: string;
}) {
  const style = STATUS_STYLES[tone];
  return (
    <span
      className={`inline-flex items-center gap-2 whitespace-nowrap text-[13.5px] font-medium ${style.text} ${className}`}
    >
      <span
        className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`}
        aria-hidden="true"
      />
      {children}
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-sunken/85 p-1"
    >
      {options.map((option) => {
        const selected = value === option.value;
        const stateCls = selected
          ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(18,28,45,0.08)]"
          : "font-[480] text-muted hover:text-ink";

        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={`tactile tabular rounded-md px-3 py-1.5 text-[13.5px] transition-[transform,background-color,color] duration-150 ${stateCls}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Button({
  children,
  onClick,
  tone = "secondary",
  href,
  disabled,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  tone?: "primary" | "secondary" | "warn";
  href?: string;
  disabled?: boolean;
  className?: string;
}) {
  if (tone === "primary") {
    const primaryCls = `ts-button ${className}`;
    if (href) {
      return (
        <Link href={href} className={primaryCls}>
          {children}
        </Link>
      );
    }
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={primaryCls}
      >
        {children}
      </button>
    );
  }

  const toneCls =
    tone === "warn"
      ? "border border-warn-line bg-warn-soft text-warn hover:border-warn"
      : "border border-line bg-surface text-ink hover:border-line-strong hover:bg-sunken/70";

  const buttonCls = [
    "tactile inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-4 py-2",
    "text-[14.5px] font-medium",
    "transition-[transform,background-color,border-color,color] duration-150",
    "disabled:cursor-not-allowed disabled:opacity-50",
    toneCls,
    className,
  ].join(" ");

  if (href) {
    return (
      <Link href={href} className={buttonCls}>
        {children}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={buttonCls}
    >
      {children}
    </button>
  );
}
