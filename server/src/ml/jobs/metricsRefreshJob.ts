export type MetricsRefreshJobData = Readonly<{
    refreshJobId: string;
    requestedByUserId: string;
    ownerId: string;
    dateFrom: string;
    dateTo: string;
}>;

export type MetricsRefreshJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

