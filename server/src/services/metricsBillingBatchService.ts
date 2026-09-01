import { supabase } from '../config/supabase';

export type MetricsBillingBatchResult = Readonly<{
    batchIndex: number;
    orderIds: string[];
    coveredOrderIds: string[];
    totalCharges: number;
    chargeTypes: Record<string, number>;
}>;

export class MetricsBillingBatchService {
    static async listCompleted(jobId: string): Promise<Map<number, MetricsBillingBatchResult>> {
        const { data, error } = await supabase
            .from('ml_metrics_billing_batches')
            .select('batch_index, order_ids, covered_order_ids, total_charges, charge_types')
            .eq('job_id', jobId)
            .order('batch_index', { ascending: true });
        if (error) throw error;

        return new Map((data || []).map((row: any) => [
            Number(row.batch_index),
            {
                batchIndex: Number(row.batch_index),
                orderIds: row.order_ids || [],
                coveredOrderIds: row.covered_order_ids || [],
                totalCharges: Number(row.total_charges || 0),
                chargeTypes: row.charge_types || {},
            },
        ]));
    }

    static async saveCompleted(jobId: string, batch: MetricsBillingBatchResult): Promise<void> {
        const { error } = await supabase
            .from('ml_metrics_billing_batches')
            .upsert({
                job_id: jobId,
                batch_index: batch.batchIndex,
                order_ids: batch.orderIds,
                covered_order_ids: batch.coveredOrderIds,
                total_charges: batch.totalCharges,
                charge_types: batch.chargeTypes,
                completed_at: new Date().toISOString(),
            }, { onConflict: 'job_id,batch_index' });
        if (error) throw error;
    }
}
