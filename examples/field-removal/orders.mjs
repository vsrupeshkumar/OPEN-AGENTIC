// What the orders API answers. `serves` says which fields are in it, as its OpenAPI file does.
const orders = [
  { id: 1, total: 40, first: 'Ada', last: 'Byron' },
  { id: 2, total: 75, first: 'Alan', last: 'Turing' },
];
export const answer = (serves) =>
  orders.map((o) => ({
    id: o.id,
    total: o.total,
    ...(serves.customer_name ? { customer_name: `${o.first} ${o.last}` } : {}),
    ...(serves.customer ? { customer: { first: o.first, last: o.last } } : {}),
  }));
