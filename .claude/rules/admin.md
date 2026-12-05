---
paths:
  - "app/(admin)/**"
  - "app/actions/admin*"
  - "app/actions/loginAdmin.ts"
  - "components/admin/**"
  - "lib/admin/**"
  - "lib/user/permissions.ts"
  - "lib/user/passwordLink.ts"
  - "constants/adminNav.ts"
---

# Admin

## Admin permissions

Staff access is permission-based, from one map in `lib/user/permissions.ts`: `ADMIN` holds every permission, `FINANCE` holds `bookings.view`, `documents.view` and `creditNotes.create`. Their bookings page (no tabs) is grouped by studio owner for one IST month (`?month=YYYY-MM`, default the last completed month; bookings by start date). Each owner row shows GST status, counts, total and that month's existing commission invoice or bill of supply; each booking's downloads menu has only its own vouchers and customer invoices (`getFinanceBookingsByOwner`, `lib/admin/financeOwnerGroups.ts`, `lib/admin/bookingDownloads.ts`).

The Finance page (`/admin/dashboard/finance`, `documents.view`, `app/actions/adminFinanceActions.ts`) has tabs for customer and owner documents, settlements, monthly statements and owner tax checks, with CSV, ZIP and document-register downloads (`lib/admin/financeRegister.ts`). Finance reads existing documents and never generates invoices or vouchers; the only documents it creates are manual credit notes (`creditNotes.create`, `lib/admin/manualCreditNote.ts`, refunding through `CancellationService.refund`), and with the same permission it records a business customer's input-credit reversal on a credit note (`InvoiceService.recordRecipientReversal`, one guarded write: it counts in GSTR-1 for the month it is recorded, `reversalRecordedAt`, so filed months never change; the customer's own date is kept in `recipientReversedAt` and both show in the register). ContCave's TCS GSTIN per state is an `owners.manage` setting (`lib/admin/tcsGstinSettings.ts`). Document type names come from `lib/admin/documentLabels.ts` only. Never compare roles directly for admin features:

- Pages: `await requireAdminPage("permission")` from `lib/admin/guard.ts` (redirects to the user's own admin home).
- Server functions: `requirePermission("permission")`; actions: `createAction(schema, { requireAuth: true, allowedRoles: rolesWith("permission") }, ...)`.
- Navigation and booking tabs filter by permission (`constants/adminNav.ts`, `lib/admin/bookingTabs.ts`).

Admins manage staff at `/admin/dashboard/users`: adding a finance or admin user emails a set-password link (`sendPasswordLink` in `lib/user/passwordLink.ts`). An admin can't change their own role, the last admin can't be removed, and studio owners can't be made finance.

## Admin pages

- `AdminPage` (`components/admin/AdminPage.tsx`) is the only layout: `stats`, then `toolbar`, then content.
  - Stats: `StatGrid` of `StatCard`, always with an `icon` and a `tone` (info, success, warning, danger, neutral).
  - Toolbar: `AdminFilterBar`. Tabs or filters sit on the left; search, buttons and switches sit on the far right. Nothing goes above the stats.
  - Several views on one page are `AdminTabs` driven by `?tab=`, never tables stacked one after another.
  - Every table has a `TablePagination` footer, column headers, and fills the remaining viewport height (sticky header, rows scroll, footer pinned) via `AdminPage`.
  - Column alignment: text left, numbers right (`tabular-nums`), status badges centered, the last column is "Actions" with `RowActions`. Expandable rows toggle on a click anywhere on the row, with a chevron button for keyboard users.
  - Row actions: one `RowActions` ⋯ menu per row, with destructive actions last and in red.
- **Skeletons change with the layout.** `AdminPageSkeleton`, `AdminFilterBarSkeleton` and `StatCardSkeleton` mirror the real components box for box. Pass `subtext` only when the real cards have one.
