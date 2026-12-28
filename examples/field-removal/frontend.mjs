// The order page. It shows who an order is for.
const name = {
  customer_name: (o) => o.customer_name.toUpperCase(),
  customer: (o) => `${o.customer.first} ${o.customer.last}`.toUpperCase(),
};
export const showOrders = (orders, reads) =>
  orders.map((o) => `<li>${name[reads](o)}: $${o.total}</li>`).join('');
