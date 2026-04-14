import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { supabase } from "../config/supabase";

export class PlansActionController {
    /**
     * GET /api/plans-action/structure
     * Retorna a estrutura do formulário (seções e campos)
     */
    async getStructure(req: AuthenticatedRequest, res: Response) {
        try {
            const { data: sections, error: sectionsError } = await supabase
                .from('plan_sections')
                .select(`
                    *,
                    fields:plan_fields(*)
                `)
                .eq('is_active', true)
                .order('display_order', { ascending: true });

            if (sectionsError) throw sectionsError;

            const structuredData = (sections || []).map(section => ({
                ...section,
                fields: (section.fields || []).sort((a: { display_order: number }, b: { display_order: number }) => a.display_order - b.display_order)
            }));

            return res.json(structuredData);
        } catch (error: unknown) {
            console.error("[PlansAction] Erro ao buscar estrutura:", error);
            return res.status(500).json({ error: "Erro ao carregar estrutura do plano" });
        }
    }

    /**
     * GET /api/plans-action
     * Lista os planos de ação com nome do cliente
     */
    async getAll(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', userId)
                .single();

            // Buscar planos
            let query = supabase
                .from('plans_action')
                .select('*')
                .order('created_at', { ascending: false });

            if (roleData?.role === 'cliente' || roleData?.role === 'cliente_saas' || roleData?.role === 'cliente_white_label') {
                const effectiveOwnerId = roleData.role === 'cliente_white_label' ? userId : roleData.linked_owner_id;

                if (!effectiveOwnerId) {
                    return res.json([]);
                }

                // Tentar buscar o ml_user_id para suportar planos criados com o ID antigo do Mercado Livre
                const { data: account } = await supabase
                    .from('ml_tokens')
                    .select('ml_user_id')
                    .eq('owner_id', effectiveOwnerId)
                    .maybeSingle();

                if (account?.ml_user_id) {
                    // Busca por UUID (owner_id) ou ID numérico (ml_user_id)
                    query = query.or(`owner_id.eq."${effectiveOwnerId}",owner_id.eq."${account.ml_user_id}"`);
                } else {
                    query = query.eq('owner_id', effectiveOwnerId);
                }
            }

            const { data: plans, error: plansError } = await query;
            if (plansError) throw plansError;

            if (!plans || plans.length === 0) return res.json([]);

            // Buscar nomes dos clientes (ml_tokens)
            const idSet = new Set<string>();
            plans.forEach(p => idSet.add(p.owner_id));
            const ids = Array.from(idSet);

            // Buscar por owner_id (UUID)
            const { data: accountsByOwner } = await supabase
                .from('ml_tokens')
                .select('owner_id, ml_user_id, client_name')
                .in('owner_id', ids);

            // Buscar por ml_user_id (ID numérico do ML como string)
            const { data: accountsByMlId } = await supabase
                .from('ml_tokens')
                .select('owner_id, ml_user_id, client_name')
                .in('ml_user_id', ids);

            const allAccounts = [...(accountsByOwner || []), ...(accountsByMlId || [])];

            const accountMap = new Map();
            allAccounts.forEach(a => {
                const name = a.client_name;
                if (name) {
                    if (a.owner_id) accountMap.set(a.owner_id, name);
                    if (a.ml_user_id) accountMap.set(a.ml_user_id, name);
                }
            });

            const enrichedPlans = plans.map(plan => ({
                ...plan,
                client_name: accountMap.get(plan.owner_id) || null
            }));

            return res.json(enrichedPlans);
        } catch (error: unknown) {
            console.error("[PlansAction] Erro ao listar planos:", error);
            return res.status(500).json({ error: "Erro ao listar planos" });
        }
    }

    /**
     * POST /api/plans-action
     * Cria um novo plano (Somente Admin/Funcionario)
     */
    async create(req: AuthenticatedRequest, res: Response) {
        try {
            const userId = req.user!.id;
            const { owner_id, month_year, plan_data, status, template_id } = req.body;

            // Verificar permissão
            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', userId)
                .single();

            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) {
                return res.status(403).json({ error: "Apenas administradores podem criar planos" });
            }

            const { data, error } = await supabase
                .from('plans_action')
                .insert({
                    owner_id,
                    month_year,
                    plan_data,
                    template_id,
                    status: status || 'aprovado',
                    created_by: userId
                })
                .select()
                .single();

            if (error) throw error;

            return res.json(data);
        } catch (error: unknown) {
            console.error("[PlansAction] Erro ao criar plano:", error);
            return res.status(500).json({ error: "Erro ao criar plano" });
        }
    }

    /**
     * PUT /api/plans-action/:id
     * Atualiza um plano
     */
    async update(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            const userId = req.user!.id;
            const updateData = req.body;

            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', userId)
                .single();

            const { data: plan, error: fetchError } = await supabase
                .from('plans_action')
                .select('owner_id')
                .eq('id', id)
                .single();

            if (fetchError || !plan) {
                return res.status(404).json({ error: "Plano não encontrado" });
            }

            // Validar acesso: admin ou o dono do plano (vincular via owner_id ou ml_user_id)
            if (roleData?.role === 'cliente' || roleData?.role === 'cliente_saas' || roleData?.role === 'cliente_white_label') {
                const effectiveOwnerId = roleData.role === 'cliente_white_label' ? userId : roleData.linked_owner_id;
                
                const { data: account } = await supabase
                    .from('ml_tokens')
                    .select('ml_user_id')
                    .eq('owner_id', effectiveOwnerId)
                    .maybeSingle();

                const isOwner = plan.owner_id === effectiveOwnerId || plan.owner_id === account?.ml_user_id;

                if (!isOwner) {
                    return res.status(403).json({ error: "Sem permissão para editar este plano" });
                }
            }

            const { data, error } = await supabase
                .from('plans_action')
                .update({
                    ...updateData,
                    updated_at: new Date().toISOString()
                })
                .eq('id', id)
                .select()
                .single();

            if (error) throw error;

            return res.json(data);
        } catch (error: unknown) {
            console.error("[PlansAction] Erro ao atualizar plano:", error);
            return res.status(500).json({ error: "Erro ao atualizar plano" });
        }
    }

    /**
     * DELETE /api/plans-action/:id
     */
    async delete(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            const userId = req.user!.id;

            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role')
                .eq('user_id', userId)
                .single();

            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) {
                return res.status(403).json({ error: "Apenas administradores podem excluir planos" });
            }

            const { error } = await supabase
                .from('plans_action')
                .delete()
                .eq('id', id);

            if (error) throw error;

            return res.json({ success: true });
        } catch (error: unknown) {
            console.error("[PlansAction] Erro ao excluir plano:", error);
            return res.status(500).json({ error: "Erro ao excluir plano" });
        }
    }

    /**
     * GET /api/plans-action/:id
     */
    async getById(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            console.log("[PlansAction] getById chamado com ID:", id);
            const userId = req.user!.id;

            const { data: roleData } = await supabase
                .from('user_roles')
                .select('role, linked_owner_id')
                .eq('user_id', userId)
                .single();

            const { data, error } = await supabase
                .from('plans_action')
                .select('*')
                .eq('id', id)
                .single();

            if (error) throw error;

            if (roleData?.role === 'cliente' || roleData?.role === 'cliente_saas' || roleData?.role === 'cliente_white_label') {
                const effectiveOwnerId = roleData.role === 'cliente_white_label' ? userId : roleData.linked_owner_id;

                const { data: account } = await supabase
                    .from('ml_tokens')
                    .select('ml_user_id')
                    .eq('owner_id', effectiveOwnerId)
                    .maybeSingle();

                const isOwner = data.owner_id === effectiveOwnerId || data.owner_id === account?.ml_user_id;

                if (!isOwner) {
                    return res.status(403).json({ error: "Acesso negado" });
                }
            }

            // Buscar estrutura do template se existir
            let structure = [];
            if (data.template_id) {
                const { data: template } = await supabase
                    .from('plan_templates')
                    .select('structure')
                    .eq('id', data.template_id)
                    .single();

                if (template?.structure) {
                    structure = template.structure;
                }
            }

            // Buscar nome do cliente
            let clientName = null;
            if (data.owner_id) {
                const { data: account } = await supabase
                    .from('ml_tokens')
                    .select('client_name')
                    .or(`owner_id.eq.${data.owner_id},ml_user_id.eq.${data.owner_id}`)
                    .maybeSingle();

                if (account) {
                    clientName = account.client_name;
                }
            }

            return res.json({ ...data, structure, client_name: clientName });
        } catch (error: unknown) {
            console.error("[PlansAction] Erro ao buscar plano:", error);
            return res.status(500).json({ error: "Erro ao buscar detalhes do plano" });
        }
    }

    /**
     * POST /api/plans-action/seed
     * Popula a estrutura inicial do formulário conforme o documento plan.action.md
     */
    async seedStructure(req: AuthenticatedRequest, res: Response) {
        try {
            const { count: fieldCount } = await supabase.from('plan_fields').select('*', { count: 'exact', head: true });

            if (fieldCount && fieldCount > 0) {
                return res.json({ message: "Estrutura de campos já existe. Seed ignorado." });
            }

            console.log("[PlansAction] Semeando estrutura inicial...");

            await supabase.from('plan_sections').delete().neq('id', '00000000-0000-0000-0000-000000000000');

            const defaultSections = [
                {
                    title: 'Objetivo Estratégico',
                    display_order: 1,
                    fields: [
                        { label: 'Objetivo do Mês', field_type: 'select', options: ['Aumentar Faturamento', 'Melhorar Margem', 'Liquidação de Estoque', 'Lançamento de Produto'], display_order: 1, visibility: 'both' },
                        { label: 'Visão Geral da Estratégia', field_type: 'textarea', display_order: 2, visibility: 'both' }
                    ]
                },
                {
                    title: 'Metas Financeiras',
                    display_order: 2,
                    fields: [
                        { label: 'Meta de Faturamento (R$)', field_type: 'number', display_order: 1, visibility: 'both' },
                        { label: 'Investimento em Ads Alvo (R$)', field_type: 'number', display_order: 2, visibility: 'both' },
                        { label: 'ROAS Desejado', field_type: 'number', display_order: 3, visibility: 'both' }
                    ]
                },
                {
                    title: 'Operação e Produtos',
                    display_order: 3,
                    fields: [
                        { label: 'Produtos Foco do Mês', field_type: 'textarea', placeholder: 'Liste os 3 principais produtos', display_order: 1, visibility: 'both' },
                        { label: 'Ações de Preço/Kits', field_type: 'textarea', display_order: 2, visibility: 'both' }
                    ]
                },
                {
                    title: 'Marketing e Ads',
                    display_order: 4,
                    fields: [
                        { label: 'Estratégia de Tráfego Pago', field_type: 'textarea', display_order: 1, visibility: 'both' },
                        { label: 'Melhorias de Conversão (Fotos/Títulos)', field_type: 'textarea', display_order: 2, visibility: 'both' }
                    ]
                }
            ];

            for (const section of defaultSections) {
                const { data: sectionData, error: sError } = await supabase
                    .from('plan_sections')
                    .insert({ title: section.title, display_order: section.display_order })
                    .select()
                    .single();

                if (sError) continue;

                const fieldsToInsert = section.fields.map(f => ({
                    ...f,
                    section_id: sectionData.id
                }));

                await supabase.from('plan_fields').insert(fieldsToInsert);
            }

            return res.json({ success: true, message: "Estrutura semeada com sucesso!" });
        } catch (error: unknown) {
            console.error("[PlansAction] Erro no seed:", error);
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }

    async saveSection(req: AuthenticatedRequest, res: Response) {
        try {
            const { id, title, display_order, is_active } = req.body;
            const userId = req.user!.id;
            const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', userId).single();
            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) return res.status(403).json({ error: "Acesso negado" });

            const { data, error } = await supabase.from('plan_sections').upsert({ id, title, display_order, is_active }).select().single();
            if (error) throw error;
            return res.json(data);
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }

    async deleteSection(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            const userId = req.user!.id;
            const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', userId).single();
            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) return res.status(403).json({ error: "Acesso negado" });

            const { error } = await supabase.from('plan_sections').delete().eq('id', id);
            if (error) throw error;
            return res.json({ success: true });
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }

    async saveField(req: AuthenticatedRequest, res: Response) {
        try {
            const { id, section_id, label, field_type, options, display_order, visibility, is_required, placeholder } = req.body;
            const userId = req.user!.id;
            const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', userId).single();
            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) return res.status(403).json({ error: "Acesso negado" });

            const { data, error } = await supabase.from('plan_fields').upsert({ id, section_id, label, field_type, options, display_order, visibility, is_required, placeholder }).select().single();
            if (error) throw error;
            return res.json(data);
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }
    async deleteField(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            const userId = req.user!.id;
            const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', userId).single();
            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) return res.status(403).json({ error: "Acesso negado" });

            const { error } = await supabase.from('plan_fields').delete().eq('id', id);
            if (error) throw error;
            return res.json({ success: true });
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }

    // --- TEMPLATES ---

    async getTemplates(req: AuthenticatedRequest, res: Response) {
        try {
            const { data, error } = await supabase
                .from('plan_templates')
                .select('*')
                .order('name');
            if (error) throw error;
            return res.json(data || []);
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }

    async saveTemplate(req: AuthenticatedRequest, res: Response) {
        try {
            const { id, name, description, structure, plan_data } = req.body;
            const userId = req.user!.id;

            // Role check: Only admin/funcionario
            const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', userId).single();
            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) {
                return res.status(403).json({ error: "Acesso negado: apenas gestores podem criar modelos." });
            }

            const { data, error } = await supabase
                .from('plan_templates')
                .upsert({ id, name, description, structure, plan_data, created_by: userId })
                .select()
                .single();
            if (error) throw error;
            return res.json(data);
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }

    async deleteTemplate(req: AuthenticatedRequest, res: Response) {
        try {
            const { id } = req.params;
            const userId = req.user!.id;

            // Role check: Only admin/funcionario
            const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', userId).single();
            if (!roleData || !['admin', 'funcionario'].includes(roleData.role)) {
                return res.status(403).json({ error: "Acesso negado." });
            }

            const { error } = await supabase.from('plan_templates').delete().eq('id', id);
            if (error) throw error;
            return res.json({ success: true });
        } catch (error: unknown) {
            const msg = error instanceof Error ? error.message : "Erro desconhecido";
            return res.status(500).json({ error: msg });
        }
    }

    // --- KPIs para o painel de métricas ---

    /**
     * GET /api/plans-action/kpis?owner_id=X
     * Retorna os KPIs do plano de ação do mês atual para vincular com métricas reais
     */
    async getKpis(req: AuthenticatedRequest, res: Response) {
        try {
            const ownerIdParam = req.query.owner_id as string;
            if (!ownerIdParam) return res.status(400).json({ error: "owner_id é obrigatório" });

            const now = new Date();
            const monthYear = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
            console.log(`[KPIs] Buscando para: ${ownerIdParam} no mês: ${monthYear}`);

            const { data: account } = await supabase
                .from('ml_tokens')
                .select('ml_user_id')
                .eq('owner_id', ownerIdParam)
                .maybeSingle();

            let query = supabase.from('plans_action').select('*, template_id').eq('month_year', monthYear);
            if (account?.ml_user_id) {
                query = query.or(`owner_id.eq."${ownerIdParam}",owner_id.eq."${account.ml_user_id}"`);
            } else {
                query = query.eq('owner_id', ownerIdParam);
            }

            const { data: plans, error: planError } = await query;
            if (planError) throw planError;

            if (!plans || plans.length === 0) {
                console.log(`[KPIs] Nenhum plano encontrado para ${ownerIdParam} em ${monthYear}`);
                return res.json({ has_plan: false, kpis: {} });
            }

            const plan = plans[0];
            const planData = plan.plan_data || {};
            console.log(`[KPIs] Plano encontrado: ${plan.id}. Status: ${plan.status}`);

            let structure: any[] = [];
            if (plan.template_id) {
                const { data: template } = await supabase.from('plan_templates').select('structure').eq('id', plan.template_id).single();
                if (template?.structure) structure = template.structure;
            }

            const kpis: Record<string, number | null> = {};

            // Log de todos os campos disponíveis para debug
            console.log("[KPIs] Analisando campos da estrutura:");
            const allFields: any[] = [];
            structure.forEach((s: any) => s.fields?.forEach((f: any) => allFields.push(f)));
            allFields.forEach(f => console.log(`   - Campo: "${f.label}" (ID: ${f.id})`));

            const kpiMatchRules = [
                { key: 'investimento_ads', keywords: [['investimento', 'definido'], ['investimento', 'valor'], ['investimento']] },
                { key: 'roas_desejado', keywords: [['roas', 'alvo'], ['roas', 'meta'], ['roas']] },
                { key: 'meta_faturamento', keywords: [['meta', 'faturamento'], ['faturamento', 'mês']] }
            ];

            for (const rule of kpiMatchRules) {
                // Busca flexível: tenta encontrar o melhor campo que combine com as keywords
                let field = null;
                for (const kwSet of rule.keywords) {
                    field = allFields.find(f => {
                        const labelLower = (f.label || "").toLowerCase();
                        return kwSet.every(kw => labelLower.includes(kw));
                    });
                    if (field) break;
                }

                if (field) {
                    const rawValue = planData[field.id];

                    if (rawValue !== undefined && rawValue !== '' && rawValue !== null) {
                        // Trata se o valor for array ou string
                        const valString = Array.isArray(rawValue) ? String(rawValue[0]) : String(rawValue);
                        // Limpeza robusta: remove R$, pontos de milhar e troca vírgula por ponto
                        const cleanVal = valString.replace('R$', '').replace(/\./g, '').replace(',', '.').trim();
                        const val = parseFloat(cleanVal);

                        kpis[rule.key] = isNaN(val) ? null : val;
                        console.log(`[KPIs] ✅ Mapeado: "${field.label}" -> ${kpis[rule.key]}`);
                    } else {
                        kpis[rule.key] = null;
                        console.log(`[KPIs] ⚠️ Campo "${field.label}" encontrado, mas está vazio no plano.`);
                    }
                } else {
                    kpis[rule.key] = null;
                    console.log(`[KPIs] ❌ Não encontrou campo para regra: ${rule.key}`);
                }
            }

            return res.json({
                has_plan: true,
                plan_id: plan.id,
                month_year: plan.month_year,
                status: plan.status,
                kpis,
            });
        } catch (error: unknown) {
            console.error("[PlansAction] Erro ao buscar KPIs:", error);
            return res.status(500).json({ error: "Erro ao buscar KPIs" });
        }
    }
}
