import React, { Suspense } from "react";

import { getAdminJobLogs } from "@/app/actions/adminJobLogActions";
import AdminJobLogsClient from "@/components/admin/AdminJobLogsClient";
import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import AdminTableSkeleton from "@/components/admin/AdminTableSkeleton";
import JobLogsTableHeader, { JOB_LOG_COLUMNS, JOB_LOG_TABLE_CLASS } from "@/components/admin/JobLogsTableHeader";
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
      <AdminTableSkeleton label="logs" header={<JobLogsTableHeader />} columns={JOB_LOG_COLUMNS.length} className={JOB_LOG_TABLE_CLASS} />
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
