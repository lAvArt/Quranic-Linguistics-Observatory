import type { ReactNode } from "react";

/** The one icon family of the interface: 24-unit grid, 1.6 stroke, round ends. */
const PATHS = {
  quran: <path d="M12 6.5C10 5 7 4.5 3 4.5v14c4 0 7 .5 9 2 2-1.5 5-2 9-2v-14c-4 0-7 .5-9 2zM12 6.5v14" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  explore: <path d="M4 20h16M6.5 16.5v-5M12 16.5V4.5M17.5 16.5v-8" />,
  study: <path d="M12 4.5L2.5 9.5l9.5 5 9.5-5zM6.5 12v4.5c1.6 1.4 3.4 2 5.5 2s3.9-.6 5.5-2V12M21.5 9.5v5" />,
  quiz: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.8v.1" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  chevron: <path d="M6 9.5l6 6 6-6" />,
  sliders: <path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9M15 5.5v4M9 14.5v4" />,
  details: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.7v.1" /></>,
  table: <path d="M3.5 5h17v14h-17zM3.5 10h17M9.5 10v9" />,
  share: <path d="M12 15V4M8 7.5L12 3.5l4 4M5 13v6.5h14V13" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M10.3 3h3.4l.5 2.6 1.9 1.1 2.5-.9 1.7 2.9-2 1.75v2.1l2 1.75-1.7 2.9-2.5-.9-1.9 1.1-.5 2.6h-3.4l-.5-2.6-1.9-1.1-2.5.9-1.7-2.9 2-1.75v-2.1l-2-1.75 1.7-2.9 2.5.9 1.9-1.1z" />
    </>
  ),
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />,
  feedback: <path d="M4 5h16v11.5h-8L7.5 20v-3.5H4z" />,
  install: <path d="M12 4v11M8 11.5l4 4 4-4M5 19.5h14" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
