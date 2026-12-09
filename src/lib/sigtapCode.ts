/** Compare SIGTAP codes without changing the identifiers stored in clinical records. */
export const sigtapCodeKey = (code: string): string => {
  const value = String(code || "").trim();
  if (!/^[\d.\-\s]+$/.test(value)) return value;
  const digits = value.replace(/\D/g, "");
  return digits.length === 10 ? digits : value;
};

export const sigtapCodeLabel = (code: string): string => sigtapCodeKey(code);

export function sigtapCodeVariants(code: string): string[] {
  const original = code.trim();
  if (!original) return [];
  const digits = sigtapCodeKey(original);
  if (!/^\d{10}$/.test(digits)) return [original];
  const masked = `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 9)}-${digits[9]}`;
  return [...new Set([digits, masked, original])];
}

/** Prefer the official ten-digit row while keeping the original row untouched. */
export function uniqueSigtapCodes<T extends { codigo: string }>(items: T[]): T[] {
  const byCode = new Map<string, T>();
  for (const item of items) {
    const key = sigtapCodeKey(item.codigo);
    const current = byCode.get(key);
    if (!current || (item.codigo === key && current.codigo !== key)) byCode.set(key, item);
  }
  return [...byCode.values()];
}
