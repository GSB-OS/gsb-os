// What /about says about each module. Keep it true: describe only what the app
// does today (docs/modules/*.md and the module code), and put ideas that
// aren't built yet on the v2 list instead. Copy follows
// design-system/voice-and-writing.md.

export const MODULE_IDS = ['announcements', 'academics', 'events', 'marketplace', 'rideshare'] as const;
export type ModuleId = (typeof MODULE_IDS)[number];

export function toModuleId(raw: unknown): ModuleId {
  return typeof raw === 'string' && (MODULE_IDS as readonly string[]).includes(raw) ? (raw as ModuleId) : 'announcements';
}

export type ModuleInfo = {
  id: ModuleId;
  name: string;
  href: string;
  summary: string;
  /** What a student can do there: a short bold lead, then the detail. */
  can: { lead: string; detail: string }[];
};

export const MODULES: ModuleInfo[] = [
  {
    id: 'announcements',
    name: 'Announcements',
    href: '/announcements',
    summary: 'Updates from clubs and groups, in one feed instead of a dozen email lists.',
    can: [
      { lead: 'Follow groups.', detail: 'Their posts come first in your feed and on Home.' },
      { lead: 'Switch views.', detail: 'Read every group, or only the groups you follow.' },
      { lead: 'Browse groups.', detail: 'See every group, how many people follow it, and its past posts.' },
      { lead: 'Post as a group leader.', detail: 'Group leaders post announcements and can edit or delete them later.' },
    ],
  },
  {
    id: 'academics',
    name: 'Academics',
    href: '/academics',
    summary: 'The course catalog with what classmates actually say about each course.',
    can: [
      { lead: 'Search the catalog.', detail: 'By course, code or professor, with filters such as no final exam or group project.' },
      { lead: 'Read course pages.', detail: 'Ratings by term and professor, AI summaries of student comments, and facts from the syllabus.' },
      { lead: 'Review a course.', detail: 'A 1–5 rating and a few lines on who should take it. Reviews are shown without your name.' },
      { lead: 'Share bidding tips.', detail: 'General advice, such as when a course clears. Never bid points or results.' },
      { lead: 'Plan your two years.', detail: 'Add courses to quarters and check units and time conflicts. The plan stays in your browser.' },
    ],
  },
  {
    id: 'events',
    name: 'Events',
    href: '/events',
    summary: 'Academic, social, sports and career events, with sign-up and a waitlist that runs itself.',
    can: [
      { lead: 'Browse by category.', detail: 'As a list or a month and week calendar, including events from Stanford calendars.' },
      { lead: 'Sign up in one step.', detail: 'If an event is full, join the waitlist. When a spot opens, you\'re in automatically.' },
      { lead: 'Add it to your calendar.', detail: 'Google Calendar, Outlook or an .ics file for Apple Calendar.' },
      { lead: 'Keep track.', detail: 'My events shows what you\'re going to and your place on any waitlist.' },
      { lead: 'Create events as a group leader.', detail: 'Set a capacity, edit details, or cancel if plans change.' },
    ],
  },
  {
    id: 'marketplace',
    name: 'Marketplace',
    href: '/marketplace',
    summary: 'Buy and sell with classmates: furniture, books, tickets, housing and more.',
    can: [
      { lead: 'Browse and search.', detail: 'Filter by category, from furniture and electronics to tickets and housing.' },
      { lead: 'Create a listing.', detail: 'Add up to 5 photos and a price, or leave the price empty to give it away.' },
      { lead: 'Contact the seller.', detail: 'Your email app opens with a message to their Stanford email.' },
      { lead: 'Mark as sold.', detail: 'Sold listings leave the grid. Relist or delete them from My listings.' },
    ],
  },
  {
    id: 'rideshare',
    name: 'Rideshare',
    href: '/rideshare',
    summary: 'Share rides to SFO, SJC, OAK, San Francisco and Tahoe, and split the fare.',
    can: [
      { lead: 'Find a ride.', detail: 'Upcoming rides by day, filtered by where you\'re going.' },
      { lead: 'Post a ride.', detail: 'Pick a place, a time and a group size. If a similar ride exists, we suggest joining it.' },
      { lead: 'Join in one step.', detail: 'Riders see each other\'s Stanford emails to plan the details.' },
      { lead: 'Add your flight.', detail: 'For airport rides. Only you and the ride\'s organizer see it.' },
      { lead: 'Close the ride.', detail: 'The organizer closes it when it\'s full or plans change.' },
    ],
  },
];

/** The team's address, the same one /privacy lists. */
export const TEAM_EMAIL = 'gsb-os-team@lists.stanford.edu';
