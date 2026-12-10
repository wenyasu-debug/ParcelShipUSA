import { Button } from "./ui/button";
import { formatCents } from "@/lib/format";
import { PAYPAL_EMAIL } from "@/lib/brand";

export function PaymentForm({
  amountCents,
  submitting,
  error,
  paypalEmail,
  onPaypal,
}: {
  amountCents: number;
  submitting: boolean;
  error: string | null;
  paypalEmail?: string | null;
  onPaypal: () => void;
}) {
  const payee = (paypalEmail ?? "").trim() || PAYPAL_EMAIL;

  return (
    <div className="grid gap-4">
      <div className="rounded-lg bg-ink p-4 text-paper">
        <div className="text-[11px] tracking-[0.18em] uppercase text-paper/60">Charge</div>
        <div className="font-display text-3xl font-medium tabular-nums">
          {formatCents(amountCents)}
        </div>
        <div className="mt-1 text-xs text-paper/70">
          Paid to PayPal {payee}. Labels generate only after PayPal confirms the payment.
        </div>
      </div>

      <Button type="button" size="lg" disabled={submitting || amountCents <= 0} onClick={onPaypal}>
        {submitting ? "Opening PayPal…" : `Pay ${formatCents(amountCents)} with PayPal`}
      </Button>

      {error ? (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        PayPal is the only payment method. The charge goes to {payee}.
      </p>
    </div>
  );
}
