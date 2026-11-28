export function capitalizeNameInput(value: string): string {
  return value.replace(/(^|\s)([^\s])/g, (_, sep: string, ch: string) => `${sep}${ch.toLocaleUpperCase()}`);
}

export function formatPersonName(value: string): string {
  return capitalizeNameInput(value.trim());
}
