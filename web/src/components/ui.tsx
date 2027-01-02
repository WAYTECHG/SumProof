import Link from "next/link";

export function formatReceiptCode(id: number): string {
  return `RCPT-${String(id).padStart(4, "0")}`;
}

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
    <section className={`bento-card min-w-0 p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          {title && (
            <h2 className="text-[15.5px] font-semibold tracking-[-0.015em] text-ink">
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
      className={`inline-flex items-center gap-2 whitespace-nowrap text-[13px] font-semibold ${style.text} ${className}`}
    >
      <span
        className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`}
        aria-hidden="true"
      />
      {children}
    </span>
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
      : "border border-line bg-surface/90 text-ink hover:border-line-strong hover:bg-sunken";

  const buttonCls = [
    "tactile inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2",
    "text-[14px] font-medium",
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
