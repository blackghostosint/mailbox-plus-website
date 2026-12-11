import type { Service } from '../../../types/services';
import { getImageObjectSchema } from '../../../utils/schema';

export const competePages: Service[] = [
  {
    id: 'mailbox-rental-mentor',
    internalLink: {
      parent: 'home-business',
      related: [
        'mailbox-rental',
        'digital-mailbox-rental',
        'private-mailbox-rental-concord-township',
        'package-receiving',
      ],
      priority: false,
    },
    ogImage: '/articles/pack-ship/dhl-drop-off-chardon-featured.webp',
    headJsonLd: getImageObjectSchema({
      contentUrl: '/articles/pack-ship/dhl-drop-off-chardon-featured.webp',
      name: 'Mailbox Rental in Mentor — Private Mailbox Serving Mentor, OH | Mailbox Plus',
      description: 'Mailbox Plus mailbox rental service for Mentor customers',
    }),
    category: 'mailbox-rentals',
    city: 'Mentor',
    serviceName:
      'Mailbox Rental in Mentor, OH --- Real Street Address | From $15/mo --- Mailbox Plus',
    slug: '/mailbox-rental-mentor',
    canonicalUrl: '/mailbox-rental-mentor/',
    pageTitle:
      'Mailbox Rental in Mentor, OH --- Real Street Address | From $15/mo --- Mailbox Plus',
    metaDescription:
      'Rent a private mailbox in Mentor, OH with a real street address. Secure USPS mail from $15/month and all-carrier package receiving from $25/month during store hours. Locally owned.',
    keywords:
      'mailbox rental Mentor OH, private mailbox Mentor Ohio, real street address Mentor OH, UPS Store alternative Mentor Ohio, PO Box alternative Mentor OH, package receiving service Mentor OH, mailbox rental near Mentor OH 44060, small business mailing address Mentor Ohio',
    heroTitle: 'Get a Real Street Address for Your Home or Business --- From Just $15/Month',
    heroSubtitle:
      'Stop using your home address for packages, business mail, and online orders. Mailbox Plus gives you a real Mentor-area street address. Personal mail plans start at $15/month, and $25+ & Business plans accept packages from all four carriers --- UPS, FedEx, USPS, and DHL --- at one counter. No PO Box. No hidden fees. No term commitment.',
    features: [
      {
        title: 'Real Street Address, Not a PO Box',
        description:
          'Your mailbox gives you a real street address. Use personal plans for home mail or Business plans for LLC filings and client invoices. On $25+ and Business plans, all 4 carriers deliver and we sign for deliveries if required.',
      },
      {
        title: 'All 4 Carriers at One Counter',
        description:
          'UPS, FedEx, USPS, and DHL deliver on $25+ and Business plans. You pick up from one counter during store hours. No more driving to three places to get your packages.',
      },
      {
        title: 'Clear Price, No Hidden Fees',
        description:
          "From $15/month. No application fee. No surprise charges. The UPS Store won't tell you their price online. We do.",
      },
      {
        title: 'Month-to-Month, No Lock-In',
        description:
          'Completely risk-free. Month-to-month, cancel anytime — no penalty, no term commitment, no paperwork.',
      },
      {
        title: '4-Hour Mail Notification ($25+ & Business)',
        description:
          "On $25+ and Business plans, you get text and email alerts within 4 hours of mail arrival so you know what's waiting before you drive over.",
      },
      {
        title: 'No More Porch Theft',
        description:
          'On $25+ and Business plans, packages are signed for if required and locked behind a secure counter, even when you are at work or out of town.',
      },
    ],
    content: [
      // ── H2: The UPS Store Alternative Comparison ──
      {
        heading: 'Mailbox Plus vs. The UPS Store in Mentor',
        body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed mb-6">The UPS Store has two Mentor locations, but both use the same corporate template. Here is how Mailbox Plus stacks up.</p><div class="overflow-x-auto my-6"><table class="w-full text-left border-collapse rounded-xl overflow-hidden shadow-sm"><thead class="bg-[var(--color-bg-secondary)]/80"><tr><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]"></th><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">Mailbox Plus</th><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">The UPS Store (Mentor)</th></tr></thead><tbody class="divide-y divide-[var(--color-border)]"><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Monthly price</th><td class="p-4 text-[var(--color-text-primary)] font-bold">From $15 --- shown online</td><td class="p-4 text-[var(--color-text-secondary)]">"Call for pricing"</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Contract</th><td class="p-4 text-[var(--color-text-primary)]">Month-to-month, cancel anytime</td><td class="p-4 text-[var(--color-text-secondary)]">Annual deal varies</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Carriers at one counter</th><td class="p-4 text-[var(--color-text-primary)]">UPS, FedEx, USPS, DHL (on $25+ & Business)</td><td class="p-4 text-[var(--color-text-secondary)]">UPS-focused</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Package alert</th><td class="p-4 text-[var(--color-text-primary)]">Within 4 hours (on $25+ & Business plans)</td><td class="p-4 text-[var(--color-text-secondary)]">Yes</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Risk-free</th><td class="p-4 text-[var(--color-text-primary)]">Completely — month-to-month, cancel anytime</td><td class="p-4 text-[var(--color-text-secondary)]">Not offered</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Locally owned</th><td class="p-4 text-[var(--color-text-primary)]">Yes --- Concord Township</td><td class="p-4 text-[var(--color-text-secondary)]">Corporate franchise</td></tr></tbody></table></div>`,
      },
      // ── H2: Audience Segments ──
      {
        heading: 'A Mailbox for Every Story',
        body: `<div class="grid gap-6 md:grid-cols-3 my-6"><div class="p-6 rounded-2xl bg-[var(--color-bg-secondary)]/80 border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2 text-lg">Small Business Owners</h4><p class="text-sm leading-relaxed text-[var(--color-text-secondary)] font-medium">Your home address is on every filing, every invoice, every shipping label. It hurts your image and your privacy. A Mailbox Plus address looks professional. On Business Small or Business Large plans, use it for your LLC, your website, and your business cards. No office rent needed.</p></div><div class="p-6 rounded-2xl bg-[var(--color-bg-secondary)]/80 border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2 text-lg">Remote Workers & Travelers</h4><p class="text-sm leading-relaxed text-[var(--color-text-secondary)] font-medium">You work from home or travel for work. When you leave, mail still shows up. On $25+ and Business plans, you get text and email alerts within 4 hours of mail arrival. Forward what you need. Hold the rest. Check your mail from your phone. Snowbirds: this is how you handle mail from the road.</p></div><div class="p-6 rounded-2xl bg-[var(--color-bg-secondary)]/80 border border-[var(--color-border)]"><h4 class="font-bold text-[var(--color-text-primary)] mb-2 text-lg">Residents Tired of Porch Theft</h4><p class="text-sm leading-relaxed text-[var(--color-text-secondary)] font-medium">Packages sit on your porch until you get home. Maybe one got stolen. With Mailbox Plus, on $25+ and Business plans, every package is signed for if required and locked up. Pick up after work or on weekends. $25/month is less than one stolen package.</p></div></div>`,
      },
      // ── H2: Pricing Table ──
      {
        heading: 'Simple Pricing. No Surprises.',
        body: `<div class="overflow-x-auto my-6"><table class="w-full text-left border-collapse rounded-xl overflow-hidden shadow-sm"><thead class="bg-[var(--color-bg-secondary)]/80"><tr><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">Tier</th><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">Monthly</th><th scope="col" class="p-4 font-semibold text-[var(--color-text-primary)]">Packages</th></tr></thead><tbody class="divide-y divide-[var(--color-border)]"><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Small · Mail Only</th><td class="p-4 text-[var(--color-text-primary)] font-bold">$15/mo</td><td class="p-4 text-[var(--color-text-secondary)]">Mail only</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Small · +10 Packages</th><td class="p-4 text-[var(--color-text-primary)] font-bold">$25/mo</td><td class="p-4 text-[var(--color-text-secondary)]">10 packages/mo, then $5 each</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Large · Mail Only</th><td class="p-4 text-[var(--color-text-primary)] font-bold">$30/mo</td><td class="p-4 text-[var(--color-text-secondary)]">Mail only</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Large · +10 Packages</th><td class="p-4 text-[var(--color-text-primary)] font-bold">$40/mo</td><td class="p-4 text-[var(--color-text-secondary)]">10 packages/mo, then $5 each</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Business Small</th><td class="p-4 text-[var(--color-text-primary)] font-bold">$35/mo</td><td class="p-4 text-[var(--color-text-secondary)]">10 packages/mo, then $5 each · up to 3 recipients</td></tr><tr><th scope="row" class="p-4 text-[var(--color-text-primary)] font-medium text-left">Business Large</th><td class="p-4 text-[var(--color-text-primary)] font-bold">$50/mo</td><td class="p-4 text-[var(--color-text-secondary)]">25 packages/mo, then $5 each · free notary + 1 forwarding batch/mo</td></tr></tbody></table></div><p class="text-sm text-[var(--color-text-muted)] italic">Month-to-month — no term commitment. 4-hour text &amp; email alerts and all-carrier package acceptance are included on $25+ and Business plans (Mail-Only tiers are bare). Key deposit: $5.00 (refundable).</p>`,
      },
      // ── H2: 3-Step Setup ──
      {
        heading: 'Get Your Mentor Mailbox in 3 Steps',
        body: `<div class="grid gap-6 md:grid-cols-3 my-6"><div class="p-6 rounded-2xl bg-[var(--color-bg-secondary)]/80 border border-[var(--color-border)]"><div class="font-bold text-[var(--color-primary)] mb-2 text-lg">1. Fill out USPS Form 1583</div><p class="text-sm leading-relaxed text-[var(--color-text-secondary)] font-medium">One page. We have copies at the counter.</p></div><div class="p-6 rounded-2xl bg-[var(--color-bg-secondary)]/80 border border-[var(--color-border)]"><div class="font-bold text-[var(--color-primary)] mb-2 text-lg">2. Bring 2 Forms of ID</div><p class="text-sm leading-relaxed text-[var(--color-text-secondary)] font-medium">One photo ID plus one proof of current address (lease, mortgage, or home or vehicle insurance policy — no utility bills).</p></div><div class="p-6 rounded-2xl bg-[var(--color-bg-secondary)]/80 border border-[var(--color-border)]"><div class="font-bold text-[var(--color-primary)] mb-2 text-lg">3. Start Today</div><p class="text-sm leading-relaxed text-[var(--color-text-secondary)] font-medium">Your new Mentor-area mailbox is active right away.</p></div></div>`,
      },
      // ── H2: Local Area ──
      {
        heading: 'Serving Mentor and All of Lake County',
        body: `<p class="text-lg text-[var(--color-text-primary)] leading-relaxed">Located at 7554 Fredle Drive, Concord Township — just off Mentor Avenue near Great Lakes Mall. We serve Little Mountain, Mentor-on-the-Lake, Headlands, and Mentor Lagoons. About 5 minutes from Great Lakes Mall and an 8-minute drive from central Mentor.</p><p class="text-lg text-[var(--color-text-primary)] leading-relaxed mt-4">Whether you're a small business owner needing a professional address, a remote worker managing mail from the road, or a resident tired of porch theft — <a href="/home-business/mailbox-rental/" class="text-[var(--color-primary)] hover:underline">Mailbox Plus</a> is your Mentor-area mailbox solution. No lock-in. Month-to-month. Completely risk-free. And when it's time to ship, we take <a href="/pack-ship/package-drop-offs/" class="text-[var(--color-primary)] hover:underline">drop-offs for all four carriers</a> at the same counter.</p>`,
      },
    ],
    faqs: [
      {
        question: 'How far is Mailbox Plus from Mentor?',
        answer:
          'About 5 minutes from Great Lakes Mall. We are at 7554 Fredle Drive in Concord Township, just off Mentor Avenue. An 8-minute drive from central Mentor.',
      },
      {
        question: 'Can I use this address for my LLC?',
        answer:
          'Yes — on our Business Small and Business Large plans. This is a real street address, not a PO Box; use it for Ohio LLC filings, IRS forms, and client invoices.',
      },
      {
        question: 'Do you take packages from UPS, FedEx, USPS, and DHL?',
        answer:
          'Yes, on $25+ and Business plans we accept packages from UPS, FedEx, USPS, and DHL, and we sign for your deliveries if required.',
      },
      {
        question: 'What is the difference between this and a PO Box at the Mentor Post Office?',
        answer:
          'A PO Box only gets USPS mail. FedEx and UPS will not deliver there. With Mailbox Plus, $25+ and Business plans accept all four carriers and include 4-hour text and email alerts.',
      },
      {
        question: 'Can you forward my mail when I travel?',
        answer:
          'Yes. See every envelope scan in our digital portal. Tell us what to forward and where. We ship it to you.',
      },
    ],
    aggregateRating: {
      ratingValue: 5.0,
      reviewCount: 32,
    },
    cta: {
      title: 'Ready to Stop Using Your Home Address?',
      subtitle:
        'Get a Mentor-area mailbox from $15/month. No term commitment. Completely risk-free.',
      buttonText: 'Get Your Mentor Address →',
      buttonLink: '/contact-us/',
    },
    hideCarrierLogos: false,
  },
];
