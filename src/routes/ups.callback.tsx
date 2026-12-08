import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { PRODUCT_NAME } from "@/lib/brand";

export const Route = createFileRoute("/ups/callback")({ component: UpsCallback });

function UpsCallback() {
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl(`${window.location.origin}/ups/callback`);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="px-6 py-5">
        <Link to="/">
          <Logo />
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-6 pb-24">
        <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">UPS Web Services</p>
        <h1 className="mt-2 font-display text-3xl font-medium">Callback registered</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          This is the Callback URL for {PRODUCT_NAME}. Paste it into the Callback URL field
          on developer.ups.com, then return here to save Client ID, secret, and
          shipper number.
        </p>
        <div className="mt-5 rounded-md border border-border bg-card px-3 py-3">
          <code className="block break-all font-mono text-xs leading-relaxed">{url || "…"}</code>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!url}
            onClick={async () => {
              await navigator.clipboard.writeText(url);
              toast.success("Callback URL copied");
            }}
          >
            Copy URL
          </Button>
          <Button asChild>
            <Link to="/ups-setup">Configure UPS</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/desk">Back to desk</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
