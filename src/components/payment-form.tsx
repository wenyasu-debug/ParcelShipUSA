import { useMemo, useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { cardBrand, luhnOk } from "@/lib/shipping/processor";
import { formatCents } from "@/lib/format";
import { PAYPAL_EMAIL } from "@/lib/brand";

export type CardDraft = {
  nameOnCard: string;
  pan: string;
  expiry: string;
  cvc: string;
  billingPostal: string;
};

const EMPTY: CardDraft = {
  nameOnCard: "",
  pan: "",
  expiry: "",
  cvc: "",
  billingPostal: "",
};

function formatPan(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 16);
  return d.replace(/(\d{4})(?=\d)/g, "$1 ");
}

function parseExpiry(raw: string): { month: number; year: number } | null {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  if (d.length < 4) return null;
  return { month: Number(d.slice(0, 2)), year: 2000 + Number(d.slice(2)) };
}

export function PaymentForm({
  amountCents,
  submitting,
  error,
  paypalEmail,
  onPaypal,
  onPay,
}: {
  amountCents: number;
  submitting: boolean;
  error: string | null;
  paypalEmail?: string | null;
  onPaypal?: () => void;
  onPay: (payload: {
    pan: string;
    expMonth: number;
    expYear: number;
    cvc: string;
    billingPostal: string;
    nameOnCard: string;
  }) => void;
}) {
  const [card, setCard] = useState<CardDraft>(EMPTY);
  const panDigits = card.pan.replace(/\D/g, "");
  const exp = parseExpiry(card.expiry);
  const brand = panDigits.length >= 4 ? cardBrand(panDigits) : "";
  const ready = useMemo(() => {
    return (
      card.nameOnCard.trim().length > 1 &&
      luhnOk(panDigits) &&
      exp != null &&
      /^\d{3,4}$/.test(card.cvc) &&
      card.billingPostal.replace(/\D/g, "").length >= 5
    );
  }, [card, panDigits, exp]);

  const payee = (paypalEmail ?? "").trim() || PAYPAL_EMAIL;

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!exp || !ready) return;
        onPay({
          pan: panDigits,
          expMonth: exp.month,
          expYear: exp.year,
          cvc: card.cvc,
          billingPostal: card.billingPostal,
          nameOnCard: card.nameOnCard.trim(),
        });
      }}
    >
      <div className="rounded-lg bg-ink p-4 text-paper">
        <div className="text-[11px] tracking-[0.18em] uppercase text-paper/60">Charge</div>
        <div className="font-display text-3xl font-medium tabular-nums">
          {formatCents(amountCents)}
        </div>
        <div className="mt-1 text-xs text-paper/70">
          Paid to PayPal {payee}. Labels generate only after PayPal confirms the payment.
        </div>
      </div>

      {onPaypal ? (
        <Button type="button" size="lg" disabled={submitting || amountCents <= 0} onClick={onPaypal}>
          {submitting ? "Opening PayPal…" : `Pay ${formatCents(amountCents)} with PayPal`}
        </Button>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Credit charges are assigned to {payee}. The card form below is only for a desk test and
        does not send money to PayPal.
      </p>

      <div className="grid gap-1.5">
        <Label htmlFor="cc-name">Name on card</Label>
        <Input
          id="cc-name"
          value={card.nameOnCard}
          onChange={(e) => setCard({ ...card, nameOnCard: e.target.value })}
          autoComplete="cc-name"
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="cc-number">Card number</Label>
        <div className="relative">
          <Input
            id="cc-number"
            inputMode="numeric"
            autoComplete="cc-number"
            value={card.pan}
            onChange={(e) => setCard({ ...card, pan: formatPan(e.target.value) })}
            placeholder="4242 4242 4242 4242"
            required
          />
          {brand ? (
            <span className="absolute top-1/2 right-3 -translate-y-1/2 text-[11px] tracking-wide uppercase text-faint">
              {brand}
            </span>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="cc-exp">Expiry</Label>
          <Input
            id="cc-exp"
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder="MM/YY"
            value={card.expiry}
            onChange={(e) => {
              const d = e.target.value.replace(/\D/g, "").slice(0, 4);
              setCard({ ...card, expiry: d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d });
            }}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="cc-cvc">CVC</Label>
          <Input
            id="cc-cvc"
            inputMode="numeric"
            autoComplete="cc-csc"
            value={card.cvc}
            onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, "").slice(0, 4) })}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="cc-zip">ZIP</Label>
          <Input
            id="cc-zip"
            inputMode="numeric"
            autoComplete="postal-code"
            value={card.billingPostal}
            onChange={(e) =>
              setCard({ ...card, billingPostal: e.target.value.replace(/\D/g, "").slice(0, 5) })
            }
            required
          />
        </div>
      </div>

      {error ? (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      ) : null}

      <Button type="submit" disabled={!ready || submitting} size="lg">
        {submitting ? "Verifying payment…" : `Pay ${formatCents(amountCents)}`}
      </Button>

      <p className="text-xs text-muted-foreground">
        Test cards: 4242 4242 4242 4242 succeeds. 4000 0000 0000 0002 is declined. Full card
        numbers are never stored.
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="justify-start px-0 text-muted-foreground"
        onClick={() =>
          setCard({
            nameOnCard: "Ada Lovelace",
            pan: "4242 4242 4242 4242",
            expiry: "12/28",
            cvc: "123",
            billingPostal: "98109",
          })
        }
      >
        Fill test card
      </Button>
    </form>
  );
}
