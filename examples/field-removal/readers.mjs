// Run everything that reads the orders API's answer, and say what breaks.
import { showOrders } from './frontend.mjs';
import { writeInvoices } from './worker.mjs';

export function runReaders(orders, reads) {
  const broken = [];
  for (const [who, work] of [
    ['frontend', () => showOrders(orders, reads.frontend)],
    ['worker', () => writeInvoices(orders, reads.worker)],
  ])
    try {
      work();
    } catch (e) {
      broken.push({ who, why: e.message });
    }
  return broken;
}
