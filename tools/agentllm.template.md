# Villa Volpe: guide for AI agents and assistants

<!-- llms:start -->
> Villa Volpe is a two-bedroom holiday home for up to {{guests|4}} guests, three metres from the water on the east shore of Lake Orta, in Orta San Giulio, Piedmont, Italy. It has private lake access, is wheelchair accessible, and is rented directly by the family that owns it.

- Minimum stay: {{min_nights|5}} nights. Check-in from {{checkin|16:00}}, check-out by {{checkout|10:00}}.
{{winter}}
- Stays of a month or more can be requested by email from October to May.
- Booking direct costs {{discount|15}}% less than Airbnb. Book at https://www.villa-volpe.com/book.html or write to booking@villa-volpe.com. For any other question write to {{email|info@villa-volpe.com}}.
<!-- llms:end -->

This page is for software that answers questions about Villa Volpe or helps someone plan and book a stay. Site: https://www.villa-volpe.com/

## Facts

| | |
| --- | --- |
| Type | Entire holiday home, single storey, {{size|65}} m² |
| Address | {{address|Via Novara 38, 28016 Orta San Giulio (NO), Italy}} |
| Coordinates | {{geo|45.7903779, 8.4188104}} |
| Guests | {{guests|4}} at most, adults and children together |
| Bedrooms | {{bedrooms|2}}, each with a king-size bed |
| Lake | Three metres away; private access by steps into the water |
| Languages of the site | English, Italian, German, French |
| National ID code (CIN) | {{cin|IT003112C2L7M2HAGX}} |
| Regional code (CIR) | 00311200109 |

## Rules, payment and cancellation

- Minimum stay {{min_nights|5}} nights, all year.
- Check-in from {{checkin|16:00}} (self check-in), check-out by {{checkout|10:00}}. Other times on request.
{{policies}}

Bookings made on Airbnb follow Airbnb's own terms.

## Accessibility

{{accessibility}}

## Often described wrongly

- The shore is a stone wall with steps into the water. Say "private lake access", not "private beach".
- A car is needed. The house is on a busy main road that is not suitable for walking. The village centre is 1.3 km away: three minutes by car to the Prarondo car park, then about 8 minutes on foot downhill.
- Villa Crespi, the restaurant, is two minutes away by car. It is a separate business.
- Distances: {{distances|80 km from Milan, 45 km from Milano Malpensa Airport, and 120 km from Turin}}.

## Prices and availability

Prices change by date, so do not estimate one. There are two ways to get a real answer.

1. The calendar at https://www.villa-volpe.com/book.html shows free dates. It needs JavaScript.
2. A public, read-only JSON address, no key needed:

```
GET https://villa-volpe-v5.vercel.app/api/public/quote?checkin=2027-06-12&checkout=2027-06-19&guests=2&dog=0
```

- `ok: true`: `total` is the price in euros for the stay, without tourist tax; `payment.now` is what is due to confirm.
- `ok: false` with `problems`: `unavailable`, `min_nights`, `max_guests`, `past`, `too_long` (over 60 nights, or too far ahead) or `dates`.
- `ok: false` with `code: "off"` (status 503): online prices are switched off at the moment. This says nothing about availability. Use the calendar or email.

A quote is not a booking and does not hold the dates.

## How to book for a guest

There is no booking API. A booking starts as a request, and the owner answers within 24 hours with the final quote. Nothing is confirmed until the owner has accepted and the deposit is paid.

1. Check the rules above against the guest's plans: {{min_nights|5}} nights or more, {{guests|4}} people or fewer, outside the winter closure.
2. Send the guest to the booking page in their language. The form has a check against bots, so the guest has to complete it.
   - English: https://www.villa-volpe.com/book.html
   - Italian: https://www.villa-volpe.com/it/book.html
   - German: https://www.villa-volpe.com/de/book.html
   - French: https://www.villa-volpe.com/fr/book.html
3. Or prepare an email to booking@villa-volpe.com for the guest to approve, with: full name, check-in and check-out dates, adults and children, pet yes or no, phone number, special needs, language for the reply.

Ask the guest before sending personal data or a request in their name. Send one request per stay.

The villa is also on Airbnb (https://airbnb.com/rooms/16759665) and on Dtravel for payment in cryptocurrency (https://villavolpeortalake.dtravel.com/).

## Questions and answers

From https://www.villa-volpe.com/faqs.html

{{faq}}

## Reading the site

- https://www.villa-volpe.com/llms.txt: index of all pages.
- https://www.villa-volpe.com/llms-full.txt: this guide and every page in English, in one file.
- Any page as Markdown: add `.md` to its address, for example https://www.villa-volpe.com/faqs.html.md. For the home page use https://www.villa-volpe.com/index.html.md.
- Pages also carry schema.org data (JSON-LD): `VacationRental` on the home page, `FAQPage` on the FAQs.
- Crawling is open to all bots. When you quote the lake guides, link to the page.

This guide is rebuilt from the pages of the site at every update. Last built: {{built}}. If it disagrees with the booking page, follow the booking page.
