import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiDelete, apiPost, apiPut } from '@/lib/api';
import type { MLCampaign } from '@/services/metricsService';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

type Props = {
    ownerId: string;
    campaign?: MLCampaign | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess: () => void;
};

export function CampaignActionsDialog({ ownerId, campaign, open, onOpenChange, onSuccess }: Props) {
    const [name, setName] = useState('');
    const [budget, setBudget] = useState('');
    const [roasTarget, setRoasTarget] = useState('10');
    const [strategy, setStrategy] = useState('increase');
    const [status, setStatus] = useState('active');
    const [adGroups, setAdGroups] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setName(campaign?.name || '');
        setBudget(campaign?.budget ? String(campaign.budget) : '');
        setRoasTarget(String(campaign?.roas_target || 10));
        setStrategy(String(campaign?.strategy || 'increase').toLowerCase());
        setStatus(String(campaign?.status || 'active').toLowerCase());
        setAdGroups('');
    }, [open, campaign]);

    const payload = () => ({
        owner_id: ownerId,
        name: name.trim(),
        budget: Number(budget),
        roas_target: Number(roasTarget),
        strategy,
        status,
    });

    const run = async (work: () => Promise<unknown>, success: string) => {
        setSaving(true);
        try {
            await work();
            toast.success(success);
            onSuccess();
            onOpenChange(false);
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível concluir a ação.');
        } finally {
            setSaving(false);
        }
    };

    const parsedAdGroups = () => adGroups.split(/[\s,;]+/)
        .map(Number).filter(id => Number.isInteger(id) && id > 0);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>{campaign ? 'Gerenciar campanha' : 'Criar campanha'}</DialogTitle>
                    <DialogDescription>
                        {campaign ? `Campanha ${campaign.name}` : 'Crie uma campanha Product Ads para a conta selecionada.'}
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 py-2 sm:grid-cols-2">
                    <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="campaign-name">Nome</Label>
                        <Input id="campaign-name" value={name} onChange={event => setName(event.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="campaign-budget">Orçamento diário</Label>
                        <Input id="campaign-budget" type="number" min="0.01" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="campaign-roas">ROAS objetivo (1x–35x)</Label>
                        <Input id="campaign-roas" type="number" min="1" max="35" step="0.1" value={roasTarget} onChange={event => setRoasTarget(event.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label>Estratégia</Label>
                        <Select value={strategy} onValueChange={setStrategy}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="profitability">Rentabilidade</SelectItem>
                                <SelectItem value="increase">Crescimento</SelectItem>
                                <SelectItem value="visibility">Visibilidade</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label>Status</Label>
                        <Select value={status} onValueChange={setStatus}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="active">Ativa</SelectItem>
                                <SelectItem value="paused">Pausada</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {campaign && (
                    <div className="space-y-3 rounded-lg border p-4">
                        <div className="space-y-2">
                            <Label htmlFor="campaign-ad-groups">Ad Group IDs</Label>
                            <Input id="campaign-ad-groups" value={adGroups} onChange={event => setAdGroups(event.target.value)} placeholder="123456, 789012" />
                            <p className="text-xs text-muted-foreground">Use ad_group_id, separado por vírgula. IDs antigos de anúncios não são aceitos.</p>
                        </div>
                        <div className="flex gap-2">
                            <Button type="button" variant="secondary" disabled={saving || !parsedAdGroups().length} onClick={() => run(
                                () => apiPut(`/api/ml/metrics/campaigns/${campaign.id}/ad-groups`, { owner_id: ownerId, ad_groups: parsedAdGroups() }),
                                'Anúncios adicionados à campanha.',
                            )}>Adicionar anúncios</Button>
                            <Button type="button" variant="destructive" disabled={saving || !parsedAdGroups().length} onClick={() => run(
                                () => apiDelete(`/api/ml/metrics/campaigns/${campaign.id}/ad-groups`, { owner_id: ownerId, ad_groups: parsedAdGroups() }),
                                'Anúncios removidos da campanha.',
                            )}>Remover anúncios</Button>
                        </div>
                    </div>
                )}

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
                    <Button disabled={saving || !name.trim() || !budget} onClick={() => run(
                        () => campaign
                            ? apiPut(`/api/ml/metrics/campaigns/${campaign.id}`, payload())
                            : apiPost('/api/ml/metrics/campaigns', payload()),
                        campaign ? 'Campanha atualizada.' : 'Campanha criada.',
                    )}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {campaign ? 'Salvar alterações' : 'Criar campanha'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
