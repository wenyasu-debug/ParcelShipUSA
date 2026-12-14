export const COMPANY_NAME = "Parcelship USA";
export const COMPANY_SHORT = "Parcelship";
export const PRODUCT_NAME = "Parcelship USA";
export const SITE_DOMAIN = "Parcelshipusa.com";
export const SITE_URL = "https://parcelshipusa.com";
export const COMPANY_TAGLINE = "Lower your shipping cost! No Contract, $0 Monthly Fee";
export const CONTACT_EMAIL = "info@parcelshipusa.com";
export const CONTACT_PHONE = "(714) 888-4498";
export const CONTACT_PHONE_TEL = "+17148884498";
export const CONTACT_CITY = "Brea";
export const CONTACT_STATE = "California";

/** PayPal account that receives customer payments. */
export const PAYPAL_EMAIL = "emgwys@enhancedmerchandise.com";

/** The only account that receives the operator role. */
export const OPERATOR_EMAIL = "wenyasu@gmail.com";

export function isOperatorEmail(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === OPERATOR_EMAIL;
}
