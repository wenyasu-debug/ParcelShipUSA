import { PAYPAL_EMAIL } from "@/lib/brand";

export function paypalCheckoutUrl(args: {
  email?: string | null;
  amountCents: number;
  itemName: string;
  custom: string;
  returnUrl: string;
  cancelUrl: string;
}): string {
  const email = (args.email ?? "").trim() || PAYPAL_EMAIL;
  const params = new URLSearchParams({
    cmd: "_xclick",
    business: email,
    item_name: args.itemName,
    amount: (args.amountCents / 100).toFixed(2),
    currency_code: "USD",
    no_shipping: "1",
    rm: "2",
    custom: args.custom,
    return: args.returnUrl,
    cancel_return: args.cancelUrl,
  });
  return `https://www.paypal.com/cgi-bin/webscr?${params.toString()}`;
}
