// Knowledge base for the help agent. Our own policies are written for this demo; Texas and NHTSA
// sections summarize official pages and link to them. Each section is one retrievable chunk.
export type KbDoc = { id: string; title: string; audience: "seller" | "buyer" | "both"; official: boolean; url: string | null; sections: { heading: string; text: string }[] };

export const KB: KbDoc[] = [
  {
    id: "selling", title: "How selling works", audience: "seller", official: false, url: "/how-it-works#sell",
    sections: [
      { heading: "Overview", text: "Selling to Landside Motors takes about 10 minutes online. You take guided photos with your phone, enter the year, mileage and ZIP code (and the VIN if you have it), and our system builds a market report and an offer. Landside Motors is a demo built for a university class; no real purchases happen." },
      { heading: "Photos we ask for", text: "The quick check needs 2–3 photos: one front corner, the opposite rear corner, and a close-up of any damage you know about. The full walkaround uses all 8 outside angles. Areas that aren't photographed are marked 'not photographed' and checked at inspection; they are never treated as undamaged. Clear daylight photos work best; blurry or dark photos are marked hard to read. On the public demo, visitors use sample cars approved by the team; uploading your own photos needs a pilot code." },
      { heading: "Why we ask for the VIN", text: "The VIN lets us decode the exact model year, trim, engine and drivetrain from the NHTSA database, check model-year recalls, and match comparable listings more precisely. Without a VIN we identify the car from the photos and ask you to confirm. The VIN is usually on a plate at the bottom of the windshield on the driver side, or on the driver door jamb sticker." },
      { heading: "Your offer", text: "Your offer comes with a market report: the comparable listings we used, every condition finding pinned on your photos, and how each item moved the price. Offers are valid for 7 days. You can accept, decline, or make a counter-offer." },
      { heading: "Counter-offers", text: "If you think the offer is low, tap Counter offer and tell our buying agent your price and why. The agent replies right away with the evidence behind our number and may improve the offer. Negotiation has up to 4 rounds. You can ask for a person at any time." },
      { heading: "After you accept", text: "When you accept, we schedule a pickup and a short in-person inspection (about 15 minutes) at your location in Dallas–Fort Worth. If the car matches the photos and report, the price stands. If we find something the photos didn't show, we explain it and you can decline with no fee." },
    ],
  },
  {
    id: "pricing", title: "How we price cars", audience: "seller", official: false, url: "/how-it-works#pricing",
    sections: [
      { heading: "Market value", text: "We start from comparable listings: the same make, model and year near your ZIP code. Each listing is adjusted for mileage difference, and we take the typical (median) adjusted price. Listings usually sell a little below their asking price, so we use an expected sale price slightly below the median. In this demo, comparable listings may be sample data, and the report says so." },
      { heading: "What we subtract", text: "From the expected sale price we subtract: repair costs for the condition findings (from a standard local repair-cost table, not guessed by AI), standard reconditioning (detailing, safety inspection, oil change), and the costs of holding and reselling the car plus a dealer spread. The result is rounded down to the nearest $50." },
      { heading: "AI does not set the price", text: "The AI reads your photos and writes explanations, but it never decides the price. A fixed pricing formula computes every number, and the same formula applies to every seller. Your personal information is never used in pricing." },
      { heading: "Why an instant offer is below retail", text: "A dealer offer is below the retail listing price because the dealer pays for reconditioning, holding the car until it sells, listing and fees, and takes the risk that it sells for less. In exchange you get a fast sale with no listing, no strangers and no paperwork hassle." },
    ],
  },
  {
    id: "condition", title: "Condition grading guide", audience: "both", official: false, url: "/how-it-works#condition",
    sections: [
      { heading: "Severity scale", text: "Each finding gets a severity from 1 to 5. 1: cosmetic, barely visible. 2: minor, fixed by detailing, touch-up or paintless dent repair. 3: body-shop work on one panel, or a wheel refinish. 4: multi-panel, deep or structural-looking damage. 5: safety-relevant, such as cracked glass in the driver's view or exposed tire cords." },
      { heading: "Grades A to D", text: "The overall grade comes from the findings: A means very little to fix (about $300 or less and nothing above severity 2); B means minor repairs (up to about $1,000); C means moderate repairs (up to about $2,500); D means major repairs or safety items." },
      { heading: "Verify in person", text: "Every finding has a confidence score. When the AI is less than 60% sure (for example, a reflection that might be a scratch), the finding is marked 'verify in person' and checked during the inspection. Photos cannot show mechanical condition, so the inspection also covers how the car starts and drives." },
      { heading: "Buyers see the same report", text: "When we buy a car, the same condition report and the seller's actual photos become part of the car's listing, so buyers see every finding before they visit." },
    ],
  },
  {
    id: "buying", title: "How buying works", audience: "buyer", official: false, url: "/how-it-works#buy",
    sections: [
      { heading: "Browsing", text: "The Inventory page lists every car we have, with filters for make, model, year, price, mileage and body type. Each car page shows a 360-degree photo view, the condition report pinned on real photos, specs from the VIN, model-year recalls, the comparable listings behind the price, and a payment estimate." },
      { heading: "Reserving a car", text: "The Reserve (simulated) button shows how a 48-hour hold would work. Nothing is charged and no card is collected. A reserved car shows as Pending to other shoppers." },
      { heading: "Test drives and pickup", text: "Test drives are by appointment in Dallas. Bring a valid driver's license and proof of insurance." },
      { heading: "Payment estimates", text: "The monthly payment calculator is an estimate only. It uses the price, your down payment, a sample interest rate and term. Actual rates depend on your lender and credit." },
      { heading: "Model photos", text: "Some cars in our starter inventory show representative model photos from public sources (labeled 'model photo'), not the exact car. Cars bought through our Sell flow show the seller's real photos." },
    ],
  },
  {
    id: "payments", title: "Payments, documents and this demo", audience: "both", official: false, url: "/how-it-works#demo",
    sections: [
      { heading: "Demo notice", text: "Landside Motors is a demo built for a university class project. It is not a real dealership, makes no real purchases or sales, and takes no real payments. Offers and prices are estimates for demonstration only." },
      { heading: "How a real sale would be paid", text: "In a real purchase, sellers would be paid by bank transfer or cashier's check at pickup after the title is signed over. If a loan is on the car, the dealer pays the lender directly and the seller receives any amount left over." },
      { heading: "Privacy", text: "Photos you upload are used to build your report and are analyzed by Google Gemini's free tier, so Google may keep them and use them to improve its products. Keep people, faces and house numbers out of photos, and cover or frame out the license plate; plates are not blurred automatically. If we don't buy the car, its photos are deleted automatically after 7 days. You can delete your photos, report, offer and messages right away with the 'Delete my photos and data' link on your report. Cars we buy are reviewed by our team before they are listed publicly. Because of the free-tier terms, the public demo uses team-approved sample cars; uploading your own photos needs a pilot code from the team." },
      { heading: "Contact", text: "To reach a person about an offer, ask the assistant for a human or use the 'Talk to a person' button on your offer page. The team replies within one business day." },
    ],
  },
  {
    id: "txdmv", title: "Texas: selling or buying a used car (TxDMV)", audience: "both", official: true, url: "https://www.txdmv.gov/motorists/buying-or-selling-a-vehicle",
    sections: [
      { heading: "Title transfer basics", text: "In Texas, the seller signs and dates the title over to the buyer, and both complete their parts of Form 130-U, Application for Texas Title and/or Registration. The buyer submits it to the county tax office to finish the transfer. If a lien is listed on the title, it must be released first. Source: TxDMV, Buying or Selling a Vehicle." },
      { heading: "Odometer and sales price", text: "The odometer reading and the sales price sections of Form 130-U must be completed accurately. County tax offices reject forms with errors in these sections. Source: TxDMV Form 130-U and county tax office guidance." },
      { heading: "Vehicle Transfer Notification", text: "After selling, the seller should file a Vehicle Transfer Notification (form VTR-346) with TxDMV, ideally online, within 30 days. TxDMV then records the vehicle as sold, which protects the seller from tickets and toll violations the buyer incurs after the sale. Source: TxDMV." },
      { heading: "Official links", text: "TxDMV buying or selling a vehicle: https://www.txdmv.gov/motorists/buying-or-selling-a-vehicle. Form 130-U: https://www.txdmv.gov/forms/application-texas-title-andor-registration-form-130-u. Always check the official pages for current rules; this summary is not legal advice." },
    ],
  },
  {
    id: "recalls", title: "Recalls (NHTSA)", audience: "both", official: true, url: "https://www.nhtsa.gov/recalls",
    sections: [
      { heading: "What our recall list means", text: "We list recalls from the NHTSA recalls database for the car's make, model and model year. That is a model-year list: a recall may not apply to every car of that year, and it may already have been repaired. To check whether a specific car has an open recall, enter its VIN at nhtsa.gov/recalls or ask a dealer of that brand." },
      { heading: "Recall repairs", text: "Safety recall repairs are done free of charge by the manufacturer's dealers. An open recall does not stop a car from being sold, but we disclose it and recommend getting it fixed." },
    ],
  },
  {
    id: "faq", title: "Frequently asked questions", audience: "both", official: false, url: "/how-it-works#faq",
    sections: [
      { heading: "Which cars do you buy?", text: "We focus on mainstream cars, SUVs and pickups from about 2015 to 2024 in the Dallas–Fort Worth area with a clean title. Cars with salvage or rebuilt titles, or with major damage, are reviewed by a person instead of getting an instant offer." },
      { heading: "How long is an offer valid?", text: "Seven days from when you receive it. After that you can request a new offer." },
      { heading: "Can the price change at inspection?", text: "Only if the car differs from the photos and report, for example damage the photos didn't show or a warning light. We explain any change, and you can decline with no fee." },
      { heading: "Do I need to clean the car?", text: "No. Cleaning helps photos look accurate, but we detail every car we buy." },
      { heading: "Can I sell a car I still owe money on?", text: "Yes. We pay off the lender directly and you get any amount left over. You'll need the loan account details at pickup." },
      { heading: "Where are you located?", text: "Landside Motors is a demo dealership concept based in Dallas, Texas, built by the team behind Landside, a car-rental host at Dallas Love Field." },
      { heading: "Is my data used to train AI?", text: "We don't train models on your photos. But this demo uses Google Gemini's free tier, and Google may use content sent to it to improve its products, including human review. Only upload photos of the car itself. See the Privacy answer for how long photos are kept and how to delete them." },
    ],
  },
];

export const KB_CHUNKS = KB.flatMap((d) =>
  d.sections.map((s, i) => ({ id: `${d.id}#${i}`, docId: d.id, title: d.title, heading: s.heading, url: d.url, official: d.official, audience: d.audience, text: s.text })),
);
