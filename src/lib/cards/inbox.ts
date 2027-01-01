// Files dropped on one page and read on the import page.
let waiting: File[] = [];

export const isCardFile = (f: File): boolean => /\.(png|json)$/i.test(f.name) || f.type === "image/png" || f.type === "application/json";
export function putInbox(files: File[]): void {
  waiting = files;
}
export function takeInbox(): File[] {
  const files = waiting;
  waiting = [];
  return files;
}
