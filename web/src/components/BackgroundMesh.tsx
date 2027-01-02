"use client";

export function BackgroundMesh() {
  return (
    <div
      aria-hidden="true"
      className="dotted-wave-canvas pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <svg
        className="dotted-wave-svg h-[120%] w-[120%] -translate-x-[6%] -translate-y-[6%]"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <pattern
            id="sumproof-dot-plate"
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2.5" cy="2.5" r="1.25" fill="var(--wave-dot)" />
          </pattern>
        </defs>

        <rect width="1440" height="900" fill="url(#sumproof-dot-plate)" />

        <g stroke="var(--wave-line)" strokeWidth="1.2" strokeDasharray="2 10" strokeLinecap="round">
          <path d="M-80 180 C 260 90, 540 270, 880 175 C 1140 100, 1320 205, 1540 145" />
          <path d="M-80 235 C 280 145, 560 325, 900 230 C 1160 155, 1340 260, 1540 200" />
          <path d="M-80 290 C 300 200, 580 380, 920 285 C 1180 210, 1360 315, 1540 255" />
          <path d="M-80 560 C 240 650, 540 470, 860 565 C 1120 640, 1300 535, 1540 595" />
          <path d="M-80 615 C 260 705, 560 525, 880 620 C 1140 695, 1320 590, 1540 650" />
          <path d="M-80 670 C 280 760, 580 580, 900 675 C 1160 750, 1340 645, 1540 705" />
        </g>
      </svg>
    </div>
  );
}
