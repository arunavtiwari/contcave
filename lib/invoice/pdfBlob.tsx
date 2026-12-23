import { Document, Font, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import path from "path";
import type { ComponentProps } from "react";

import { GST_PERCENT } from "@/constants/gst";
import { DOCUMENT_TYPE_LABELS } from "@/lib/admin/documentLabels";

import { amountInWords } from "./amountInWords";
import { type TaxHead, taxSplit } from "./taxHead";

Font.register({
  family: "Geist",
  fonts: [
    {
      src: path.join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans/Geist-Regular.ttf"),
      fontWeight: "normal",
    },
    {
      src: path.join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans/Geist-Bold.ttf"),
      fontWeight: "bold",
    },
  ],
});

type InvoiceDocumentType =
  | "CUSTOMER_STUDIO_TAX_INVOICE"
  | "CUSTOMER_ARKANET_TAX_INVOICE"
  | "OWNER_MONTHLY_COMMISSION_INVOICE"
  | "OWNER_MONTHLY_BILL_OF_SUPPLY"
  | "OWNER_MONTHLY_SELF_INVOICE"
  | "SUPPLEMENTARY_INVOICE"
  | "CREDIT_NOTE"
  | "RECEIPT_VOUCHER"
  | "REFUND_VOUCHER"
  | "DAMAGE_RECEIPT"
  | "PAYMENT_VOUCHER"
  | "SETTLEMENT_STATEMENT";

/** Printed only on V2 customer documents. */
export type GstDocumentFields = {
  taxHead: TaxHead;
  placeOfSupply: string;
  reverseCharge: boolean;
  issuedOnBehalfOf: string | null;
};

export type InvoiceParty = {
  name: string;
  legalName?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  label?: string;
  /** V2 buyers: "State name (code)", printed as the state of customer. */
  stateLabel?: string | null;
};

export type InvoiceLineItem = {
  description: string;
  subText?: string | null;
  sac?: string | null;
  quantity?: string | number | null;
  rate?: number | null;
  taxableValue: number;
  cgstRate?: number | null;
  cgstAmount?: number | null;
  sgstRate?: number | null;
  sgstAmount?: number | null;
  igstRate?: number | null;
  igstAmount?: number | null;
  /** Statement figures, one per `columns` heading; without them the row shows its taxable value. */
  amounts?: number[];
};

export type InvoiceTaxBreakup = {
  taxableValue: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalTax: number;
};

export type InvoicePDFData = {
  documentType: InvoiceDocumentType;
  invoiceNumber: string;
  invoiceDate: Date;
  placeOfSupply?: string | null;
  billingPeriod?: string | null;
  paymentMode?: string | null;
  bookingId?: string | null;
  studioName?: string | null;
  bookingDate?: Date | null;
  durationLabel?: string | null;
  billedBy: InvoiceParty;
  billedTo: InvoiceParty;
  lineItems: InvoiceLineItem[];
  amount: number;
  gstAmount?: number | null;
  taxBreakup?: InvoiceTaxBreakup | null;
  totalAmount: number;
  notes: string[];
  /** Omitted on a damage receipt, which records compensation, not a supply. */
  sac?: { code: string; description?: string };
  gst?: GstDocumentFields;
  /** Seller on whose behalf ContCave issues a document that carries no GST fields. */
  issuedOnBehalfOf?: string | null;
  referenceLine?: string | null;
  /** Replaces the payment mode, SAC and booking cells under the header (settlement statements). */
  metaCells?: Array<{ label: string; value: string }>;
  /** Replaces the SAC, quantity, rate and amount columns with these amount headings (settlement statements). */
  columns?: string[];
  /** Shows only the grand total row, under this label, instead of the amount and GST rows. */
  totalLabel?: string;
};

const styles = StyleSheet.create({
  page: {
    fontFamily: "Geist",
    backgroundColor: "#ffffff",
    color: "#222222",
    paddingBottom: 32,
  },
  header: {
    backgroundColor: "#0f0e0c",
    color: "#ffffff",
    paddingHorizontal: 28,
    paddingVertical: 24,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  brandBox: {
    width: "56%",
  },
  brandName: {
    fontSize: 22,
    fontWeight: "bold",
    lineHeight: 1.08,
  },
  brandSub: {
    color: "#c8a96e",
    fontSize: 7,
    marginTop: 3,
  },
  docBox: {
    alignItems: "flex-end",
    width: "40%",
  },
  docLabel: {
    color: "#c8a96e",
    fontSize: 7,
  },
  docTitle: {
    fontSize: 16,
    fontWeight: "bold",
    marginTop: 3,
    textAlign: "right",
  },
  docMeta: {
    color: "#aaaaaa",
    fontSize: 8,
    lineHeight: 1.35,
    marginTop: 5,
    textAlign: "right",
  },
  section: {
    paddingHorizontal: 28,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eeeeee",
  },
  sectionTitle: {
    color: "#777777",
    fontSize: 8,
    marginBottom: 5,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  half: {
    width: "48%",
  },
  thirds: {
    flexDirection: "row",
    gap: 20,
  },
  metaItem: {
    width: "32%",
  },
  label: {
    color: "#777777",
    fontSize: 8,
    marginBottom: 3,
  },
  value: {
    color: "#111111",
    fontSize: 9,
    lineHeight: 1.28,
  },
  valueBold: {
    color: "#111111",
    fontSize: 10,
    fontWeight: "bold",
    lineHeight: 1.28,
  },
  muted: {
    color: "#666666",
    fontSize: 8,
    lineHeight: 1.25,
  },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 2,
    borderBottomColor: "#111111",
    paddingBottom: 5,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#eeeeee",
    paddingVertical: 7,
  },
  th: {
    color: "#777777",
    fontSize: 8,
    fontWeight: "bold",
  },
  td: {
    fontSize: 9,
    lineHeight: 1.25,
  },
  colDesc: { width: "42%" },
  colSac: { width: "14%" },
  colQty: { width: "12%", textAlign: "right" },
  colRate: { width: "16%", textAlign: "right" },
  colAmount: { width: "16%", textAlign: "right" },
  totalsWrap: {
    paddingHorizontal: 28,
    paddingVertical: 10,
    alignItems: "flex-end",
    borderBottomWidth: 1,
    borderBottomColor: "#eeeeee",
  },
  totals: {
    width: 260,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  grand: {
    borderTopWidth: 2,
    borderTopColor: "#111111",
    marginTop: 4,
    paddingTop: 5,
  },
  grandText: {
    fontSize: 12,
    fontWeight: "bold",
  },
  notes: {
    paddingHorizontal: 28,
    paddingVertical: 8,
  },
  noteText: {
    color: "#555555",
    fontSize: 7.5,
    lineHeight: 1.22,
    marginBottom: 2,
  },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#0f0e0c",
    color: "#aaaaaa",
    paddingHorizontal: 28,
    paddingVertical: 8,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: {
    fontSize: 7.5,
  },
});

export function pdfMoney(value: number | null | undefined) {
  return `Rs. ${(Number(value || 0)).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function shortDate(value: Date | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(value);
}

function longDate(value: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(value);
}

const SETTLEMENT_STATEMENT_LABEL = "Settlement statement";

function documentTitle(documentType: InvoiceDocumentType) {
  if (documentType === "SETTLEMENT_STATEMENT") return SETTLEMENT_STATEMENT_LABEL;
  if (documentType === "CUSTOMER_STUDIO_TAX_INVOICE" || documentType === "CUSTOMER_ARKANET_TAX_INVOICE" || documentType === "OWNER_MONTHLY_COMMISSION_INVOICE") return "Tax invoice";
  return DOCUMENT_TYPE_LABELS[documentType];
}

function partyTitles({ documentType, gst }: InvoicePDFData): [string, string] {
  if (documentType === "PAYMENT_VOUCHER") return ["Paid to", "Paid by"];
  if (gst?.reverseCharge) return ["Supplier", "Recipient and issuer"];
  if (documentType === "RECEIPT_VOUCHER" || documentType === "DAMAGE_RECEIPT") return ["Issued by", "Received from"];
  if (documentType === "REFUND_VOUCHER") return ["Issued by", "Refunded to"];
  if (documentType === "CREDIT_NOTE") return ["Issued by", "Issued to"];
  if (documentType === "SETTLEMENT_STATEMENT") return ["Paid by", "Paid to"];
  return ["Billed by", "Billed to"];
}

function headerMeta(data: InvoicePDFData) {
  const placeOfSupply = data.gst?.placeOfSupply ?? data.placeOfSupply;
  return [
    `No: ${data.invoiceNumber}`,
    `Date: ${longDate(data.invoiceDate)}`,
    ...(placeOfSupply ? [`Place of supply: ${placeOfSupply}`] : []),
    ...(data.gst ? [`Reverse charge: ${data.gst.reverseCharge ? "Yes" : "No"}`] : []),
    ...(data.referenceLine ? [data.referenceLine] : []),
  ].join("\n");
}

function gstTotals(tax: InvoiceTaxBreakup, gst: GstDocumentFields) {
  const split = taxSplit(tax, gst.taxHead).map((part) => `${part.label} ${part.percent}% ${pdfMoney(part.amount)}`).join(" + ");
  return (
    <>
      <View style={styles.totalRow}>
        <Text style={styles.valueBold}>{gst.reverseCharge ? `GST @ ${GST_PERCENT}% paid by the recipient` : `GST @ ${GST_PERCENT}%`}</Text>
        <Text style={styles.valueBold}>{pdfMoney(tax.totalTax)}</Text>
      </View>
      <Text style={styles.muted}>({split})</Text>
    </>
  );
}

const documentTypeMeta = (documentType: InvoiceDocumentType) =>
  documentType === "SETTLEMENT_STATEMENT" ? SETTLEMENT_STATEMENT_LABEL : DOCUMENT_TYPE_LABELS[documentType];

/** A party's label, unless it only repeats the printed name (ContCave's "By Arkanet Ventures LLP" under Arkanet Ventures LLP). */
export function partyLabel(party: InvoiceParty, printedName: string) {
  if (!party.label) return null;
  return party.label.replace(/^by\s+/i, "").trim().toLowerCase() === printedName.trim().toLowerCase() ? null : party.label;
}

function partyBlock(title: string, party: InvoiceParty) {
  const printedName = party.legalName || party.name;
  const label = partyLabel(party, printedName);
  return (
    <View style={styles.half}>
      <Text style={styles.label}>{title}</Text>
      <Text style={styles.valueBold}>{printedName}</Text>
      {label ? <Text style={styles.muted}>{label}</Text> : null}
      {party.address ? <Text style={styles.value}>{party.address}</Text> : null}
      {party.phone ? <Text style={styles.value}>Phone: {party.phone}</Text> : null}
      {party.email ? <Text style={styles.value}>Email: {party.email}</Text> : null}
      {party.gstin ? <Text style={styles.valueBold}>GSTIN: {party.gstin}</Text> : null}
      {party.stateLabel ? <Text style={styles.value}>State of customer: {party.stateLabel}</Text> : null}
    </View>
  );
}

function descriptionCell(item: InvoiceLineItem, style: ComponentProps<typeof View>["style"]) {
  return (
    <View style={style}>
      <Text style={styles.td}>{item.description}</Text>
      {item.subText ? <Text style={styles.muted}>{item.subText}</Text> : null}
    </View>
  );
}

const STATEMENT_AMOUNT_WIDTH = 16;

/** A statement's table: the description, then one right-aligned amount per heading. */
function statementTable(columns: string[], lineItems: InvoiceLineItem[]) {
  const amountWidth = `${STATEMENT_AMOUNT_WIDTH}%`;
  const amountStyle = [styles.colAmount, { width: amountWidth }];
  const descStyle = { width: `${100 - STATEMENT_AMOUNT_WIDTH * columns.length}%` };
  return (
    <>
      <View style={styles.tableHeader}>
        <Text style={[styles.th, descStyle]}>Description</Text>
        {columns.map((heading) => <Text key={heading} style={[styles.th, ...amountStyle]}>{heading}</Text>)}
      </View>
      {lineItems.map((item, index) => (
        <View key={`${item.description}-${index}`} style={styles.tableRow}>
          {descriptionCell(item, descStyle)}
          {(item.amounts ?? [item.taxableValue]).map((amount, column) => (
            <Text key={columns[column] ?? column} style={[styles.td, ...amountStyle]}>{pdfMoney(amount)}</Text>
          ))}
        </View>
      ))}
    </>
  );
}

const InvoiceDocument = (data: InvoicePDFData) => {
  const tax = data.taxBreakup || {
    taxableValue: data.amount,
    cgstRate: 0,
    cgstAmount: 0,
    sgstRate: 0,
    sgstAmount: 0,
    igstRate: 0,
    igstAmount: 0,
    totalTax: data.gstAmount || 0,
  };
  const showTax = tax.totalTax > 0;
  const [sellerTitle, buyerTitle] = partyTitles(data);
  const onBehalfOf = data.gst?.issuedOnBehalfOf ?? data.issuedOnBehalfOf ?? null;
  const isSupply = Boolean(data.sac);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandBox}>
            <Text style={styles.brandName}>{(data.gst?.reverseCharge ? data.billedTo : data.billedBy).name}</Text>
            <Text style={styles.brandSub}>
              {data.documentType === "CUSTOMER_STUDIO_TAX_INVOICE" || data.documentType === "OWNER_MONTHLY_BILL_OF_SUPPLY" || onBehalfOf ? "Studio partner via ContCave" : "ContCave billing"}
            </Text>
          </View>
          <View style={styles.docBox}>
            <Text style={styles.docLabel}>Document</Text>
            <Text style={styles.docTitle}>{documentTitle(data.documentType)}</Text>
            <Text style={styles.docMeta}>{headerMeta(data)}</Text>
          </View>
        </View>

        <View style={styles.section}>
          {data.metaCells ? (
            <View style={styles.thirds}>
              {data.metaCells.map((cell) => (
                <View key={cell.label} style={styles.metaItem}>
                  <Text style={styles.label}>{cell.label}</Text>
                  <Text style={styles.valueBold}>{cell.value}</Text>
                </View>
              ))}
            </View>
          ) : (
          <View style={styles.thirds}>
            <View style={styles.metaItem}>
              <Text style={styles.label}>{data.billingPeriod ? "Billing period" : "Payment mode"}</Text>
              <Text style={styles.valueBold}>{data.billingPeriod || data.paymentMode || "Online"}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.label}>SAC code</Text>
              <Text style={styles.valueBold}>{data.sac?.code ?? "Not applicable"}</Text>
              {data.sac?.description ? <Text style={styles.muted}>{data.sac.description}</Text> : null}
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.label}>{data.bookingId ? "Booking ID" : "Document type"}</Text>
              <Text style={styles.valueBold}>{data.bookingId || documentTypeMeta(data.documentType)}</Text>
            </View>
          </View>
          )}
        </View>

        <View style={[styles.section, styles.row]}>
          {partyBlock(sellerTitle, data.billedBy)}
          {partyBlock(buyerTitle, data.billedTo)}
        </View>

        {(data.studioName || data.bookingDate || data.durationLabel) ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Booking details</Text>
            <View style={styles.thirds}>
              <View style={styles.metaItem}>
                <Text style={styles.label}>Studio</Text>
                <Text style={styles.valueBold}>{data.studioName || "-"}</Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={styles.label}>Booking date</Text>
                <Text style={styles.valueBold}>{shortDate(data.bookingDate) || "-"}</Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={styles.label}>Duration</Text>
                <Text style={styles.valueBold}>{data.durationLabel || "-"}</Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          {data.columns ? statementTable(data.columns, data.lineItems) : (
          <>
          <View style={styles.tableHeader}>
            <Text style={[styles.th, styles.colDesc]}>Description</Text>
            <Text style={[styles.th, styles.colSac]}>SAC</Text>
            <Text style={[styles.th, styles.colQty]}>Qty</Text>
            <Text style={[styles.th, styles.colRate]}>Rate</Text>
            <Text style={[styles.th, styles.colAmount]}>{isSupply ? "Taxable value" : "Amount"}</Text>
          </View>
          {data.lineItems.map((item, index) => (
            <View key={`${item.description}-${index}`} style={styles.tableRow}>
              {descriptionCell(item, styles.colDesc)}
              <Text style={[styles.td, styles.colSac]}>{item.sac || data.sac?.code || "-"}</Text>
              <Text style={[styles.td, styles.colQty]}>{item.quantity ?? "-"}</Text>
              <Text style={[styles.td, styles.colRate]}>{item.rate != null ? pdfMoney(item.rate) : "-"}</Text>
              <Text style={[styles.td, styles.colAmount]}>{pdfMoney(item.taxableValue)}</Text>
            </View>
          ))}
          </>
          )}
        </View>

        <View style={styles.totalsWrap} wrap={false}>
          <View style={styles.totals}>
            {data.totalLabel ? null : (
            <>
            <View style={styles.totalRow}>
              <Text style={styles.value}>{isSupply ? "Taxable amount" : "Amount"}</Text>
              <Text style={styles.value}>{pdfMoney(data.amount)}</Text>
            </View>
            {showTax && data.gst ? gstTotals(tax, data.gst) : showTax ? (
              <>
                {tax.igstAmount > 0 ? (
                  <View style={styles.totalRow}>
                    <Text style={styles.muted}>IGST @ {(tax.igstRate * 100).toFixed(0)}%</Text>
                    <Text style={styles.muted}>{pdfMoney(tax.igstAmount)}</Text>
                  </View>
                ) : null}
                {tax.cgstAmount > 0 ? (
                  <View style={styles.totalRow}>
                    <Text style={styles.muted}>CGST @ {(tax.cgstRate * 100).toFixed(0)}%</Text>
                    <Text style={styles.muted}>{pdfMoney(tax.cgstAmount)}</Text>
                  </View>
                ) : null}
                {tax.sgstAmount > 0 ? (
                  <View style={styles.totalRow}>
                    <Text style={styles.muted}>SGST @ {(tax.sgstRate * 100).toFixed(0)}%</Text>
                    <Text style={styles.muted}>{pdfMoney(tax.sgstAmount)}</Text>
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.totalRow}>
                <Text style={styles.muted}>GST</Text>
                <Text style={styles.muted}>Not applicable</Text>
              </View>
            )}
            </>
            )}
            <View style={[styles.totalRow, styles.grand]}>
              <Text style={styles.grandText}>{data.totalLabel ?? (data.gst?.reverseCharge ? "Total to supplier" : "Total")}</Text>
              <Text style={styles.grandText}>{pdfMoney(data.totalAmount)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section} wrap={false}>
          <Text style={styles.valueBold}>Amount in words</Text>
          <Text style={styles.value}>{amountInWords(data.totalAmount)}</Text>
        </View>

        {onBehalfOf ? (
          <View style={styles.section} wrap={false}>
            <Text style={styles.valueBold}>Issued by ContCave as authorised representative of {onBehalfOf}</Text>
          </View>
        ) : null}

        <View style={styles.notes} wrap={false}>
          <Text style={styles.sectionTitle}>Terms and notes</Text>
          {data.notes.map((note, index) => (
            <Text key={`${note}-${index}`} style={styles.noteText}>{index + 1}. {note}</Text>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>Generated via ContCave</Text>
          <Text style={styles.footerText}>contcave.com</Text>
        </View>
      </Page>
    </Document>
  );
};

async function renderPdf(data: InvoicePDFData): Promise<Blob> {
  const buffer = await renderToBuffer(<InvoiceDocument {...data} />);
  return new Blob([new Uint8Array(buffer)], { type: "application/pdf" });
}

export async function generateInvoicePDFBlob(data: InvoicePDFData): Promise<Blob> {
  const forbidden = /\b(TDS|194C|194H|Form 16A)\b/i;
  const searchableText = JSON.stringify(data);
  if (forbidden.test(searchableText)) {
    throw new Error("Invoice templates must not contain TDS references");
  }
  return await renderPdf(data);
}

/** Settlement statements list every payout deduction, TDS included, so they skip the customer-document text guard. */
export async function generateStatementPDFBlob(data: InvoicePDFData & { documentType: "SETTLEMENT_STATEMENT" }): Promise<Blob> {
  return await renderPdf(data);
}
