"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { FiActivity, FiAlertTriangle, FiCheckCircle, FiDownload, FiEdit3, FiEye, FiRefreshCw } from "react-icons/fi";

import type { AdminJobLogRow, AdminJobLogStats } from "@/app/actions/adminJobLogActions";
import AdminFilterBar, { toolbarGroupClass } from "@/components/admin/AdminFilterBar";
import AdminPage from "@/components/admin/AdminPage";
import { CompactPill } from "@/components/admin/bookings/shared";
import JobLogsTableHeader, { JOB_LOG_COLUMNS, JOB_LOG_TABLE_CLASS } from "@/components/admin/JobLogsTableHeader";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Pill from "@/components/ui/Pill";
import RowActions from "@/components/ui/RowActions";
import Select, { type SelectOption } from "@/components/ui/Select";
import StatCard, { StatGrid } from "@/components/ui/StatCard";
import {
  EmptyTable,
  Table,
  TableBody,
  TableCell,
  TablePagination,
  TableRow,
  TableSkeletonRows,
} from "@/components/ui/Table";
import Tooltip from "@/components/ui/Tooltip";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import { downloadCustomCsv } from "@/lib/csv";
import { formatISTDateTime, formatStatus } from "@/lib/utils";

const LOGS_PATH = "/admin/dashboard/logs";
const ALL = "ALL";

type Props = {
  logs: AdminJobLogRow[];
  total: number;
  page: number;
  pageSize: number;
  stats: AdminJobLogStats;
  selectedJob: string;
  selectedStatus: string;
  availableJobs: string[];
};

type Filters = { job: string; status: string };

const KNOWN_JOBS: SelectOption[] = [
  { value: ALL, label: "All schedules & jobs" },
  { value: "post-booking-fast", label: "post-booking-fast (10m)" },
  { value: "post-booking-complete", label: "post-booking-complete (10m)" },
  { value: "payout-splits", label: "payout-splits (30m)" },
  { value: "booking-reminders", label: "booking-reminders (daily 10 AM)" },
  { value: "invoice-retry", label: "invoice-retry (hourly)" },
  { value: "month-end-invoices", label: "month-end-invoices (monthly)" },
  { value: "pending-approval-expiry", label: "pending-approval-expiry" },
  { value: "extension-expiry", label: "extension-expiry" },
  { value: "additional-charge-expiry", label: "additional-charge-expiry" },
  { value: "auto-complete", label: "auto-complete" },
  { value: "booking-reminder", label: "booking-reminder (one-off)" },
  { value: "review-reminder", label: "review-reminder (one-off)" },
];

const STATUS_OPTIONS: SelectOption[] = [
  { value: ALL, label: "All statuses" },
  { value: "SUCCESS", label: "Success" },
  { value: "PARTIAL", label: "Partial" },
  { value: "FAILED", label: "Failed" },
];

function handleExportCsv(logs: AdminJobLogRow[]) {
  const headers = [
    "ID",
    "Job Name",
    "Status",
    "Items Processed",
    "Items Modified",
    "Summary",
    "Duration (ms)",
    "Executed At",
    "Error",
  ];
  const rows = logs.map((r) => [
    r.id,
    r.jobName,
    r.status,
    r.itemsProcessed,
    r.itemsModified,
    r.summary,
    r.durationMs,
    r.createdAt,
    r.error || "",
  ]);
  downloadCustomCsv("contcave-job-logs.csv", headers, rows);
}

function logsHref({ job, status }: Filters, page: number, pageSize: number) {
  const params = new URLSearchParams();
  if (job !== ALL) params.set("jobName", job);
  if (status !== ALL) params.set("status", status);
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  return `${LOGS_PATH}?${params.toString()}`;
}

export default function AdminJobLogsClient({
  logs,
  total,
  page,
  pageSize,
  stats,
  selectedJob,
  selectedStatus,
  availableJobs,
}: Props) {
  const router = useRouter();
  const [filters, setOptimisticFilters] = useOptimistic<Filters>({ job: selectedJob, status: selectedStatus });
  const [isNavigating, startNavigation] = useTransition();
  const [selectedLog, setSelectedLog] = useState<AdminJobLogRow | null>(null);

  const navigate = (next: Filters, nextPage: number, nextPageSize = pageSize) =>
    startNavigation(() => {
      setOptimisticFilters(next);
      router.push(logsHref(next, nextPage, nextPageSize), { scroll: false });
    });

  const refresh = () => startNavigation(() => router.refresh());

  const allJobOptions: SelectOption[] = [
    ...KNOWN_JOBS,
    ...availableJobs.filter((job) => !KNOWN_JOBS.some((item) => item.value === job)).map((job) => ({ value: job, label: job })),
  ];
  const currentJobOption = allJobOptions.find((opt) => opt.value === filters.job) || allJobOptions[0];
  const currentStatusOption = STATUS_OPTIONS.find((opt) => opt.value === filters.status) || STATUS_OPTIONS[0];

  return (
    <AdminPage
      stats={(
      <StatGrid columns={4}>
        <StatCard
          icon={FiActivity}
          tone="info"
          label="Runs logged"
          value={stats.totalRecorded}
          subtext="Runs modifying data or encountering errors"
        />
        <StatCard
          icon={FiEdit3}
          tone="neutral"
          label="Items modified"
          value={stats.totalModified}
          subtext="Bookings, charges, invoices, or reminders"
        />
        <StatCard
          icon={FiCheckCircle}
          tone="success"
          label="Successful runs"
          value={stats.successCount}
          subtext="Runs completed without failures"
        />
        <StatCard
          icon={FiAlertTriangle}
          tone="danger"
          label="Issues"
          value={stats.failedCount + stats.partialCount}
          subtext={`${stats.failedCount} failed, ${stats.partialCount} partial`}
        />
      </StatGrid>
      )}
      toolbar={(
      <AdminFilterBar
        tabs={(
        <div className={toolbarGroupClass}>
          <div className="w-64">
            <Select
              options={allJobOptions}
              value={currentJobOption}
              onChange={(opt) => navigate({ ...filters, job: opt ? (opt as SelectOption).value : ALL }, 1)}
              size="sm"
              isSearchable
              aria-label="Filter by schedule or job"
            />
          </div>

          <div className="w-44">
            <Select
              options={STATUS_OPTIONS}
              value={currentStatusOption}
              onChange={(opt) => navigate({ ...filters, status: opt ? (opt as SelectOption).value : ALL }, 1)}
              size="sm"
              isSearchable={false}
              aria-label="Filter by execution status"
            />
          </div>

          {(filters.job !== ALL || filters.status !== ALL) && (
            <Button variant="link" size="sm" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => navigate({ job: ALL, status: ALL }, 1)} label="Reset filters" />
          )}
        </div>
        )}
      >
        <Button
          label="Refresh"
          icon={FiRefreshCw}
          fit
          size="sm"
          outline
          loading={isNavigating}
          onClick={refresh}
        />
        <Button
          label="Export CSV"
          icon={FiDownload}
          fit
          size="sm"
          outline
          onClick={() => handleExportCsv(logs)}
          disabled={logs.length === 0 || isNavigating}
        />
      </AdminFilterBar>
      )}
    >
      {logs.length > 0 || isNavigating ? (
        <Table
          className={JOB_LOG_TABLE_CLASS}
          footer={
            <TablePagination
              page={page}
              pageSize={pageSize}
              total={total}
              pageSizeOptions={[...ADMIN_PAGE_SIZES]}
              hrefForPage={(target, size) => logsHref(filters, target, size || pageSize)}
              onPageChange={(target) => navigate(filters, target)}
              onPageSizeChange={(size) => navigate(filters, 1, size)}
              label="logs"
            />
          }
        >
          <JobLogsTableHeader />
          <TableBody>
            {isNavigating ? (
              <TableSkeletonRows rows={Math.min(pageSize, 10)} columns={JOB_LOG_COLUMNS.length} />
            ) : (
              logs.map((job) => {
                const variant = job.status === "SUCCESS" ? "success" : job.status === "FAILED" ? "destructive" : "warning";

                return (
                  <TableRow key={job.id} className="align-top">
                    <TableCell>
                      <div className="font-mono text-xs font-semibold text-foreground">{job.jobName}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{job.durationMs}ms</div>
                    </TableCell>
                    <TableCell className="text-center">
                      <CompactPill label={formatStatus(job.status)} variant={variant} />
                    </TableCell>
                    <TableCell>
                      <div className="text-xs font-medium text-foreground">{job.summary}</div>
                      {job.error ? (
                        <Tooltip content={job.error}>
                          <div className="mt-1 truncate text-xs text-danger-text">{job.error}</div>
                        </Tooltip>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-center">
                      <Pill size="xs" variant="card-feature" className="font-mono tracking-normal" label={job.itemsModified} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatISTDateTime(job.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <RowActions
                        ariaLabel={`Actions for ${job.jobName} run`}
                        actions={[{ label: "View", icon: FiEye, onSelect: () => setSelectedLog(job) }]}
                      />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      ) : (
        <EmptyTable label="No job logs recorded yet." />
      )}

      {selectedLog ? (
        <Modal
          isOpen={Boolean(selectedLog)}
          onCloseAction={() => setSelectedLog(null)}
          title={`Job Details: ${selectedLog.jobName}`}
          customWidth="max-w-2xl"
          body={
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3">
                <div>
                  <span className="font-medium text-muted-foreground">Job Name: </span>
                  <span className="font-mono font-semibold">{selectedLog.jobName}</span>
                </div>
                <div>
                  <span className="font-medium text-muted-foreground">Status: </span>
                  <span className="font-semibold">{selectedLog.status}</span>
                </div>
                <div>
                  <span className="font-medium text-muted-foreground">Modified Records: </span>
                  <span className="font-semibold">{selectedLog.itemsModified}</span>
                </div>
                <div>
                  <span className="font-medium text-muted-foreground">Duration: </span>
                  <span>{selectedLog.durationMs}ms</span>
                </div>
                <div className="col-span-2">
                  <span className="font-medium text-muted-foreground">Summary: </span>
                  <span className="font-medium">{selectedLog.summary}</span>
                </div>
                <div className="col-span-2">
                  <span className="font-medium text-muted-foreground">Executed At: </span>
                  <span>{formatISTDateTime(selectedLog.createdAt)}</span>
                </div>
              </div>

              {selectedLog.error ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-danger-text">
                  <div className="font-semibold">Error Message:</div>
                  <div className="mt-1 font-mono">{selectedLog.error}</div>
                </div>
              ) : null}

              <div>
                <div className="mb-1 font-semibold text-foreground">Mutation & Change Details (JSON):</div>
                <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-muted p-3 font-mono text-[11px] leading-relaxed">
                  {JSON.stringify(selectedLog.details, null, 2)}
                </pre>
              </div>
            </div>
          }
        />
      ) : null}
    </AdminPage>
  );
}
