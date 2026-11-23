/** The numeric reference formula documented for approved POC use. */
export function numericPocCrn(registrationDigits: string, lotNumber: string): string {
  const base = registrationDigits + lotNumber.padStart(4, '0');
  const sum = Array.from(base).reverse().reduce((total, digit, index) => {
    const value = Number(digit) * (index % 2 === 0 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return base + ((10 - (sum % 10)) % 10);
}
