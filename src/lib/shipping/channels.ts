export const CHANNELS = [
  { id: "amazon", name: "Amazon", kind: "marketplace" },
  { id: "ebay", name: "eBay", kind: "marketplace" },
  { id: "etsy", name: "Etsy", kind: "marketplace" },
  { id: "walmart", name: "Walmart", kind: "marketplace" },
  { id: "shopify", name: "Shopify", kind: "store" },
  { id: "woocommerce", name: "WooCommerce", kind: "store" },
  { id: "square", name: "Square", kind: "store" },
  { id: "custom", name: "Custom store", kind: "store" },
] as const;

export type ChannelId = (typeof CHANNELS)[number]["id"];
export type ChannelKind = (typeof CHANNELS)[number]["kind"];

export function channelById(id: string): (typeof CHANNELS)[number] | null {
  return CHANNELS.find((c) => c.id === id) ?? null;
}

const SAMPLE_PREFIX: Record<ChannelId, string> = {
  amazon: "AMZ",
  ebay: "EBAY",
  etsy: "ETSY",
  walmart: "WMT",
  shopify: "SHP",
  woocommerce: "WOO",
  square: "SQ",
  custom: "ORD",
};

export function sampleChannelOrders(channel: string): Record<string, unknown>[] {
  const prefix = SAMPLE_PREFIX[channel as ChannelId] ?? "ORD";
  return [
    {
      externalId: `${prefix}-104821`,
      buyerName: "Mina Chen",
      email: "mina.chen@example.com",
      items: "Canvas tote × 1",
      weightLb: 1.2,
      lengthIn: 14,
      widthIn: 10,
      heightIn: 2,
      ship: {
        name: "Mina Chen",
        street1: "88 King St",
        street2: "Apt 4",
        city: "San Francisco",
        state: "CA",
        postalCode: "94107",
        phone: "4155550148",
        residential: true,
      },
    },
    {
      externalId: `${prefix}-104822`,
      buyerName: "Jonah Hale",
      email: "jonah.hale@example.com",
      items: "Desk lamp × 1",
      weightLb: 4.5,
      lengthIn: 16,
      widthIn: 10,
      heightIn: 8,
      ship: {
        name: "Jonah Hale",
        company: "Hale Studio",
        street1: "200 Park Ave",
        city: "New York",
        state: "NY",
        postalCode: "10166",
        phone: "2125550142",
        residential: false,
      },
    },
    {
      externalId: `${prefix}-104823`,
      buyerName: "Priya Shah",
      email: "priya.shah@example.com",
      items: "Notebook set × 2",
      weightLb: 2,
      lengthIn: 12,
      widthIn: 9,
      heightIn: 3,
      ship: {
        name: "Priya Shah",
        street1: "1600 Pennsylvania Ave NW",
        city: "Washington",
        state: "DC",
        postalCode: "20500",
        phone: "2025550199",
        residential: false,
      },
    },
  ];
}
