import React, { Suspense } from "react";

import { getAdminJobLogs } from "@/app/actions/adminJobLogActions";
import AdminJobLogsClient from "@/components/admin/AdminJobLogsClient";
import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import JobLogsTableHeader, { JOB_LOG_COLUMNS, JOB_LOG_TABLE_CLASS } from "@/components/admin/JobLogsTableHeader";
import { Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";
import { requireAdminPage } from "@/lib/admin/guard";
import { parseAdminPage } from "@/lib/admin/pagination";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Job logs",
  description: "Background maintenance and QStash scheduled job logs",
};

function JobLogsSkeleton() {
  return (
    <AdminPageSkeleton
      label="Loading job logs"
      stats={{ count: 4, columns: 4, subtext: true }}
      toolbar={{ filters: ["w-full sm:w-64", "w-full sm:w-44"], controls: ["w-28", "w-32"] }}
    >

      <Table
        className={JOB_LOG_TABLE_CLASS}
        footer={
          <TablePagination
            page={1}
            pageSize={10}
            total={0}
            label="logs"
            className="opacity-50 pointer-events-none"
          />
        }
      >
        <JobLogsTableHeader />
        <TableBody>
          <TableSkeletonRows rows={10} columns={JOB_LOG_COLUMNS.length} />
        </TableBody>
      </Table>
    </AdminPageSkeleton>
  );
}

async function JobLogsData({
  page,
  pageSize,
  jobName,
  status,
}: {
  page: number;
  pageSize: number;
  jobName: string;
  status: string;
}) {
  const data = await getAdminJobLogs({
    page,
    pageSize,
    jobName,
    status,
  });

  return (
    <AdminJobLogsClient
      logs={data.logs}
      total={data.total}
      page={data.page}
      pageSize={data.pageSize}
      stats={data.stats}
      selectedJob={jobName}
      selectedStatus={status}
      availableJobs={data.availableJobs}
    />
  );
}

export default async function AdminJobLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; pageSize?: string; jobName?: string; status?: string }>;
}) {
  await requireAdminPage("logs.view");

  const { page, pageSize, jobName = "ALL", status = "ALL" } = await searchParams;

  return (
    <Suspense fallback={<JobLogsSkeleton />}>
      <JobLogsData jobName={jobName} status={status} {...parseAdminPage({ page, pageSize })} />
    </Suspense>
  );
}
