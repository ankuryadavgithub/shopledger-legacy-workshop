var test = require('node:test');
var assert = require('node:assert/strict');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var tax = require('../lib/tax');
var orders = require('../lib/orders');

function sampleItems() {
  return [
    { id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 },
    { id: 2, name: 'Ghee', sku: 'GHEE', hsn: '0405', price: 100, qty: 1 }
  ];
}

test('pricing uses HSN slabs and discounts taxable lines before GST', function () {
  var result = pricing.computeTotals(sampleItems(), 'WELCOME');

  assert.deepEqual({
    subtotal: result.subtotal,
    discount: result.discount,
    taxable: result.taxable,
    tax: result.tax,
    cgst: result.cgst,
    sgst: result.sgst,
    total: result.total
  }, {
    subtotal: 200,
    discount: 10,
    taxable: 190,
    tax: 16.15,
    cgst: 8.08,
    sgst: 8.07,
    total: 206.15
  });
  assert.deepEqual(result.lines.map(function (line) {
    return [line.gstPercent, line.discount, line.taxable, line.tax];
  }), [[5, 5, 95, 4.75], [12, 5, 95, 11.4]]);
});

test('invoice uses the same HSN slabs and post-discount taxable values as order pricing', function () {
  var result = invoice.computeInvoiceFigures({ items: sampleItems(), coupon: 'WELCOME' });

  assert.deepEqual({
    subtotal: result.subtotal,
    discount: result.discount,
    tax: result.tax,
    cgst: result.cgst,
    sgst: result.sgst,
    total: result.total
  }, { subtotal: 200, discount: 10, tax: 16.15, cgst: 8.08, sgst: 8.07, total: 206.15 });
  assert.deepEqual(result.rows.map(function (row) {
    return [row.gstPercent, row.lineTax];
  }), [[5, 4.75], [12, 11.4]]);
});

test('invoice total and GST match the recorded order total for discounted HSN items', function () {
  var items = sampleItems();
  var priced = pricing.computeTotals(items, 'WELCOME');
  var db = { nextOrderId: 1001, orders: [] };
  var order = orders.add(db, {
    items: items,
    coupon: 'WELCOME',
    subtotal: priced.subtotal,
    discount: priced.discount,
    tax: priced.tax,
    total: priced.total
  });
  var invoiceFigures = invoice.computeInvoiceFigures(order);
  var html = invoice.render(order);

  assert.equal(order.total, 206.15);
  assert.equal(invoiceFigures.total, order.total);
  assert.match(html, /Invoice Total<\/td><td class="r">₹206\.15/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('explicit gstRate accepts percentage values in pricing and invoice', function () {
  var item = { name: 'Explicit rate', price: 100, qty: 1, gstRate: 5 };

  assert.equal(tax.getRateForItem(item), 0.05);
  assert.equal(pricing.computeTotals([item], '').tax, 5);
  assert.equal(invoice.computeInvoiceFigures({ items: [item] }).tax, 5);
});
