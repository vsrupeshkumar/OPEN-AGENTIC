/** Three teams, three changes, one rule. Each change is fine, and so is each pair. */
import type { ReleaseFile } from './model';

export const PAYMENTS: ReleaseFile = {
  contextcourt: 'release/1',
  name: 'Payments, week 52',
  on: '2026-12-24',
  values: {
    'checkout.retry_window': {
      value: '30s',
      owner: 'Checkout Engineering',
      service: 'checkout',
      source: 'checkout/config.json',
      min: '5s',
    },
    'messages.max_queue_delay': {
      value: '10s',
      owner: 'Message Infrastructure',
      service: 'messages',
      source: 'messages/config.json',
      min: '1s',
    },
    'payments.dedup_retention': {
      value: '120s',
      owner: 'Payment Engineering',
      service: 'payments',
      source: 'payments/config.json',
    },
    'payments.safety_margin': {
      value: '10s',
      owner: 'Payment Engineering',
      service: 'payments',
      source: 'payments/config.json',
      fixed: true,
    },
  },
  rules: [
    {
      id: 'DEDUP-1',
      rule: 'payments.dedup_retention >= checkout.retry_window + messages.max_queue_delay + payments.safety_margin',
      owner: 'Payment Engineering',
      because:
        'A repeated payment message can arrive this late. If its record is gone by then, the customer pays twice.',
      source: 'payments/decisions.json',
    },
  ],
  changes: [
    {
      id: 'A',
      by: 'checkout-agent',
      owner: 'Checkout Engineering',
      why: 'Fewer failed checkouts when the bank is slow.',
      set: { 'checkout.retry_window': '70s' },
    },
    {
      id: 'B',
      by: 'messages-agent',
      owner: 'Message Infrastructure',
      why: 'Bigger batches cost less.',
      set: { 'messages.max_queue_delay': '35s' },
    },
    {
      id: 'C',
      by: 'payments-agent',
      owner: 'Payment Engineering',
      why: 'A smaller deduplication store.',
      set: { 'payments.dedup_retention': '100s' },
    },
  ],
};
/** The start and the end are both fine, and one of the two orders between them is not. */
export const RETENTION: ReleaseFile = {
  ...PAYMENTS,
  name: 'A longer retry window',
  values: {
    ...PAYMENTS.values,
    'payments.dedup_retention': { ...PAYMENTS.values['payments.dedup_retention'], value: '60s' },
  },
  changes: [
    {
      id: 'retry',
      by: 'checkout-agent',
      owner: 'Checkout Engineering',
      set: { 'checkout.retry_window': '70s' },
    },
    {
      id: 'retention',
      by: 'payments-agent',
      owner: 'Payment Engineering',
      set: { 'payments.dedup_retention': '100s' },
    },
  ],
};
