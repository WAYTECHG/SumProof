"use client";

export function KineticHeading({
  text,
  subtitle,
  className = "",
}: {
  text: string;
  subtitle?: string;
  className?: string;
}) {
  const words = text.split(" ");
  let charIndex = 0;

  return (
    <header className={`mx-auto mb-7 max-w-[760px] text-center ${className}`}>
      <h1
        aria-label={text}
        className="ts-title text-[32px] text-ink sm:text-[40px]"
      >
        {words.map((word, wIdx) => (
          <span
            key={`${word}-${wIdx}`}
            className="inline-block whitespace-nowrap"
          >
            {Array.from(word).map((ch, cIdx) => {
              const delayMs = charIndex * 20;
              charIndex += 1;
              return (
                <span
                  key={`${wIdx}-${cIdx}`}
                  aria-hidden="true"
                  className="kinetic-letter inline-block"
                  style={{ animationDelay: `${delayMs}ms` }}
                >
                  {ch}
                </span>
              );
            })}
            {wIdx < words.length - 1 && (
              <span aria-hidden="true" className="inline-block w-[0.26em]" />
            )}
          </span>
        ))}
      </h1>
      {subtitle && (
        <p className="mx-auto mt-2.5 max-w-[58ch] text-[15.5px] leading-[1.55] text-muted">
          {subtitle}
        </p>
      )}
    </header>
  );
}
