import { LogoMark } from "@/components/logo";
import { COMPANY_NAME, COMPANY_SHORT, PRODUCT_NAME } from "@/lib/brand";
import type { LabelSettings } from "@/lib/shipping/label-templates";
import type { LabelView } from "@/lib/shipping/label-view";

function Maxi({ dots, className }: { dots: boolean[][]; className?: string }) {
  return (
    <svg viewBox="0 0 15 15" className={className ?? "size-24"} aria-hidden="true">
      {dots.map((row, r) =>
        row.map((on, c) =>
          on ? <circle key={`${r}-${c}`} cx={c + 0.5} cy={r + 0.5} r={0.38} fill="currentColor" /> : null,
        ),
      )}
    </svg>
  );
}

function Barcode({ path, tracking }: { path: string; tracking: string }) {
  return (
    <div className="py-1">
      <svg viewBox="0 0 400 128" className="h-[1.35in] w-full" role="img" aria-label="Tracking barcode" shapeRendering="crispEdges">
        <path d={path} fill="currentColor" shapeRendering="crispEdges" />
      </svg>
      <div className="text-center font-mono text-[13px] tracking-wider">{tracking}</div>
    </div>
  );
}

export function UpsOfficialLayout({ view }: { view: LabelView }) {
  return (
    <div className="flex h-full flex-col bg-white font-sans text-black">
      <header className="bg-black px-3 py-2 text-white">
        <div className="text-[10px] font-bold tracking-[0.22em]">UPS</div>
        <div className="text-[1.45rem] leading-none font-black tracking-tight uppercase">{view.serviceUpper}</div>
      </header>
      <div className="px-3 pt-2 font-mono text-[12px] font-bold tracking-wide">{view.tracking}</div>
      <div className="mt-1 grid grid-cols-[1fr_84px] gap-2 px-3">
        <div className="min-w-0">
          <div className="text-[9px] font-bold tracking-[0.16em]">SHIP TO</div>
          <pre className="mt-1 font-sans text-[14px] leading-tight font-bold whitespace-pre-wrap">{view.toBlock}</pre>
        </div>
        <Maxi dots={view.dots} className="size-20" />
      </div>
      <div className="mt-1 text-center font-mono text-xs font-bold tracking-[0.12em]">{view.route}</div>
      <div className="px-2">
        <Barcode path={view.barcode} tracking={view.tracking} />
      </div>
      <div className="px-3">
        <div className="text-[9px] font-bold tracking-[0.16em]">SHIP FROM</div>
        <pre className="mt-0.5 font-sans text-[10px] leading-snug whitespace-pre-wrap">{view.fromBlock}</pre>
      </div>
      <footer className="mt-auto flex justify-between gap-2 border-t border-black px-3 py-1 font-mono text-[9px]">
        <span>BILLING P/P</span>
        <span>{view.weight}</span>
        <span>UPS</span>
      </footer>
    </div>
  );
}

export function FedexOfficialLayout({ view }: { view: LabelView }) {
  return (
    <div className="flex h-full flex-col bg-white font-sans text-black">
      <header className="flex items-end justify-between gap-2 border-b-4 border-black px-3 py-2">
        <div>
          <div className="text-[1.7rem] leading-none font-black tracking-tight">FedEx</div>
          <div className="text-[10px] font-bold tracking-[0.14em] uppercase">{view.serviceUpper}</div>
        </div>
        <div className="border-2 border-black px-2 py-1 text-right font-mono text-[10px] leading-tight">
          <div>{view.shipDate}</div>
          <div>{view.weight}</div>
        </div>
      </header>
      <div className="px-3 pt-2">
        <div className="text-[9px] font-bold tracking-[0.16em]">SHIP TO</div>
        <pre className="mt-1 font-sans text-[15px] leading-tight font-bold whitespace-pre-wrap">{view.toBlock}</pre>
      </div>
      <div className="mt-2 px-3 font-mono text-[11px] font-bold">TRK# {view.tracking}</div>
      <div className="px-2">
        <Barcode path={view.barcode} tracking={view.tracking} />
      </div>
      <div className="px-3">
        <div className="text-[9px] font-bold tracking-[0.16em]">FROM</div>
        <pre className="mt-0.5 font-sans text-[10px] leading-snug whitespace-pre-wrap">{view.fromBlock}</pre>
      </div>
      <footer className="mt-auto border-t border-black px-3 py-1 text-center font-mono text-[9px]">
        FEDEX · {view.serviceUpper}
      </footer>
    </div>
  );
}

export function UspsOfficialLayout({ view }: { view: LabelView }) {
  return (
    <div className="flex h-full flex-col bg-white font-sans text-black">
      <header className="flex items-stretch justify-between gap-2 border-b-2 border-black">
        <div className="min-w-0 px-3 py-2">
          <div className="text-[10px] font-bold tracking-[0.2em]">USPS</div>
          <div className="text-[1.15rem] leading-none font-black uppercase">{view.serviceUpper}</div>
        </div>
        <div className="flex w-28 shrink-0 flex-col items-center justify-center border-l-2 border-black px-1 text-center text-[9px] leading-tight font-bold">
          <div>U.S. POSTAGE</div>
          <div>PAID</div>
          <div className="font-normal">Commercial</div>
        </div>
      </header>
      <div className="px-3 pt-2">
        <div className="text-[9px] font-bold tracking-[0.16em]">SHIP TO</div>
        <pre className="mt-1 font-sans text-[15px] leading-tight font-bold whitespace-pre-wrap">{view.toBlock}</pre>
      </div>
      <div className="mt-2 px-3 text-[10px] font-bold tracking-[0.12em]">USPS TRACKING #</div>
      <div className="px-2">
        <Barcode path={view.barcode} tracking={view.tracking} />
      </div>
      <div className="px-3">
        <div className="text-[9px] font-bold tracking-[0.16em]">RETURN TO</div>
        <pre className="mt-0.5 font-sans text-[10px] leading-snug whitespace-pre-wrap">{view.fromBlock}</pre>
      </div>
      <footer className="mt-auto border-t border-black px-3 py-1 text-center font-mono text-[9px]">
        USPS · {view.weight}
      </footer>
    </div>
  );
}

export function StandardLayout({ view }: { view: LabelView }) {
  return (
    <div className="flex h-full flex-col bg-white p-3 font-sans text-black">
      <header className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold tracking-[0.18em]">{view.carrier}</div>
          <div className="mt-0.5 text-[1.35rem] leading-none font-bold tracking-tight uppercase">
            {view.serviceUpper}
          </div>
        </div>
        <div className="shrink-0 text-right font-mono text-[11px] leading-tight">
          <div>{view.shipDate}</div>
          <div>{view.weight}</div>
          <div>ZONE {view.zone}</div>
        </div>
      </header>
      <div className="mt-2 grid grid-cols-[1fr_88px] gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-bold tracking-[0.16em]">SHIP TO</div>
          <pre className="mt-1 font-sans text-[15px] leading-tight font-semibold whitespace-pre-wrap">
            {view.toBlock}
          </pre>
        </div>
        <Maxi dots={view.dots} className="size-20" />
      </div>
      <div className="mt-2 text-center font-mono text-sm font-bold tracking-[0.14em]">{view.route}</div>
      <Barcode path={view.barcode} tracking={view.tracking} />
      <div className="mt-2 min-w-0">
        <div className="text-[10px] font-bold tracking-[0.16em]">SHIP FROM</div>
        <pre className="mt-0.5 font-sans text-[11px] leading-snug whitespace-pre-wrap">{view.fromBlock}</pre>
      </div>
      <footer className="mt-auto border-t border-black pt-1 font-mono text-[10px] tracking-wide">
        BILLABLE {view.billableLb} LB · PREPAID · {view.carrier}
      </footer>
    </div>
  );
}

export function ClassicLayout({
  view,
  settings,
}: {
  view: LabelView;
  settings: LabelSettings;
}) {
  return (
    <div className="flex h-full flex-col p-3 font-sans">
      <header className="flex items-start justify-between border-b-2 border-current pb-2">
        <div className="min-w-0 pr-3">
          <div className="font-display text-[1.65rem] leading-none font-semibold tracking-tight uppercase">
            {view.service}
          </div>
          <div className="mt-1 text-[10px] tracking-[0.22em] uppercase">UPS · {COMPANY_SHORT}</div>
        </div>
        <div className="shrink-0 text-right font-mono text-[11px] leading-tight">
          <div>ZONE {view.zone}</div>
          <div>{view.shipDate}</div>
          <div>{view.weight}</div>
        </div>
      </header>
      <div className="mt-3 grid grid-cols-[1fr_96px] gap-2">
        <div className="min-w-0">
          <div className="text-[9px] tracking-[0.18em] uppercase opacity-60">Ship to</div>
          <pre className="mt-1 font-sans text-[13px] leading-snug whitespace-pre-wrap">{view.toBlock}</pre>
        </div>
        {settings.showMaxicode ? <Maxi dots={view.dots} /> : null}
      </div>
      <div className="mt-3">
        <div className="text-center font-mono text-xs tracking-[0.18em]">{view.route}</div>
        <Barcode path={view.barcode} tracking={view.tracking} />
      </div>
      {settings.showFrom ? (
        <div className="mt-3 min-w-0 text-[11px] leading-snug">
          <div className="text-[9px] tracking-[0.18em] uppercase opacity-60">Ship from</div>
          <pre className="mt-0.5 font-sans text-[11px] whitespace-pre-wrap">{view.fromBlock}</pre>
        </div>
      ) : null}
      <footer className="mt-auto flex items-end justify-between gap-2 pt-2 text-[9px] tracking-wide uppercase">
        <span>Billable {view.billableLb} lb · Prepaid</span>
        <span className="text-right">{settings.footer}</span>
      </footer>
    </div>
  );
}

export function BrandLayout({
  view,
  settings,
}: {
  view: LabelView;
  settings: LabelSettings;
}) {
  return (
    <div className="flex h-full flex-col font-sans">
      <header className="flex items-center gap-2 bg-ink px-3 py-2.5 text-paper">
        {settings.showLogo ? <LogoMark className="size-7" /> : null}
        <div className="min-w-0 leading-tight">
          <div className="truncate font-display text-sm font-medium tracking-tight">{COMPANY_NAME}</div>
          <div className="text-[9px] tracking-[0.2em] uppercase opacity-70">UPS · {COMPANY_SHORT}</div>
        </div>
      </header>
      <div className="flex flex-1 flex-col p-3">
        <div className="flex items-end justify-between gap-2 border-b-2 border-current pb-2">
          <div className="font-display text-[1.85rem] leading-none font-semibold tracking-tight uppercase">
            {view.service}
          </div>
          <div className="text-right font-mono text-[11px] leading-tight">
            <div>ZONE {view.zone}</div>
            <div>{view.weight}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-[1fr_88px] gap-2">
          <div className="min-w-0">
            <div className="text-[9px] tracking-[0.18em] uppercase opacity-60">Deliver to</div>
            <pre className="mt-1 font-sans text-[14px] leading-snug font-medium whitespace-pre-wrap">
              {view.toBlock}
            </pre>
          </div>
          {settings.showMaxicode ? <Maxi dots={view.dots} className="size-[88px]" /> : null}
        </div>
        <div className="mt-3">
          <div className="text-center font-mono text-xs tracking-[0.18em]">{view.route}</div>
          <Barcode path={view.barcode} tracking={view.tracking} />
        </div>
        {settings.showFrom ? (
          <div className="mt-3 text-[10px] leading-snug">
            <span className="tracking-[0.16em] uppercase opacity-60">From </span>
            {view.fromLines.join(" · ")}
          </div>
        ) : null}
        <div className="mt-auto pt-2 text-[9px] tracking-wide uppercase opacity-80">{settings.footer}</div>
      </div>
    </div>
  );
}

export function SplitLayout({
  view,
  settings,
}: {
  view: LabelView;
  settings: LabelSettings;
}) {
  return (
    <div className="flex h-full flex-col p-3 font-sans">
      <header className="flex items-center justify-between gap-2 border-b-2 border-current pb-2">
        <div className="flex min-w-0 items-center gap-2">
          {settings.showLogo ? <LogoMark className="size-6" /> : null}
          <div>
            <div className="font-display text-lg leading-none font-medium">{PRODUCT_NAME}</div>
            <div className="text-[9px] tracking-[0.2em] uppercase opacity-70">{COMPANY_SHORT}</div>
          </div>
        </div>
        <div className="text-right font-mono text-[10px] leading-tight">
          <div className="uppercase">{view.service}</div>
          <div>ZN {view.zone} · {view.weight}</div>
        </div>
      </header>
      <div className="mt-3 grid flex-1 grid-cols-2 gap-3">
        {settings.showFrom ? (
          <div className="min-w-0 border-r border-current/30 pr-3">
            <div className="text-[9px] tracking-[0.18em] uppercase opacity-60">From</div>
            <pre className="mt-1 font-sans text-[11px] leading-snug whitespace-pre-wrap">{view.fromBlock}</pre>
          </div>
        ) : (
          <div />
        )}
        <div className="min-w-0">
          <div className="text-[9px] tracking-[0.18em] uppercase opacity-60">To</div>
          <pre className="mt-1 font-sans text-[13px] leading-snug font-medium whitespace-pre-wrap">
            {view.toBlock}
          </pre>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] font-mono">
        <span>{view.route}</span>
        {settings.showMaxicode ? <Maxi dots={view.dots} className="size-14" /> : null}
      </div>
      <Barcode path={view.barcode} tracking={view.tracking} />
      <div className="pt-2 text-center text-[9px] tracking-wide uppercase">{settings.footer}</div>
    </div>
  );
}

export function BoldLayout({
  view,
  settings,
}: {
  view: LabelView;
  settings: LabelSettings;
}) {
  return (
    <div className="flex h-full flex-col p-3 font-sans">
      <div className="font-display text-[2.4rem] leading-[0.9] font-semibold tracking-tight uppercase">
        {view.service}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px]">
        <span>ZONE {view.zone}</span>
        <span>{view.shipDate}</span>
        <span>{view.weight}</span>
      </div>
      <div className="mt-3 flex gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[9px] tracking-[0.18em] uppercase opacity-60">Ship to</div>
          <pre className="mt-1 font-sans text-[15px] leading-snug font-medium whitespace-pre-wrap">
            {view.toBlock}
          </pre>
        </div>
        {settings.showMaxicode ? <Maxi dots={view.dots} className="size-20" /> : null}
      </div>
      <div className="mt-auto">
        <div className="text-center font-mono text-xs tracking-[0.18em]">{view.route}</div>
        <Barcode path={view.barcode} tracking={view.tracking} />
        {settings.showFrom ? (
          <div className="mt-2 truncate text-[10px]">{view.fromLines.join(" · ")}</div>
        ) : null}
        <div className="mt-1 text-[9px] tracking-wide uppercase opacity-80">{settings.footer}</div>
      </div>
    </div>
  );
}
