// The nightly invoice job. Nobody thinks of it, until it fails at two in the morning.
const surname = {
  customer_name: (o) => o.customer_name.split(' ').at(-1),
  customer: (o) => o.customer.last,
};
export const writeInvoices = (orders, reads) => orders.map((o) => `${surname[reads](o)}-${o.id}.pdf`);
