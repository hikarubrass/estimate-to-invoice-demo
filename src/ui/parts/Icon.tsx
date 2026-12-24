const SHAPES = {
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  job: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  customer: 'M5 21V4h10v17M15 10h4v11M3 21h18M8 8h4M8 12h4M8 16h4',
  schedule: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  data: 'M12 3v11M8 10l4 4 4-4M4 15v5h16v-5',
  warn: 'M12 4 2.5 20h19zM12 10v5M12 17v.5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7v.5',
  lock: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',
  delete: 'M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5',
  back: 'm14 6-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12 5 5 9-10',
} as const;

export type IconName = keyof typeof SHAPES;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={SHAPES[name]} />
    </svg>
  );
}
