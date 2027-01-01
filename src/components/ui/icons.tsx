const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M20 20l-4-4",
  back: "M15 5l-7 7 7 7",
  fwd: "M9 5l7 7-7 7",
  plus: "M12 5v14M5 12h14",
  next: "M6 5l7 7-7 7M13 5l7 7-7 7",
  log: "M5 6h14M5 12h14M5 18h9",
  mem: "M12 20s-7-4.600-7-10a4 4 0 0 1 7-2.600A4 4 0 0 1 19 10c0 5.400-7 10-7 10z",
  scene: "M3 19l6-9 4 6 3-4 5 7zM17 5a2 2 0 1 0 0 4a2 2 0 0 0 0-4",
  hide: "M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6zM12 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5",
  gear: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5a2 2 0 1 0 0 4a2 2 0 0 0 0-4M8 15a2 2 0 1 0 0 4a2 2 0 0 0 0-4",
  close: "M6 6l12 12M18 6L6 18",
  up: "M12 19V5M6 11l6-6 6 6",
  cut: "M6 3a3 3 0 1 0 0 6a3 3 0 0 0 0-6M6 15a3 3 0 1 0 0 6a3 3 0 0 0 0-6M20 4L8.500 15.500M14 14l6 6M8.500 8.500L12 12",
  wand: "M5 19L16 8M14 4v3M20 10h-3M19 4l-2 2",
  pic: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M9 8.500a1.500 1.500 0 1 0 0 3a1.500 1.500 0 0 0 0-3M21 16l-5-5-9 8",
  check: "M5 12.500l4.500 4.500L19 7.500",
  warn: "M12 4l9 16H3zM12 10v4M12 17v.1",
  down: "M6 9l6 6 6-6",
  edit: "M5 19l1-4L16 5l3 3L9 18z",
  redo: "M5 12a7 7 0 1 1 2 5M4 18v-5h5",
  fork: "M6 3a2 2 0 1 0 0 4a2 2 0 0 0 0-4M18 3a2 2 0 1 0 0 4a2 2 0 0 0 0-4M12 17a2 2 0 1 0 0 4a2 2 0 0 0 0-4M6 7c0 5 6 4 6 10M18 7c0 5-6 4-6 10",
  bin: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  more: "M4 12h12M11 7l5 5-5 5M20 6v12",
  save: "M12 4v11M7 11l5 5 5-5M5 20h14",
  help: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .8-1 1.700M12 16.500v.1",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: "none" }}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
