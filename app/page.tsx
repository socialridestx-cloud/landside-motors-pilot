import Link from "next/link";

export default function Home() {
  return (
    <section className="home">
      <div className="wrap home-inner">
        <div className="stack home-copy">
          <span className="eyebrow">Dallas · used cars</span>
          <h1>See what affects your car&apos;s offer.</h1>
          <p className="lede">Add a few photos and see each visible finding, its repair estimate, and how it changes the price, before you visit a dealer. Final numbers are confirmed at an in-person inspection.</p>
          <div className="ctas">
            <Link href="/sell" className="btn btn-primary">Sell my car</Link>
            <Link href="/inventory" className="btn btn-ghost">Browse cars</Link>
          </div>
        </div>
        <figure className="home-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/demo/rav4/front_right.jpg" alt="Blue 2017 Toyota RAV4 with a dented hood and shattered windshield" fetchPriority="high" />
          <figcaption className="small muted">Our sample car: a real damaged RAV4. Photo by Greg Gjerdingen, CC BY 2.0; plate blurred.</figcaption>
        </figure>
      </div>
    </section>
  );
}
