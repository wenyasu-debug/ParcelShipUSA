/**
 * Card processor used until a live gateway (Stripe, etc.) is connected.
 * Never stores a PAN. Labels must only be released after status === "verified".
 */

export type ChargeInput = {
  pan: string;
  expMonth: number;
  expYear: number;
  cvc: string;
  amountCents: number;
  postalCode: string;
};

export type ChargeResult =
  | {
      ok: true;
      status: "verified";
      processorRef: string;
      brand: string;
      last4: string;
    }
  | {
      ok: false;
      status: "failed";
      reason: string;
      brand: string;
      last4: string;
    };

const DECLINE: Record<string, string> = {
  "4000000000000002": "Card declined by issuer.",
  "4000000000000069": "Insufficient funds.",
  "4000000000000127": "Incorrect CVC.",
  "4000000000000119": "Processing error. Try another card.",
};

export function luhnOk(pan: string): boolean {
  const digits = pan.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function cardBrand(pan: string): string {
  const d = pan.replace(/\D/g, "");
  if (/^4/.test(d)) return "visa";
  if (/^5[1-5]/.test(d) || /^2[2-7]/.test(d)) return "mastercard";
  if (/^3[47]/.test(d)) return "amex";
  if (/^6(?:011|5)/.test(d)) return "discover";
  return "card";
}

export function chargeCard(input: ChargeInput): ChargeResult {
  const pan = input.pan.replace(/\s+/g, "");
  const last4 = pan.slice(-4);
  const brand = cardBrand(pan);
  const now = new Date();
  const expYear = input.expYear < 100 ? 2000 + input.expYear : input.expYear;
  const expOk =
    expYear > now.getFullYear() ||
    (expYear === now.getFullYear() && input.expMonth >= now.getMonth() + 1);

  if (!luhnOk(pan)) {
    return { ok: false, status: "failed", reason: "Invalid card number.", brand, last4 };
  }
  if (input.expMonth < 1 || input.expMonth > 12 || !expOk) {
    return { ok: false, status: "failed", reason: "Card is expired.", brand, last4 };
  }
  if (!/^\d{3,4}$/.test(input.cvc)) {
    return { ok: false, status: "failed", reason: "Invalid security code.", brand, last4 };
  }
  if (input.amountCents < 1) {
    return { ok: false, status: "failed", reason: "Nothing to charge.", brand, last4 };
  }
  const declined = DECLINE[pan];
  if (declined) {
    return { ok: false, status: "failed", reason: declined, brand, last4 };
  }

  const processorRef = `ch_${Date.now().toString(36)}_${last4}_${input.amountCents}`;
  return { ok: true, status: "verified", processorRef, brand, last4 };
}
