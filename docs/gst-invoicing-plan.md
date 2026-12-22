# ContCave GST & invoicing plan: final

**Status:** approved for build, 1 Dec 2026. This replaces the 29 Nov plan.
Research, not a professional tax opinion. The open points for the CA are listed in section 13.

## What changed since the 29 Nov plan

- **Cancellation policy settled** (section 4). ContCave keeps 20% on partial cancellations and no-shows. The old "Decision A" is closed.
- **Non-GST studios:** ContCave stays the seller. The bill of supply is replaced by a self-invoice under reverse charge plus payment vouchers.
- **TDS is 0.1% for every studio**, GST or not. Rent TDS (10%) and contract TDS (2%) are dropped.
- **PAN:** taken from the GSTIN for GST studios, and collected at onboarding for non-GST studios.
- **Invoice numbers continue.** The series does not reset each financial year; we only add a per-seller prefix to stop duplicates.
- **Place of supply comes from the studio's address**, never from the GSTIN. A GSTIN in a different state means IGST, plus an admin flag.
- **GST shows as one bold line with the CGST/SGST/IGST split underneath.**
- **New statement** on GST-studio invoices: input tax credit comes from the studio, and ContCave is the marketplace.
- **Host terms clause 12 rewritten** (section 12). Agent authorisation already exists in 12.5(a).
- **Defaults chosen** for points not yet confirmed (section 14). Build with these.
- **Admin panel for the accounts team** (section 11.1–11.2): access to every document and settlement statement, plus creating credit notes and payment vouchers by hand.

---

## 1. Scope

- The new flow goes live the moment the code is deployed: **bookings first paid after deploy follow v2**.
- Bookings paid before deploy keep their documents and keep working exactly as today (no stamped flow = legacy).
- Each booking is stamped with its flow (`legacy` / `v2`) and its seller type when it is created. There is no go-live date or runtime switch.

## 2. Who sells to the customer

| | GST-registered studio | Non-GST studio |
|---|---|---|
| Seller to the customer | **The studio.** ContCave issues the documents in the studio's legal name and GSTIN as its authorised representative (host terms 12.5(a); Rule 46(q)) | **ContCave**, in its own name and UP GSTIN |
| ContCave earns | 12% commission (20% on partial cancellations and no-shows), invoiced monthly + 18% GST | Keeps 12% (20% on partial cancellations and no-shows) as its margin |
| Monthly document per owner | ContCave **commission invoice** | ContCave **self-invoice (reverse charge)**, plus a **payment voucher** with each payout |
| Deductions from payout | Commission + GST on commission, TCS 0.5%, TDS 0.1% | TDS 0.1% |

- The seller is fixed at the booking's first payment. If a studio changes GST status mid-month, each booking keeps the seller it started with.
- A customer can be an individual (no GSTIN) or a business (with GSTIN). This only changes what is printed, never which documents are issued.

## 3. When customer documents are issued

| Moment | Document | Rule |
|---|---|---|
| Customer pays (base booking, extension, overtime, cleaning, late check-out) | **Receipt voucher**, showing the GST on that payment | Advance: CGST s.13, s.31(3)(d), Rule 50 |
| Booking marked complete | **One final tax invoice** for everything supplied, adjusting all receipt vouchers | s.31(2), Rule 47 (within 30 days) |
| Booking never marked complete | Automatic job issues the final invoice **24 hours after the session's end time** | Rule 47 |
| Charge after the final invoice | **Supplementary invoice** for that charge only | |
| Money returned before the final invoice | **Refund voucher** against the receipt voucher it reverses | s.31(3)(e), Rule 51 |
| Money returned after the final invoice | **Credit note** against the final invoice | s.34(1), Rule 53 |

Today the code issues a tax invoice **and** a receipt voucher at payment. That stops for v2 bookings.

## 4. Cancellation policy (finance rules)

"Booking value" means the amount before GST. GST follows the money: refunded GST goes back on the refund voucher, and kept amounts are taxed at 18%.

| Case | Customer refund | Studio gets | ContCave keeps | Documents |
|---|---|---|---|---|
| Customer cancels within 24 hrs of confirmation, 48+ hrs before the start | 100% | 0 | 0 | Refund voucher(s); no invoice |
| Customer cancels 72+ hrs before | 100% | 0 | 0 | Refund voucher(s); no invoice |
| Customer cancels 24–72 hrs before | 50% | 30% of booking value | 20% | Refund voucher for the 50% + tax invoice for the 50% kept, issued at cancellation |
| Customer cancels under 24 hrs / no-show | 0 | 80% | 20% | Tax invoice for the full amount, issued at cancellation or when marked no-show |
| Studio cancels after confirmation | 100% | 0 | 0 | Refund voucher(s); no invoice; no commission |
| Studio misrepresented / inaccessible | 100% | 0, and the studio pays the rebooking cost (capped at booking value) | 0 | Refund voucher(s), or a credit note if invoiced; rebooking cost recovered from the studio's future payouts as a "Recovery" line (no GST until the CA confirms, section 13) |

Notes:
- Kept cancellation fees use the same SAC (997212), the same 18% rate and the same place of supply as the booking (Circular 178/10/2022 paras 11.3–11.4).
- For a GST studio, the 20% goes on the monthly commission invoice as commission, with 18% GST on it.
- For a non-GST studio, the studio's 30% or 80% share goes on the self-invoice.

## 5. Worked examples (₹2,400 booking = 2 hrs × ₹1,200)

The studio is in the same state as the seller's GSTIN, so GST shows as CGST + SGST. In another state it shows as IGST, with the same totals.

### 5.1 Normal booking

**GST studio**

| | ₹ |
|---|---:|
| Customer pays (2,400 + 18% GST) | 2,832.00 |
| Commission 12% | −288.00 |
| GST on commission 18% | −51.84 |
| GST TCS 0.5% of 2,400 | −12.00 |
| TDS 0.1% of 2,400 | −2.40 |
| **Payout** | **2,477.76** |

The studio pays its own ₹432 GST and gets the ₹12 TCS and the ₹51.84 back as credit. An individual or HUF owner under ₹5 lakh a year (with PAN) has no TDS deducted, so their payout is ₹2,480.16.

**Non-GST studio**

| | ₹ |
|---|---:|
| Customer pays ContCave (2,400 + 18% GST) | 2,832.00 |
| Studio share 88% | 2,112.00 |
| TDS 0.1% of the studio share | −2.11 |
| **Payout** | **2,109.89** |
| GST ContCave owes on its sale | 432.00 |
| ContCave keeps | 288.00 |

ContCave also pays reverse-charge GST of ₹380.16 (18% of 2,112) in cash and claims the same amount back as input credit in the same return. The net GST cost stays ₹432.

### 5.2 Customer cancels 24–72 hrs before

Customer paid ₹2,832. The refund is ₹1,416 (₹1,200 + ₹216 GST). The kept fee is ₹1,200 + ₹216 GST.

| | GST studio ₹ | Non-GST studio ₹ |
|---|---:|---:|
| Kept from customer (incl. GST) | 1,416.00 | 1,416.00 |
| Commission 20% of 2,400 | −480.00 | n/a |
| GST on commission | −86.40 | n/a |
| TCS 0.5% of 1,200 | −6.00 | n/a |
| TDS 0.1% | −1.20 (of 1,200) | −0.72 (of the 720 share) |
| **Payout** | **842.40** | **719.28** |

For the non-GST studio, ContCave keeps ₹480 and pays the ₹216 GST; reverse charge applies on the ₹720 share.

### 5.3 Under 24 hrs / no-show

| | GST studio ₹ | Non-GST studio ₹ |
|---|---:|---:|
| Kept (2,400 + 432 GST) | 2,832.00 | 2,832.00 |
| Commission 20% | −480.00 | n/a |
| GST on commission | −86.40 | n/a |
| TCS 0.5% | −12.00 | n/a |
| TDS 0.1% | −2.40 | −1.92 (of the 1,920 share) |
| **Payout** | **2,251.20** | **1,918.08** |

## 6. Every situation

| Event | Document | Why |
|---|---|---|
| Base booking paid (instant or request to book) | Receipt voucher | Advance, s.31(3)(d) |
| Host declines / request expires | Refund voucher for each receipt voucher; no invoice | No supply, Rule 51 |
| Customer or studio cancellation | As in section 4 | |
| Extension, overtime, cleaning, late check-out | Receipt voucher; included on the final invoice at 18%; commission applies like any booking amount | Same service |
| **Damage charge** | **Damage receipt: no GST, no commission**; 100% to the studio; excluded from TCS and TDS. Charged only at the actual cost of the loss, backed by a bill or quote the studio uploads, approved by admin | Compensation for actual loss is not a supply (Circular 178 paras 7.1.4–7.1.6). **Today the code charges 18%: remove that** |
| Damage refunded | Simple refund note (no GST) | |
| Payment stuck "under review" | Receipt voucher; left off the invoice until applied; refund voucher if refunded | |
| Payment received but no booking (slot conflict), then refunded | Receipt voucher + refund voucher | s.31(3)(d),(e) |
| Money returned after the final invoice (complaint, goodwill) | Credit note | s.34(1) |
| Same, after 30 Nov following the financial year | "Financial credit note" without GST | s.34(2). ContCave's turnover is under ₹2 crore and it files no annual return, so 30 Nov is the deadline |
| Business customer gets a credit note | Credit note; the customer must reverse its credit | s.34(2) proviso (from 1 Oct 2025) |
| Refund after the owner's monthly commission invoice | Credit note to the owner for the commission on the refunded part | s.34(1) |
| Refund across several payments | Allocated to the newest payment first; the refund voucher names the receipt voucher it reverses | |
| Offline bookings created by admin | Same documents and timing as online | |

## 7. What is printed on documents

### 7.1 GST lines and place of supply

Every invoice shows GST as one bold line with the split underneath:

```
GST @ 18%                    ₹432.00
(CGST 9% ₹216.00 + SGST 9% ₹216.00)
```

The split is required by Rule 46. The rule for choosing it:

```
seller_state_code = seller_gstin[0:2]          // GST studio: studio's GSTIN; non-GST: ContCave's UP GSTIN (09)
place_of_supply   = studio.address.state_code  // ALWAYS the studio's location (IGST Act s.12(3)), never the GSTIN or the customer
if seller_state_code == place_of_supply:
    CGST 9% + SGST 9%   // UTGST instead of SGST for UTs without a legislature:
                        // Chandigarh 04, Lakshadweep 31, Andaman & Nicobar 35,
                        // Dadra & Nagar Haveli and Daman & Diu 26, Ladakh 38
else:
    IGST 18%
```

- Print **"Place of supply: [State name] ([code])"** on every invoice, receipt voucher, refund voucher and credit note.
- **GSTIN/location mismatch** (for example a Haryana GSTIN for a Delhi studio): issue with IGST as the rule above gives, and show the studio on the admin "GSTIN state mismatch" list so ContCave can ask the owner for a GSTIN in the studio's state.
- **Before deploy:** check that every studio address has a valid state.

### 7.2 Other fields

| Item | Spec | Rule |
|---|---|---|
| SAC on customer invoices and self-invoices | **997212** "Renting of non-residential property", 18% (today: 998599, change it) | |
| SAC on the commission invoice | 998599 (unchanged) | |
| Customer's state | Asked at checkout and on the offline booking form; printed on every invoice | Rule 46(f) proviso |
| Customer name + address | Required when the booking total reaches ₹50,000. Ask at checkout, and again if an extension takes the total past ₹50,000 | Rule 46(e) |
| Business customer | GSTIN, legal name, address | Rule 46(d) |
| "Reverse charge: No/Yes" | On every invoice ("Yes" on self-invoices) | Rule 46(p) |
| Signature line | GST studio: "Issued by ContCave as authorised representative of [Studio legal name]" | Rule 46(q) |
| Receipt and refund vouchers | In the real seller's name with GSTIN, tax amount and place of supply; the refund voucher names the receipt voucher it reverses | Rules 50, 51 |
| Tax maths | Taxable value + tax = exactly the amount paid (no ₹0.01 drift) | |
| "Subject to Delhi jurisdiction" footer | Leave as is | |

### 7.3 Statement on GST-studio documents

Print on every customer document issued in a GST studio's name:

> This service is supplied by [Studio legal name], GSTIN [GSTIN]. ContCave is an online marketplace that facilitated this booking and issued this document on the supplier's behalf as its authorised representative. Input tax credit on this invoice is available only through the supplier's GST returns; ContCave is not the supplier.

Do **not** print it on non-GST-studio documents, because there ContCave is the supplier.

### 7.4 Document numbers

- **Continue the existing series.** No reset each financial year.
- Fix the duplicate-number bug by giving every seller (each GSTIN, plus ContCave) its own counter with a **short seller prefix**. Each document type gets its own series: invoice, receipt voucher, refund voucher, credit note, supplementary invoice, self-invoice, payment voucher.
- Maximum **16 characters**, letters, digits, `-` and `/` only. A number must never repeat within a financial year (Rule 46(b)).
- A counter that outgrows 16 characters drops the dashes one at a time (`STAB12-2627-9999`, then `STAB122627-10000`, then `STAB122627100000`), so a studio series lasts to 999,999 documents and earlier numbers keep their form.

## 8. Monthly documents for owners

| Owner | Document |
|---|---|
| GST-registered | **Commission invoice**: commission (12%, or 20% on partial cancellations and no-shows) + 18% GST on the bookings counted that month |
| Non-GST | **Self-invoice under reverse charge** by ContCave for the studio shares counted that month (SAC 997212, 18%, "Reverse charge: Yes"), plus a **payment voucher with each payout** (s.31(3)(g), Rule 52). Reverse charge falls due at the earlier of the payout and the self-invoice. Notification 09/2024-CT(Rate) entry 5AB; Rule 47A |

Rules:
- **Dated the last day of the month, created once per owner per month.** Running the job again must never create a second document.
- **A booking counts in the month** its final invoice, cancellation-fee or no-show invoice, supplementary invoice or credit note is issued. Payments still under review and damage charges are never counted.
- **₹20 lakh alert:** warn Finance when a non-GST studio's yearly payouts approach ₹20 lakh (₹10 lakh in Manipur, Mizoram, Nagaland and Tripura). The studio may need to register (CGST s.22).

## 9. Payouts

Online and offline bookings use **one payout calculation** (today online payouts deduct nothing). Payout is T+2 business days after the booking completes, as in host terms 12.3.

| Deduction | Who | Rate | Base |
|---|---|---:|---|
| Commission | GST studios (non-GST: built into the 88% / 30% / 80% share) | 12% / 20% | Booking value before GST |
| GST on commission | GST studios | 18% | Commission |
| GST TCS (CGST s.52) | GST studios | 0.5% | Taxable value of the supply (before GST) |
| **Income-tax TDS (s.393(1) Income-tax Act 2025; old s.194-O)** | **All studios** | **0.1%** | GST studio: booking value before commission and GST. Non-GST studio: the studio's share |
| Recovery (rebooking cost) | Studio that misrepresented | Actual, capped at booking value | |

TDS rules:
- **No TDS** for individual or HUF owners whose gross amount through ContCave in the financial year stays at or under ₹5 lakh **and** who have given their PAN or Aadhaar. Track the yearly total per owner (PAN).
- **5%** if the owner has no valid PAN.
- **Make the TDS rate and section configurable per seller type.** Section 13, question 2 may change the rate for non-GST studios.

Other rules:
- TCS is reported in the month the supply is made (the booking ends).
- Payout statements show every line above.

## 10. Owner tax details

- **GST studios:** PAN = GSTIN characters 3–12. Owner type = the 4th character of the PAN (P individual, H HUF, F firm, C company, others = non-individual). Nothing new to collect.
- **Non-GST studios:** **PAN is a required field at onboarding.** Existing non-GST owners are asked once, before deploy.
- GSTIN validation: format and checksum, with the state code read from the first two digits.

## 11. Emails, pages and the Finance page

**Emails and dashboards**
- **Customer at payment:** booking confirmation with the receipt voucher attached. Replace "Your tax invoice is generated only after the studio approves the booking" with **"Your tax invoice is sent when your booking ends."**
- **Customer when the booking ends:** final tax invoice by email.
- **Customer on refund, cancellation or credit:** refund voucher, cancellation invoice or credit note by email.
- **Customer dashboard:** every document for the booking, downloadable.
- **Owner:** monthly commission invoice or self-invoice by email; payment voucher with each non-GST payout; payout statement with all deductions.
- **Admin Failures tab:** any document that fails to generate, with a retry. Receipt and refund vouchers retry like invoices.
- **Admin lists:** GSTIN state mismatch, ₹20 lakh alerts, non-GST owners missing a PAN, damage claims waiting for approval.

**Finance page**
1. **Pick a month.** Defaults to the last completed month.
2. **One row per owner:** GST status, studios, bookings, total, and that month's document (commission invoice or self-invoice). The current month shows "Issued after month end".
3. **Open an owner:** each booking's ⋯ menu lists its documents (receipt vouchers, refund vouchers, final invoice, cancellation invoice, credit notes, supplementary invoices, damage receipts).
4. **Monthly register CSV** with every document's number, date, type, seller GSTIN, booking, customer or owner, customer GSTIN, place of supply, taxable value, CGST, SGST, UTGST, IGST and total. Also:
   - advances received and adjusted (GSTR-1 tables 11A/11B)
   - TCS per state (GSTR-8)
   - TDS per owner (PAN)
   - reverse-charge liability

   Filtering by seller GSTIN gives each GST studio its own GSTR-1 list.

### 11.1 Admin panel: access for the accounts team

Add an **"Accounts" role** that can see and download these documents, without full admin rights:

| Document | Where it's found | Filters |
|---|---|---|
| **Customer documents**: tax invoices, receipt vouchers, refund vouchers, credit notes, supplementary invoices, damage receipts | Per booking, and in one searchable list | Month, document type, seller GSTIN, studio, owner, customer, booking ID, document number |
| **Commission invoices** (GST owners) and **self-invoices** (non-GST owners) | Per owner per month, and in one list | Month, owner, GST status |
| **Payment vouchers** (non-GST payouts) | Per payout, and in one list | Month, owner |
| **Settlement statements** | Per payout, and a monthly statement per owner | Month, owner, studio, payout status |

A **settlement statement** shows, for each payout:
- the owner, studio, payout date and bank reference
- every booking it covers, with booking value and GST
- every deduction: commission, GST on commission, TCS, TDS, recovery
- the net amount paid

The monthly statement per owner adds up all payouts in the month and ties to the commission invoice or self-invoice.

Every list has single-PDF download, **bulk ZIP download** of the filtered list, and **CSV export**.

### 11.2 Admin panel: creating credit notes and payment vouchers by hand

The Accounts role (and admins) can create these two documents from the panel, for cases the automatic flow doesn't cover:

**Custom credit note**
- Always against an **already issued tax invoice or supplementary invoice**: pick the booking, then the invoice.
- Issued in the **same seller's name and GSTIN** as that invoice, with the same place of supply and tax split. For GST studios that means the studio's name, as authorised representative.
- Required fields:
  - amount: taxable value. GST is calculated automatically. The total of all credit notes can **never exceed the invoice's value**.
  - reason, from a list (goodwill, service shortfall, pricing error, other) plus free text
  - whether money is being refunded to the customer
- If refunded, it creates the refund through the normal refund flow.
- If the date is **after 30 Nov following the invoice's financial year**, the panel issues a **financial credit note without GST** and says so.
- If the customer is a business (has a GSTIN), show a note that the customer must reverse its input credit.
- Flows into the monthly register. For GST studios it also creates the matching commission credit note on the owner's next monthly document.

**Custom payment voucher**
- For **non-GST owners only**. Under the rules, a payment voucher is only for payments on reverse-charge supplies (Rule 52). For GST owners the panel shows the settlement statement instead.
- Pick the owner and the payout, or record a manual or offline payment: amount, date, payment mode, bank reference.
- Issued in ContCave's name, with the next number in ContCave's payment-voucher series.
- The amount must match a real payout. It also feeds the reverse charge due date (the earlier of payment and self-invoice).

**Rules for every manually created document**
- **Preview before issuing.** Once issued, a document can **never be edited or deleted**. To correct a credit note, issue a new document that reverses it.
- Uses the same number series as automatic documents, with no separate manual series.
- **Audit log:** who created it, when, the reason, and what it's linked to. Visible to admin.
- Emailed to the customer (credit note) or owner (payment voucher) on issue, with an option to skip the email.
- Appears in the customer or owner dashboard and the monthly register like any other document.

All other admin views stay as they are.

## 12. Host terms: replace clause 12

No notice email is sent to existing hosts (founder decision, 1 Dec 2026). Clause 12.6(b) waits on CA question 2 in section 15.

```tsx
<S>12. Payments and Payouts</S>
<C>12.1 The Company collects payment from the Client through the Platform&apos;s payment gateway, in its capacity as an E-Commerce Operator: on behalf of the Host where the Host is GST-registered, and as supplier of the studio services where the Host is not GST-registered (clause 12.5(c)).</C>
<C>12.2 The Company shall deduct the Platform Commission (12% of the Booking Value, or the share set out in Clauses 5.1 and 6.2 for cancelled Bookings and No-Shows), together with applicable GST on such Commission, from all Bookings processed through the Platform, including Managed Bookings where the Company provides end-to-end booking management services, prior to Payout. No Platform Commission applies to Damage Charges.</C>
<C>12.3 Payouts shall be processed within T+2 (two) business days from the date of completion of the Booking (i.e., the shoot date), provided there is no active dispute, damage claim, No-Show report, or refund request pending in respect of that Booking. Where any such matter is pending, the Payout for that Booking shall be released within T+2 business days of its resolution. For a cancelled Booking or a No-Show, the period runs from the date of the cancellation or No-Show report. Where the Host changes their bank account details, Payouts shall be held for 3 (three) days from the change as a security measure and released after that.</C>
<C>12.4 The Host must provide accurate bank account details, PAN and, where applicable, GSTIN for payout processing. Where the Host is GST-registered, the Host is responsible for ensuring its GSTIN is valid for the State or Union Territory in which the listed studio is located. Payouts cannot be processed without valid banking and tax details.</C>
<C>12.5 Invoicing: (a) Where the Host is GST-registered, the Host appoints the Company as its authorised representative to generate, sign and issue, in the Host&apos;s legal name and under its GSTIN, all receipt vouchers, refund vouchers, tax invoices, supplementary invoices and credit notes for Bookings made through the Platform. The Client receives a receipt voucher when payment is made and a tax invoice when the Booking ends. The Host remains the supplier of the studio services and is responsible for reporting these documents in its GST returns and paying the GST on them. The Company shall make available each month a list of all documents issued in the Host&apos;s name. (b) The Company shall issue to a GST-registered Host, dated the last day of each month, a consolidated commission invoice covering the Platform Commission and applicable GST on all Bookings invoiced in that month, including cancellation fees and No-Shows, adjusted for any credit notes; no separate payment is required from the Host, as the Commission is netted from amounts already collected. (c) Where the Host is not GST-registered, the Company is the supplier of the studio services to the Client and shall issue all Client documents in its own name and GSTIN. The Company obtains the studio services from the Host for the Host&apos;s share of the Booking Value (88%, or the share set out in the Cancellation Policy), and shall issue in respect of them a monthly self-invoice under reverse charge and a payment voucher with each Payout. The Host is not required to issue any invoice or bill of supply. The Host shall inform the Company immediately on obtaining GST registration; Bookings first paid after the Company records the Host&apos;s GSTIN shall be governed by clauses 12.5(a) and 12.5(b).</C>
<C>12.6 Taxes and Statutory Deductions: (a) Where the Host is GST-registered, the Host is the supplier of the studio services and the Company acts as E-Commerce Operator. Accordingly, the Company shall (i) collect Tax Collected at Source (TCS) at the applicable rate (presently 0.5%) under Section 52 of the CGST Act, 2017, deposited against the Host&apos;s GSTIN, and (ii) deduct Tax Deducted at Source (TDS) at the applicable rate (presently 0.1%) under Section 393(1) of the Income-tax Act, 2025 (corresponding to erstwhile Section 194-O of the Income-tax Act, 1961), deposited against the Host&apos;s PAN. No separate deduction under Section 194H shall apply to the Platform Commission. (b) Where the Host is not GST-registered, the Company shall deduct TDS at the applicable rate (presently 0.1%) under Section 393(1) of the Income-tax Act, 2025, deposited against the Host&apos;s PAN. The Company may notify the Host when its payouts through the Platform approach the GST registration threshold; the Host remains responsible for determining and obtaining its own registration. (c) TDS shall be deducted at the higher rate prescribed by law where the Host has not furnished a valid PAN. (d) The Company shall file the prescribed statutory returns (including Form GSTR-8 in respect of TCS and the applicable TDS return) and issue TDS certificates within the timelines prescribed under law. Each Party remains responsible for its own tax compliance, including GST and income-tax filings.</C>
<C>12.7 Damage Charges: Damage Charges are levied only to make good an actual loss or damage to the Host&apos;s property, at the actual cost of repair or replacement, supported by a bill or quotation submitted by the Host and approved by the Company. Damage Charges are passed to the Host in full and are not consideration for any service.</C>
<C>12.8 Misrepresentation: Where a studio is materially misrepresented or inaccessible, the Client receives a full refund and the Host shall bear the cost of rebooking the Client (capped at the Booking Value), which the Company may recover from the Host&apos;s future Payouts.</C>
```

## 13. Outside the code

**Compliance tasks (Finance)**
1. **TCS registration in every state** where ContCave has GST-registered studios, including UP. The normal UP GSTIN does not cover TCS. Each registration files GSTR-8 monthly by the 10th and pays TCS in cash. GST Council TCS FAQ Q8, Q10, Q19.
2. **Income-tax TDS:** a TAN for ContCave; deposit by the 7th of the next month; quarterly returns; quarterly certificates to studios.

**Questions for the CA**
1. **Reverse charge tax head:** for a non-GST studio outside UP, which head do we pay reverse-charge GST under, given ContCave is registered only in UP?
2. **TDS for non-GST studios:** ContCave is the seller and buys the studio's service. Is 0.1% e-commerce TDS (s.393(1) / old 194-O) right, on the studio's share as the base? Or does rent TDS (10% above ₹50,000 a month) apply? We have built 0.1% as the founder's decision, with the rate configurable.
3. **Rebooking cost:** is GST due on the rebooking cost recovered from a studio that misrepresented itself?
4. **₹5 lakh TDS exemption:** once an individual owner crosses ₹5 lakh in the year, is TDS due on the earlier amounts too, or only from that point?

## 14. Defaults built in (founder can change)

| Point | Default |
|---|---|
| Final invoice when not marked complete | 24 hours after the session's end time |
| Address for bookings of ₹50,000 or more | Asked at checkout, and again when an extension crosses ₹50,000 |
| Proof of damage cost | Studio uploads a bill or quote; admin approves |
| Rebooking cost recovery | Deducted from the studio's future payouts |
| GSTIN state ≠ studio state | Issue with IGST and flag it to admin; don't block bookings |
| PAN for non-GST studios | Required at onboarding |

## 15. Legal check, 1 Dec 2026

Every claim above was checked against the CGST, IGST and UTGST Acts and Rules, CBIC circulars and notifications, and the Income-tax Act 2025. Confirmed as written: sections 2–5 (the maths to the paisa), receipt and refund vouchers, the 30-day final invoice, cancellation charges at the principal rate (Circular 178 paras 11.3–11.4), damage without GST when it covers an actual, documented loss (paras 7.1.4–7.1.6), place of supply from the studio's address (IGST s.12(3)), UTGST states, SAC 997212 at 18%, TCS 0.5% and GSTR-8, 0.1% TDS for GST studios (s.393(1)), numbering (Rule 46(b)) and the ₹20 lakh threshold.

### Corrections built into the code

1. **Credit-note deadline** is 30 Nov after the financial year **or the supplier's annual-return date, whichever is earlier**. For documents in a GST studio's name, the supplier is the studio.
2. **Business-customer credit notes** reduce the supplier's tax only once the customer has reversed its input credit (s.34(2) proviso, from 1 Oct 2025). The register keeps them pending until Finance records the reversal date on the credit note (`reversalRecordedAt`), and the tax reduction counts in that month.
3. **Non-GST studios record the owner's location**, not just the studio's: the reverse-charge tax head depends on it.
4. **Monthly list for GST studios** follows the GSTR-1 layout (B2B, B2C, advances in table 11, ECO supplies in table 14 with ContCave's TCS GSTIN for the state).
5. **Customer state on invoices** comes from the Rule 46 proviso for ECO supplies (Circular 242/2024), not "Rule 46(f) proviso".
6. **Damage charges** are only at the actual cost backed by a bill or quote; a flat damage fee would be consideration and taxable.
7. **Numbers past 16 characters** (Rule 46(b)) used to fail; they now drop their dashes (`STAB122627-10000`, then `STAB122627100000`), so every number that was valid before keeps its exact form.

### Waiting on the CA (not built until answered)

1. **Reverse charge outside UP.** For a non-GST studio whose owner is in another state, the reverse charge is likely CGST + SGST of that state, which ContCave cannot pay or credit from UP without registering there. If so, about 18% of the studio share is a cost per booking.
2. **TDS for non-GST studios.** ContCave buys the space, so 0.1% e-commerce TDS likely does not fit; 10% rent TDS above ₹50,000 a month likely applies.
3. **GSTIN from another state than the studio.** Whether the studio must register in the studio's state, and whether the IGST default is safe.
4. **₹5 lakh TDS limit.** Our reading: once crossed, TDS is due on the whole year's amount.
5. **No commission TDS (194H)** rests on reading the s.393 carve-out, not on a CBDT circular.
6. **Rebooking cost:** probably compensation and not taxable.
7. **Composition-scheme studios** cannot sell through an e-commerce operator (s.10(2A)(c)). Whether ContCave can work with them as non-GST studios, or must refuse them.

Until the CA answers on the self-invoice (section 8), V2 bookings of non-GST studios stay in the legacy monthly bill of supply on purpose, so their studio shares keep a monthly document.

### Default (founder can change)

- **Studios over ₹5 crore turnover:** their business-customer invoices would need an IRN. Not supported yet: such studios are flagged and business invoices are blocked for them.
- **Switch-over month (one-time exception to "once per owner per month"):** in the month the code is deployed a GST owner can get two commission invoices: the legacy one for bookings paid before deploy (by booking date, `CCM` series) and the V2 one for bookings invoiced to customers that month (`CC` series). They never cover the same booking.
