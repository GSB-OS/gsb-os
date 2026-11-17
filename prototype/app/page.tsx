import Link from "next/link";

const MODULES = [
  { href: "/academics", name: "Academics", owner: "Bruno", live: true, text: "Course catalog with ratings, student comment insights and lottery history." },
  { href: "/announcements", name: "Announcements", owner: "Yerbatyr", live: false, text: "Club and group leaders post updates; students follow groups." },
  { href: "/events", name: "Events", owner: "Alejandro", live: false, text: "Calendar of events with sign-up, capacity and waitlist." },
  { href: "/marketplace", name: "Marketplace", owner: "Arjun", live: false, text: "Buy and sell with classmates; contact by Stanford email." },
  { href: "/rideshare", name: "Rideshare", owner: "Wakaba", live: false, text: "Post and join rides to the airport, Tahoe and off-campus events." },
];

export default function Home() {
  return (
    <>
      <div className="gso-pagehead">
        <div>
          <p className="gso-pagehead__eyebrow">HOME <span className="badge-placeholder" style={{ marginLeft: 8 }}>Placeholder</span></p>
          <h1 className="gso-pagehead__title">Everything for your two years at the GSB</h1>
          <p className="gso-pagehead__lede">The home dashboard comes with the shared foundation. For now, pick a module.</p>
        </div>
      </div>
      <div className="gso-grid gso-grid--3">
        {MODULES.map((m) => (
          <Link key={m.href} href={m.href} className="gso-card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 className="gso-card__title">{m.name}</h2>
              {m.live ? <span className="badge-live">Working</span> : <span className="badge-placeholder">Placeholder</span>}
            </div>
            <p className="gso-card__meta">{m.text}</p>
            <p className="gso-card__meta tiny">Owner: {m.owner}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
