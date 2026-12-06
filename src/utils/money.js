function toPaise(amountInRupees) {
  return Math.round((Number(amountInRupees) + Number.EPSILON) * 100);
}

function fromPaise(paise) {
  return Math.round(paise) / 100;
}

function roundCurrency(amount) {
  return fromPaise(toPaise(amount));
}

function formatINR(amount) {
  return `₹${roundCurrency(amount).toFixed(2)}`;
}

module.exports = {
  toPaise,
  fromPaise,
  roundCurrency,
  formatINR,
};
