export function runReaders(
  orders: unknown,
  reads: { frontend: string; worker: string },
): Array<{ who: string; why: string }>;
