// Items without a price (custom items from a customer or the cart drawer). The counter prices them before billing.
export const PRICE_FIRST = 'Enter custom item price first';
export const needsPrice = i => i.n !== 'Delivery Charge' && !(i.p > 0);
// Every item line on an order, with where it is stored: list is 'items', 'extras' or 'added', b the batch, i the line.
export const priceRows = o => [
  ...(o.items || []).map((item, i) => ({ list: 'items', b: 0, i, item })),
  ...['extras', 'added'].flatMap(list => (o[list] || []).flatMap((x, b) => x.items.map((item, i) => ({ list, b, i, item }))))
];
export const hasUnpriced = o => priceRows(o).some(r => needsPrice(r.item));
