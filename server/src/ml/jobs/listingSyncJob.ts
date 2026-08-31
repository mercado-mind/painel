export type ListingSyncJobData = Readonly<{
    syncJobId: string;
    requestedByUserId: string;
    ownerId: string;
}>;

export type ListingSyncJobStatus = 'queued' | 'processing' | 'completed' | 'failed';
