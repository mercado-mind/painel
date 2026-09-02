import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { apiGet, apiPost, apiPut } from '@/lib/api';
import type { MLCampaign } from '@/services/metricsService';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

type Listing = { id: string; title: string; thumbnail?: string; status: string; sku?: string };
type Mode = 'create' | 'edit' | 'add';

type Props = {
    ownerId: string;
    campaign?: MLCampaign | null;
    mode?: Mode;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess: () => void;
};

const creationSteps = ['Anúncios', 'Nome', 'ROAS', 'Orçamento'];

export function CampaignActionsDialog({ ownerId, campaign, mode = campaign ? 'edit' : 'create', open, onOpenChange, onSuccess }: Props) {
    const [name, setName] = useState('');
    const [budget, setBudget] = useState('');
    const [roasTarget, setRoasTarget] = useState('10');
    const [strategy, setStrategy] = useState('profitability');
    const [status, setStatus] = useState('active');
    const [step, setStep] = useState(0);
    const [listings, setListings] = useState<Listing[]>([]);
    const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
    const [query, setQuery] = useState('');
    const [loadingListings, setLoadingListings] = useState(false);
    const [saving, setSaving] = useState(false);

    const needsListings = mode === 'create' || mode === 'add';

    useEffect(() => {
        if (!open) return;
        setName(campaign?.name || '');
        setBudget(campaign?.budget ? String(campaign.budget) : '');
        setRoasTarget(String(campaign?.roas_target || 10));
        setStrategy(String(campaign?.strategy || 'profitability').toLowerCase());
        setStatus(String(campaign?.status || 'active').toLowerCase());
        setStep(0);
        setQuery('');
        setSelectedItems(new Set());

        if (!needsListings) return;
        setLoadingListings(true);
        apiGet(`/api/ml/listings?owner_id=${encodeURIComponent(ownerId)}`)
            .then(response => setListings((response.items || []).filter((item: Listing) => item.status === 'active')))
            .catch((error: Error) => toast.error(error.message || 'Não foi possível carregar os anúncios.'))
            .finally(() => setLoadingListings(false));
    }, [open, campaign, mode, needsListings, ownerId]);

    const visibleListings = useMemo(() => {
        const normalized = query.trim().toLowerCase();
        if (!normalized) return listings;
        return listings.filter(item => `${item.title} ${item.id} ${item.sku || ''}`.toLowerCase().includes(normalized));
    }, [listings, query]);

    const toggleItem = (id: string) => setSelectedItems(current => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    const finish = async () => {
        setSaving(true);
        try {
            if (mode === 'add' && campaign) {
                await apiPut(`/api/ml/metrics/campaigns/${campaign.id}/ad-groups`, {
                    owner_id: ownerId,
                    item_ids: [...selectedItems],
                    status: 'active',
                });
                toast.success('Anúncios adicionados à campanha.');
            } else if (mode === 'create') {
                const result = await apiPost('/api/ml/metrics/campaigns', {
                    owner_id: ownerId,
                    item_ids: [...selectedItems],
                    name: name.trim(),
                    budget: Number(budget),
                    roas_target: Number(roasTarget),
                    strategy: 'profitability',
                    status: 'active',
                    automatic_budget: false,
                });
                if (result.warning) toast.warning(result.warning);
                else toast.success('Campanha criada com os anúncios selecionados.');
            } else if (campaign) {
                await apiPut(`/api/ml/metrics/campaigns/${campaign.id}`, {
                    owner_id: ownerId,
                    name: name.trim(),
                    budget: Number(budget),
                    roas_target: Number(roasTarget),
                    strategy,
                    status,
                    automatic_budget: false,
                });
                toast.success('Campanha atualizada.');
            }
            onSuccess();
            onOpenChange(false);
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível concluir a ação.');
        } finally {
            setSaving(false);
        }
    };

    const listingPicker = (
        <div className="space-y-3">
            <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input className="pl-9" placeholder="Pesquisar por título, ID ou SKU" value={query} onChange={event => setQuery(event.target.value)} />
            </div>
            <div className="max-h-[360px] space-y-1 overflow-y-auto rounded-lg border p-2">
                {loadingListings ? (
                    <div className="flex items-center justify-center py-12"><Loader2 className="h-5 w-5 animate-spin" /></div>
                ) : visibleListings.length ? visibleListings.map(item => (
                    <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-muted">
                        <Checkbox checked={selectedItems.has(item.id)} onCheckedChange={() => toggleItem(item.id)} />
                        {item.thumbnail && <img src={item.thumbnail} alt="" className="h-10 w-10 rounded border object-contain" />}
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{item.title}</span>
                            <span className="text-xs text-muted-foreground">{item.id}{item.sku ? ` · SKU ${item.sku}` : ''}</span>
                        </span>
                    </label>
                )) : <p className="py-10 text-center text-sm text-muted-foreground">Nenhum anúncio ativo encontrado.</p>}
            </div>
            <p className="text-xs text-muted-foreground">{selectedItems.size} anúncio(s) selecionado(s)</p>
        </div>
    );

    const canAdvance = step === 0 ? selectedItems.size > 0 : step === 1 ? Boolean(name.trim()) : step === 2 ? Number(roasTarget) >= 1 && Number(roasTarget) <= 35 : Number(budget) > 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{mode === 'create' ? 'Criar campanha' : mode === 'add' ? `Adicionar anúncios — ${campaign?.name}` : 'Gerenciar campanha'}</DialogTitle>
                    <DialogDescription>
                        {mode === 'create' ? 'Configure a campanha em quatro etapas.' : mode === 'add' ? 'Selecione anúncios ativos salvos na conta.' : `Edite ${campaign?.name}.`}
                    </DialogDescription>
                </DialogHeader>

                {mode === 'create' ? (
                    <div className="space-y-5">
                        <div className="grid grid-cols-4 gap-2">
                            {creationSteps.map((label, index) => <div key={label} className={`rounded-md px-2 py-2 text-center text-xs font-medium ${index === step ? 'bg-primary text-primary-foreground' : index < step ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{index + 1}. {label}</div>)}
                        </div>
                        {step === 0 && listingPicker}
                        {step === 1 && <div className="space-y-2"><Label htmlFor="campaign-name">Nome da campanha</Label><Input id="campaign-name" autoFocus value={name} onChange={event => setName(event.target.value)} /></div>}
                        {step === 2 && <div className="space-y-2"><Label htmlFor="campaign-roas">ROAS objetivo (1x–35x)</Label><Input id="campaign-roas" type="number" min="1" max="35" step="0.1" value={roasTarget} onChange={event => setRoasTarget(event.target.value)} /></div>}
                        {step === 3 && <div className="space-y-4"><div className="space-y-2"><Label htmlFor="campaign-budget">Orçamento diário</Label><Input id="campaign-budget" type="number" min="0.01" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} /></div><div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3"><div><p className="text-sm font-medium">Ajuste automático do orçamento</p><p className="text-xs text-muted-foreground">A campanha manterá o orçamento definido manualmente.</p></div><span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-700">Desativado</span></div></div>}
                    </div>
                ) : mode === 'add' ? listingPicker : (
                    <div className="grid gap-4 py-2 sm:grid-cols-2">
                        <div className="space-y-2 sm:col-span-2"><Label htmlFor="campaign-name">Nome</Label><Input id="campaign-name" value={name} onChange={event => setName(event.target.value)} /></div>
                        <div className="space-y-2"><Label htmlFor="campaign-budget">Orçamento diário</Label><Input id="campaign-budget" type="number" min="0.01" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} /></div>
                        <div className="space-y-2"><Label htmlFor="campaign-roas">ROAS objetivo</Label><Input id="campaign-roas" type="number" min="1" max="35" step="0.1" value={roasTarget} onChange={event => setRoasTarget(event.target.value)} /></div>
                        <div className="space-y-2"><Label>Estratégia</Label><Select value={strategy} onValueChange={setStrategy}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="profitability">Rentabilidade</SelectItem><SelectItem value="increase">Crescimento</SelectItem><SelectItem value="visibility">Visibilidade</SelectItem></SelectContent></Select></div>
                        <div className="space-y-2"><Label>Status</Label><Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Ativa</SelectItem><SelectItem value="paused">Pausada</SelectItem></SelectContent></Select></div>
                        <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3 sm:col-span-2"><span className="text-sm font-medium">Ajuste automático</span><span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-700">Desativado</span></div>
                    </div>
                )}

                <DialogFooter>
                    <Button variant="outline" onClick={() => mode === 'create' && step > 0 ? setStep(value => value - 1) : onOpenChange(false)} disabled={saving}>{mode === 'create' && step > 0 ? 'Voltar' : 'Cancelar'}</Button>
                    {mode === 'create' && step < 3 ? <Button disabled={!canAdvance} onClick={() => setStep(value => value + 1)}>Continuar</Button> : <Button disabled={saving || (needsListings && selectedItems.size === 0) || (mode === 'edit' && (!name.trim() || !budget))} onClick={finish}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{mode === 'create' ? 'Criar campanha' : mode === 'add' ? 'Adicionar selecionados' : 'Salvar alterações'}</Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
