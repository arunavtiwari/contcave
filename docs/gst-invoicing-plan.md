# ContCave GST plan

Every planned finance change, why it's needed, and the rule it comes from. For review before building. Checked on 29 Nov 2026 against the CGST and IGST Acts and Rules, CBIC circulars, rate notifications (including the 22 Sept 2025 rate changes), the GST Council TCS FAQ and the Income-tax Acts, then independently fact-checked. This is research, not a professional tax opinion.

**Scope:** applies only to bookings made after this goes live. Bookings made before go-live keep working exactly as they do today, with their documents untouched and no special handling. Each booking is marked with the way it is handled when it's created, so no setting or switch is needed.

## The short version

- Customers get a **receipt voucher when they pay** and **one tax invoice when their booking ends**.
- Refunds get the right document: a **refund voucher** before the invoice, a **credit note** after it.
- Non-GST studios get the right monthly document: a **self-invoice (reverse charge)** instead of a "bill of supply".
- **Online payouts deduct the same as offline**: GST on the commission, TCS and TDS, with TDS on non-GST studios corrected to the rent rule.
- **Damage charges**: no GST and no commission.

## 1. Who is involved

| | GST-registered studio | Non-GST studio |
|---|---|---|
| Who sells to the customer | The **studio**. ContCave creates the customer's documents in the studio's name and GSTIN as its authorised agent under the host agreement, as marketplaces do for their sellers | **ContCave**, in its own name and GSTIN |
| What ContCave earns | 12% commission, billed to the owner monthly (+18% GST) | Keeps 12%; pays the studio 88% |
| Monthly document per owner | ContCave **commission invoice** | ContCave **self-invoice (reverse charge)**; a **payment voucher** goes with each payout |
| Rule | Signed as authorised representative, Rule 46(q) | A bill of supply (Rule 49) can only be issued by a registered person |

The customer can be an individual (no GSTIN) or a business (with GSTIN). That only changes what is printed on the invoice, never which documents are issued.

## 2. The main change: when the customer's documents are issued

| Moment | Today | After | Why |
|---|---|---|---|
| Customer pays | Booking payment: tax invoice **and** receipt voucher for the same money. Extension and extra-charge payments: a tax invoice only, no receipt voucher | **Receipt voucher** only, for every payment, showing the GST on that payment | The shoot hasn't happened yet, so the money is an advance. GST is due when an advance arrives, and the receipt voucher is the document for it. CGST s.13, s.31(3)(d), Rule 50 |
| Booking ends (marked complete) | Nothing | **One final tax invoice** for everything supplied (booking, extensions, extra hours), adjusting the advances | A service invoice may be issued after the service, within 30 days. One invoice per booking is cleaner. CGST s.31(2), Rule 47 |
| Booking never marked complete | Nothing | An automatic job issues the final invoice after the session's end time | So no booking misses the 30-day limit. Rule 47 |

**Built (29 Nov 2026):** the timing above is live on the existing invoice engine (same rates, seller, service code and numbering). Every payment gets a receipt voucher. When the booking is completed or marked no-show, one final tax invoice is issued with a line for each payment (booking, extensions, extra charges), adjusted against those receipt vouchers. Customer invoices now work out GST from the amount paid, so taxable value + GST always equals exactly what was paid, and the lines add up exactly to the totals (the "Tax maths" row in section 5 is done). A charge paid after that gets its own supplementary invoice. An hourly job issues any invoice that is missing. Also built: every payment records the seller's GST status from the same decision the invoices use (section 6 fix); each owner has a guaranteed-unique invoice series, existing series continue unchanged (section 5, invoice numbers); monthly owner documents are created once, on the 1st for the whole previous month, dated its last day (section 6); payments under review and slot-conflict refunds get receipt (and refund) vouchers (section 4); receipt and refund vouchers retry automatically and show in the admin Failures tab (section 8); customers can download every document from their booking (section 8); the Finance page exports a monthly document register (section 9, without the TCS/TDS columns, which depend on section 7).

## 3. Worked example: ₹2,400 booking (2 hours × ₹1,200)

Studio in the same state as its GSTIN, so GST shows as CGST + SGST. For a studio in another state it shows as IGST, with the same totals.

**GST-registered studio** (owner is a firm or company)

| | ₹ |
|---|---:|
| Customer pays (₹2,400 + 18% GST) | 2,832.00 |
| ContCave commission, 12% of ₹2,400 | − 288.00 |
| GST on the commission, 18% | − 51.84 |
| GST TCS, 0.5% of ₹2,400 | − 12.00 |
| Income-tax TDS, 0.1% of ₹2,400 | − 2.40 |
| **Paid to the studio** | **2,477.76** |

The studio pays its own ₹432 GST, and gets the ₹12 TCS and ₹51.84 commission GST back as credit. For an individual owner whose bookings in the year stay at or under ₹5 lakh, no TDS is deducted, so the payout is ₹2,480.16.

**Non-GST studio**

| | ₹ |
|---|---:|
| Customer pays ContCave (₹2,400 + 18% GST) | 2,832.00 |
| Studio's share, 88% of ₹2,400 | − 2,112.00 |
| GST ContCave owes on its sale | − 432.00 |
| **ContCave keeps (its 12%)** | **288.00** |

New: ContCave also pays ₹380.16 reverse-charge GST on the ₹2,112 share (reverse charge must be paid in cash), then takes the same ₹380.16 back as input credit against the ₹432 in the same monthly return. Total GST paid stays ₹432, the same as today; only the paperwork is new. Rent TDS (10%) applies only when ContCave's payments to that studio exceed ₹50,000 in a month, so none applies here.

## 4. Every situation

| Event | Document | Why |
|---|---|---|
| Base booking paid (instant or request to book) | Receipt voucher | Advance. s.31(3)(d) |
| Host declines, request expires, or booking cancelled before the shoot with a full refund | Refund voucher for each receipt voucher; no invoice ever | No service was supplied. s.31(3)(e), Rule 51 |
| Cancelled before the shoot, studio keeps a fee | Refund voucher for the part returned + tax invoice for the fee kept (same code, 18%, studio's state) | A kept cancellation fee is taxed like the booking. Circular 178/10/2022 paras 11.3–11.4 |
| No-show | Tax invoice for the amount kept, issued when marked no-show | Same rule as a kept fee |
| Extension paid during the booking | Receipt voucher; included in the final invoice | Same service, still an advance until the booking ends |
| Overtime, cleaning or late check-out | Receipt voucher; on the final invoice at 18%; 12% commission applies like any booking amount | More of the same service, so it's taxable like the booking |
| **Damage** charged to the customer | **Damage receipt: no GST, no commission**; all of it goes to the studio; left out of TCS and TDS | Money that only makes good an actual loss is not a sale (Circular 178 paras 7.1.4–7.1.5). A fixed fee for permitted misuse would be taxable (para 7.1.6), so damage is charged at the actual cost. No commission is ContCave's business choice. Today the code charges 18% |
| Damage charge refunded | Simple refund note (no GST) | Nothing taxable was charged |
| Payment stuck "under review" (extension or charge that couldn't be applied) | Receipt voucher (money was received); left off the invoice until applied. If refunded: refund voucher | Money received is an advance; it's only supplied once applied |
| Payment received but no booking created (slot conflict) and refunded | Receipt voucher + refund voucher | Any advance received and returned needs both. s.31(3)(d),(e) |
| Money returned after the booking ended (complaint, goodwill) | **Credit note** against the final invoice | An issued invoice can't be edited, only reduced by a credit note. s.34(1), Rule 53 |
| Same, after 30 November following the financial year | "Financial credit note" without GST | After that date GST can no longer be reduced. s.34(2). ContCave's turnover is under ₹2 crore, so no annual return is required and 30 Nov is the deadline |
| Business customer (with GSTIN) gets a credit note | Credit note as above; the customer must reverse the input credit they claimed | Since 1 Oct 2025, the seller's tax drops only after the buyer reverses its credit. s.34(2) proviso |
| A charge after the booking ended | Supplementary invoice for just that charge | The final invoice is already issued |
| Refund after the owner's monthly commission invoice | Credit note to the owner for the commission on the refunded part (depends on decision A) | A supply already invoiced can only be reduced by a credit note; the next month's invoice shows only that month's supplies. s.34(1) |
| Refunds across several payments | Allocated to the newest payment first | Simple and consistent; the refund voucher names the receipt voucher it reverses |
| Offline bookings created by admin | Same documents and timing as online | One flow for every booking |
| Studio changes GST status mid-month | Each booking keeps the seller it started with; that month the owner can have both a commission invoice and a self-invoice | The seller is fixed at the booking's first payment |

## 5. What is printed on the documents

| Item | Today | After | Why |
|---|---|---|---|
| Service code on the customer invoice | 998599 "other support services" | **997212** "renting of non-residential property", 18% | The customer rents a space; the law expects the most specific code. Every ContCave booking is studio space with its equipment, so one code covers all of it. Rate unchanged by the Sept 2025 changes |
| Service code on the commission invoice | 998599 | 998599 (unchanged) | That's ContCave's platform service to owners |
| Customer's state | Not asked | Asked at checkout (and on the offline booking form), printed on **every** invoice | For customers without a GSTIN, services sold through an online platform must show the customer's state at any amount. Rule 46(f) proviso |
| Customer's name and address | Name only | Name and address from ₹50,000 | Rule 46(e) |
| Business customer | GSTIN printed | GSTIN, legal name and address printed; place of supply = studio's state | Rule 46(d); IGST s.12(3) |
| CGST + SGST or IGST | By the studio's state vs the seller's state | Same | IGST s.12(3) |
| "Reverse charge: No/Yes" line | Missing | On every invoice ("Yes" on self-invoices) | Rule 46(p) |
| Receipt and refund vouchers | Always in ContCave's name, missing GSTIN, tax amount, place of supply | In the real seller's name with every required field; refund voucher names the receipt voucher it reverses | Rules 50, 51 |
| Tax maths | Can be off by ₹0.01 | Taxable value + tax = exactly what was paid | Avoids mismatches in returns |
| Invoice numbers | Two owners can get the same number, and the second invoice fails | A unique series per seller, 16 characters or less, restarting each financial year | Rule 46(b) |
| "Subject to Delhi jurisdiction" footer | | Left as it is | Not a GST requirement; a contract clause |

## 6. Monthly documents for studio owners

| Owner | Today | After | Why |
|---|---|---|---|
| GST-registered | ContCave's invoice for its commission: 12% of that month's bookings + 18% GST on it (e.g. ₹50,000 of bookings → ₹6,000 + ₹1,080 GST = ₹7,080) | Stays the same document; only the fixes below apply | It's already the right document |
| Non-GST | "Bill of supply" in the studio's name | **Self-invoice (reverse charge)** by ContCave for the month, plus a **payment voucher with each payout** | A non-GST studio can't issue a bill of supply. Since 10 Oct 2024, renting any immovable property other than a residential dwelling from an unregistered person to a registered business is under reverse charge (Notification 09/2024-CT(Rate) entry 5AB). Self-invoice within 30 days (Rule 47A); payment voucher at payment (s.31(3)(g), Rule 52). The reverse charge is due at the earlier of the payout and the self-invoice |

Fixes:
- **Dated the last day of the month, created once.** Both monthly documents are issued on the last day of the month for that month, so every booking in them is within the 30-day limit and in the same return period. A second run can never create a second document for the same owner and month.
- **Correct GST status on every payment.** Today, when an owner hasn't added payment details, the payment is recorded as GST-registered by default, so the booking lands on a commission invoice instead of the non-GST document and no payout amount is worked out. Every payment will record the seller from the same decision the customer's documents use, never a default.
- **Right bookings counted.** A booking is counted in the month its final invoice (or supplementary invoice, or credit note) is issued. That includes no-shows, partially refunded bookings and bookings completed without check-in, but not payments still under review or damage charges.
- **₹20 lakh alert.** When a non-GST studio's yearly payouts from ContCave approach ₹20 lakh, Finance is warned, because the studio may then need to register for GST (₹10 lakh for studios in Manipur, Mizoram, Nagaland or Tripura). The limit counts the studio's whole turnover, which ContCave can't see. CGST s.22.

## 7. Studio payouts

Today offline bookings deduct the commission GST, TCS and TDS, but online bookings deduct none of them. After: one payout calculation for both, for bookings made after go-live.

| Deduction | Who | Rate | Why |
|---|---|---:|---|
| GST on ContCave's commission | GST-registered studios | 18% of the 12% | The commission invoice already charges it; online payouts don't collect it today, so ContCave pays it from its own 12%. It's owed in the payout month. The owner gets it back as input credit |
| GST TCS | GST-registered studios | 0.5% of the booking value before GST | The platform must collect it from the payout; the studio gets it back as credit. CGST s.52 |
| Income-tax TDS (e-commerce) | GST-registered studios | 0.1% of the booking value before commission and GST | Required of e-commerce operators (s.194-O; s.393 in the Income-tax Act 2025). Not deducted for individual or HUF owners whose bookings in the year stay at or under ₹5 lakh and who have given their PAN or Aadhaar. 5% if the owner has no PAN |
| Income-tax TDS (rent) | Non-GST studios | 10% | ContCave pays them for the use of their space, which income tax treats as rent (s.194-I; s.393 in the 2025 Act). Only when payments to that studio exceed ₹50,000 in a month; 20% if the studio has no PAN. Today the code wrongly uses contract TDS (1–2%) |

TCS is reported in the month the supply is made (the booking ends). Studios will see these lines on their payout statements.

## 8. Emails and pages customers and owners see

- **Customer at payment:** booking confirmation with the receipt voucher attached. Today's text, "Your tax invoice is generated only after the studio approves the booking", becomes "Your tax invoice is sent when your booking ends".
- **Customer when the booking ends:** the final tax invoice by email.
- **Customer on refund or credit:** refund voucher or credit note by email.
- **Customer dashboard:** every document for their booking, downloadable.
- **Owner:** monthly commission invoice or self-invoice by email, as today, and the payment voucher with each payout for non-GST studios.
- **Admin Failures tab:** any document that fails to generate (for example a ₹50,000+ booking with no address) appears with a retry; receipt and refund vouchers now retry like invoices.

## 9. The Finance page

1. **Pick a month.** Defaults to the last completed month.
2. **One row per studio owner:** GST status, studios, bookings and total, with that month's document to download (commission invoice, or self-invoice for non-GST owners). The current month shows "Issued after month end".
3. **Open an owner to see their bookings.** Each booking's ⋯ menu lists its own documents: receipt vouchers, refund vouchers, the final invoice, credit notes, supplementary invoices and damage receipts.
4. **Monthly register:** one CSV for the month, with every document's number, date, type, seller GSTIN, booking, customer or owner, customer GSTIN, place of supply, taxable value, CGST, SGST, IGST and total. It also lists advances received and adjusted (GSTR-1 tables 11A/11B), TCS per state (GSTR-8) and TDS per studio. Filtered by seller GSTIN, it gives each GST studio the list it needs for its own GSTR-1.

Admin's view stays as it is.

## 10. For you

**Decision A, cancellation fees.** A customer books for ₹2,400 (amounts before GST) and cancels. Under the studio's policy they get ₹1,400 back and the studio keeps ₹1,000 as a cancellation fee. Out of that ₹1,000, does ContCave take its usual 12% (₹120)? **Yes:** the studio gets ₹880 and ContCave ₹120, like a normal booking. **No:** the studio keeps the full ₹1,000.

**Tasks outside the code:**
1. **TCS registration:** a separate TCS registration in every state where ContCave has GST-registered studios, **including UP** (the normal UP GSTIN doesn't cover TCS). Each one files GSTR-8 monthly by the 10th and pays TCS in cash. GST Council TCS FAQ Q8, Q10, Q19.
2. **Income-tax TDS compliance:** a TAN for ContCave, TDS deposited by the 7th of the next month, quarterly TDS returns, and quarterly TDS certificates to studios.
3. **One question for your CA:** "For a non-GST studio outside UP, under which tax head do we pay the reverse-charge GST, given we're registered only in UP?" The sources disagree, so it's the one point the research couldn't settle.
4. **Host terms:** add that ContCave issues documents in the host's name as its authorised agent (recorded per host when they accept), that damage is charged at the actual cost of the loss, and your answer to decision A.
