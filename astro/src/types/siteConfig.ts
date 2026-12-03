export interface AccessibilityConfig {
  complianceStandard: string;
  contactEmail: string;
  phone: string;
}

export interface SiteConfig {
  name: string;
  legalName?: string; // legal entity name for schema.org (e.g. "Mailbox Plus of Ohio, LLC")
  tagline: string;
  description: string;
  domain: string;
  logo: string;
  contact: {
    phone: string;
    email: string;
    address: {
      street: string;
      city: string;
      state: string;
      zip: string;
      country: string;
    };
  };
  accessibility?: AccessibilityConfig;
  hours: Record<string, string>; // e.g. { monday: "9:00 AM - 6:00 PM", sunday: "Closed" }
  social?: Record<string, string>; // flexible for Facebook, Instagram, etc.
  geo: {
    lat: number;
    lng: number;
  };
  mapUrl?: string; // ✅ added for schema.ts
  areaServed?: string[]; // ✅ added for schema.ts
  knowsAbout?: string[]; // ✅ added for schema.ts
  aggregateRating?: {
    ratingValue: number;
    reviewCount: number;
    bestRating: number;
    worstRating: number;
  }; // ✅ added for LocalBusiness schema
  phoneFormatted?: string;
  phoneTelLink?: string;
  fullAddressSingleLine?: string;
  hoursSummary?: string;
}
