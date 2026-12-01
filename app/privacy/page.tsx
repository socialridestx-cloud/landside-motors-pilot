import type { Metadata } from "next";

export const metadata: Metadata = { title: "Photos & privacy" };

export default function Privacy() {
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Photos &amp; privacy</span>
        <h1>What happens to your photos</h1>
        <p>Landside Motors is a university class-project demo. This page describes what the demo actually does.</p>
      </div>
      <div className="stack" style={{ gap: 14, maxWidth: 760 }}>
        <section className="card stack">
          <b>Before you press Analyze</b>
          <p className="small muted">Photos you choose stay on your device. They are resized in your browser, which also removes location data (EXIF/GPS). Nothing is uploaded, and the camera never opens, until you press a button that says so.</p>
        </section>
        <section className="card stack">
          <b>Who receives them</b>
          <p className="small muted">When you press Analyze photos, the photos go to our server and to Google&apos;s Gemini API to find visible damage. We use Gemini&apos;s free tier. Under Google&apos;s terms for the free tier, Google may use what we send to improve its products, people at Google may review it, and Google asks that no personal information be sent. We can&apos;t delete Google&apos;s copy. For this reason the public demo uses sample cars approved by the team; uploading your own photos needs a pilot code from the team.</p>
        </section>
        <section className="card stack">
          <b>How long we keep them</b>
          <p className="small muted">Our copy of your photos is deleted automatically after 7 days, unless we buy the car. You can delete your photos, report, offer and messages from our site at any time with “Delete my photos and data” on your report. Once we buy a car, a team member reviews the photos before any are shown to buyers. Your ZIP code, email and offer history are never shown on a listing.</p>
        </section>
        <section className="card stack">
          <b>What the photo review can&apos;t do</b>
          <p className="small muted">It reports visible cosmetic damage in the photos you send. It can&apos;t see areas that aren&apos;t photographed, mechanical problems, or anything hidden by dirt, glare or shadow. Every estimate is confirmed at an in-person inspection.</p>
        </section>
      </div>
    </div>
  );
}
