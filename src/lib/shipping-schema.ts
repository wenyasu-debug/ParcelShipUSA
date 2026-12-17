import {
  COMPANY_NAME,
  CONTACT_CITY,
  CONTACT_EMAIL,
  CONTACT_PHONE_TEL,
  CONTACT_STATE,
  SITE_URL,
} from "@/lib/brand";

const BUSINESS_ID = `${SITE_URL}/#business`;

/** Schema.org graph for the shipping-label business. Safe to embed in a script tag. */
export function shippingStructuredData(): string {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": BUSINESS_ID,
        name: COMPANY_NAME,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/brand/parcelshipusa.png`,
        image: `${SITE_URL}/og.jpg`,
        email: CONTACT_EMAIL,
        telephone: CONTACT_PHONE_TEL,
        address: {
          "@type": "PostalAddress",
          addressLocality: CONTACT_CITY,
          addressRegion: "CA",
          addressCountry: "US",
        },
        areaServed: {
          "@type": "Country",
          name: "United States",
        },
      },
      {
        "@type": "Service",
        "@id": `${SITE_URL}/#shipping`,
        name: "Discounted UPS, USPS, and FedEx shipping labels",
        serviceType: "Parcel shipping",
        provider: { "@id": BUSINESS_ID },
        areaServed: { "@type": "Country", name: "United States" },
        description:
          "Save up to 70% off UPS, USPS, and FedEx shipping rates. No contract and no monthly fee. Pay with PayPal, then print a 4x6 or letter label.",
        audience: [
          { "@type": "BusinessAudience", name: "E-commerce sellers" },
          { "@type": "Audience", name: "Parcel shippers" },
        ],
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Carrier shipping labels",
          itemListElement: ["UPS", "USPS", "FedEx"].map((carrier) => ({
            "@type": "Offer",
            name: `${carrier} shipping label`,
            url: `${SITE_URL}/`,
            availability: "https://schema.org/InStock",
            priceCurrency: "USD",
            description: `${carrier} label price is quoted before purchase. No monthly fee.`,
            areaServed: "US",
            availableAtOrFrom: {
              "@type": "Place",
              address: {
                "@type": "PostalAddress",
                addressLocality: CONTACT_CITY,
                addressRegion: CONTACT_STATE,
                addressCountry: "US",
              },
            },
          })),
        },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: COMPANY_NAME,
        publisher: { "@id": BUSINESS_ID },
      },
    ],
  };
  return JSON.stringify(graph).replace(/</g, "\\u003c");
}
