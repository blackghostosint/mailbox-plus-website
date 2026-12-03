/**
 * Lake County Location Configuration
 *
 * This file implements the LOCATIONS playbook from programmatic SEO.
 * Each location has unique local content to avoid "doorway page" penalties.
 *
 * Following programmatic-seo skill principles:
 * - Unique value per page (local directions, landmarks)
 * - Proprietary data (our store's proximity to each location)
 * - Clean URL structure (subfolder paths)
 * - Genuine search intent match ("[service] in [city]")
 */

export interface LocationData {
  name: string;
  slug: string;
  county: string;
  population?: number;

  // CRITICAL: Unique local content to avoid thin content penalties
  uniqueContent: {
    directions: string; // How to get to Mailbox Plus from this city
    landmarks: string[]; // Notable landmarks in/near this city
    localExample?: string; // A local business/resident example (real or illustrative)
    driveTime: string; // Approximate drive time to our store
    nearbyHighways?: string[]; // Major roads connecting this city to us
  };

  // SEO modifiers for this location
  seo: {
    demonymSingular: string; // "Mentor resident", "Painesville business"
    demonymPlural: string; // "Mentor residents", "Painesville businesses"
    areaDescriptor: string; // "western Lake County", "near the lake"
  };
}

/**
 * Primary service areas - these get full location pages
 */
export const primaryLocations: LocationData[] = [
  {
    name: 'Concord Township',
    slug: 'concord-township',
    county: 'Lake',
    population: 18000,
    uniqueContent: {
      directions:
        "We're located at 7554 Fredle Drive in the Gristmill Village plaza, right next to Pub Frato.",
      landmarks: ['Great Lakes Mall', 'Target Plaza', 'Quail Hollow', 'Auburn Career Center'],
      localExample: 'We help Quail Hollow families ship packages to college students every fall.',
      driveTime: "You're already here!",
      nearbyHighways: ['Route 44', 'Auburn Road', 'Route 6'],
    },
    seo: {
      demonymSingular: 'Concord Township resident',
      demonymPlural: 'Concord Township residents',
      areaDescriptor: 'eastern Lake County',
    },
  },
  {
    name: 'Mentor',
    slug: 'mentor',
    county: 'Lake',
    population: 47000,
    uniqueContent: {
      directions:
        "From Mentor, take Route 44 south about 3 miles. We're in the Gristmill Village plaza on the left, past Johnnycake Ridge.",
      landmarks: [
        'Mentor Headlands Beach',
        'Great Lakes Mall',
        'Mentor Civic Center',
        'Steele Mansion',
      ],
      localExample: 'Mentor small businesses use us daily for UPS and FedEx pickups.',
      driveTime: 'About 5-8 minutes from downtown Mentor',
      nearbyHighways: ['Route 44', 'Route 2', 'Route 615'],
    },
    seo: {
      demonymSingular: 'Mentor resident',
      demonymPlural: 'Mentor residents',
      areaDescriptor: 'central Lake County',
    },
  },
  {
    name: 'Painesville',
    slug: 'painesville',
    county: 'Lake',
    population: 20000,
    uniqueContent: {
      directions:
        "From downtown Painesville, take Route 44 south about 6 miles. We're located at 7554 Fredle Drive in the Gristmill Village plaza (off Auburn Road, near Crile Road).",
      landmarks: [
        'Lake County Courthouse',
        'Painesville Square',
        'Lake Erie College',
        'Riverside High School',
      ],
      localExample: 'Lake Erie College students trust us for care package shipping.',
      driveTime: 'About 10-12 minutes from Painesville Square',
      nearbyHighways: ['Route 44', 'Route 2', 'Route 20', 'I-90'],
    },
    seo: {
      demonymSingular: 'Painesville resident',
      demonymPlural: 'Painesville residents',
      areaDescriptor: 'north-central Lake County',
    },
  },
  {
    name: 'Willoughby',
    slug: 'willoughby',
    county: 'Lake',
    population: 24000,
    uniqueContent: {
      directions:
        'From downtown Willoughby, head east on I-90 or SR-2 to SR-44, then just off Crile Road to 7554 Fredle Drive.',
      landmarks: [
        'Downtown Willoughby',
        'Lost Nation Airport',
        'Willoughby Town Center',
        'Lakeland Community College',
      ],
      localExample: 'Downtown Willoughby boutique owners use us for e-commerce fulfillment.',
      driveTime: 'About 12-15 minutes from downtown',
      nearbyHighways: ['I-90', 'SR-44', 'Route 2'],
    },
    seo: {
      demonymSingular: 'Willoughby resident',
      demonymPlural: 'Willoughby residents',
      areaDescriptor: 'southwest Lake County',
    },
  },
  {
    name: 'Chardon',
    slug: 'chardon',
    county: 'Geauga',
    population: 5200,
    uniqueContent: {
      directions:
        "From Chardon Square, take Route 44 north about 8 miles. We're located at 7554 Fredle Drive in the Gristmill Village plaza (off Auburn Road, near Crile Road) in Concord Township.",
      landmarks: [
        'Chardon Square',
        'Geauga County Courthouse',
        'Maple Highlands Trail',
        'Chardon High School',
      ],
      localExample: 'Chardon businesses ship maple products nationwide through us every spring.',
      driveTime: 'About 15 minutes from Chardon Square',
      nearbyHighways: ['Route 44', 'Route 6'],
    },
    seo: {
      demonymSingular: 'Chardon resident',
      demonymPlural: 'Chardon residents',
      areaDescriptor: 'Geauga County (just south of Lake County)',
    },
  },
];

/**
 * Secondary service areas - smaller cities, can get pages in Phase 2
 */
export const secondaryLocations: LocationData[] = [
  {
    name: 'Kirtland',
    slug: 'kirtland',
    county: 'Lake',
    population: 7000,
    uniqueContent: {
      directions:
        'From Kirtland, take Route 306 to Route 6 east, then Route 44 south. About 10 minutes total.',
      landmarks: ['Kirtland Temple', 'Holden Arboretum', 'Lake Metroparks Farmpark'],
      localExample: 'Holden Arboretum members ship plant specimens through us.',
      driveTime: 'About 10-12 minutes',
      nearbyHighways: ['I-90', 'SR-44', 'Route 6'],
    },
    seo: {
      demonymSingular: 'Kirtland resident',
      demonymPlural: 'Kirtland residents',
      areaDescriptor: 'southeast Lake County',
    },
  },
  {
    name: 'Madison',
    slug: 'madison',
    county: 'Lake',
    population: 3200,
    uniqueContent: {
      directions:
        'From Madison, take Route 528 to Route 6 west, then Route 44 south. About 20 minutes.',
      landmarks: ['Madison Winery District', 'Grand River Academy', 'Lake Erie shoreline'],
      localExample: 'Madison winery owners ship wine club packages through us.',
      driveTime: 'About 18-20 minutes',
      nearbyHighways: ['Route 528', 'Route 20', 'I-90'],
    },
    seo: {
      demonymSingular: 'Madison resident',
      demonymPlural: 'Madison residents',
      areaDescriptor: 'eastern Lake County',
    },
  },
  {
    name: 'Eastlake',
    slug: 'eastlake',
    county: 'Lake',
    population: 18000,
    uniqueContent: {
      directions:
        'From Eastlake, head east on SR-2 or I-90 to SR-44, then just off Crile Road to 7554 Fredle Drive.',
      landmarks: ['Classic Park', 'Eastlake North High School', 'Lakeland Boulevard'],
      localExample: 'Eastlake residents ship collectibles from estate sales through us.',
      driveTime: 'About 12-15 minutes',
      nearbyHighways: ['I-90', 'SR-44', 'Route 2'],
    },
    seo: {
      demonymSingular: 'Eastlake resident',
      demonymPlural: 'Eastlake residents',
      areaDescriptor: 'western Lake County',
    },
  },
  {
    name: 'Wickliffe',
    slug: 'wickliffe',
    county: 'Lake',
    population: 12500,
    uniqueContent: {
      directions:
        'From Wickliffe, head east on I-90 to SR-44, then just off Crile Road to 7554 Fredle Drive.',
      landmarks: ['Notre Dame College', 'Lloyd Road Shopping', 'Wickliffe Italian-American Club'],
      localExample: 'Notre Dame College families ship care packages through us.',
      driveTime: 'About 10-12 minutes',
      nearbyHighways: ['I-90', 'SR-44', 'Route 2'],
    },
    seo: {
      demonymSingular: 'Wickliffe resident',
      demonymPlural: 'Wickliffe residents',
      areaDescriptor: 'southwest Lake County',
    },
  },
  {
    name: 'Mentor-on-the-Lake',
    slug: 'mentor-on-the-lake',
    county: 'Lake',
    population: 7500,
    uniqueContent: {
      directions: 'From Mentor-on-the-Lake, take Route 283 to Route 44 south. About 8 minutes.',
      landmarks: ['Mentor Lagoons', 'Lake Erie shoreline', 'Mentor Harbor Yacht Club'],
      localExample: 'Boat owners ship marine parts through us during boating season.',
      driveTime: 'About 8-10 minutes',
      nearbyHighways: ['Route 283', 'Route 44'],
    },
    seo: {
      demonymSingular: 'Mentor-on-the-Lake resident',
      demonymPlural: 'Mentor-on-the-Lake residents',
      areaDescriptor: 'lakefront Lake County',
    },
  },
];
