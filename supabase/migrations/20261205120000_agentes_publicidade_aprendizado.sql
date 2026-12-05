-- Ciclo de aprendizado do Agente de Publicidade (sem comparação com o gestor).
-- Só cadastro: as tabelas ads_agent_comparativos (resultado_d7) e ads_agent_padroes já existem (20261205000000).
-- pub-medidor-d7: código, mede cada decisão 7 dias depois. pub-aprendiz: agente, propõe padrões a partir das avaliações do dono.
insert into public.agents (slug, nome, setor, descricao, ferramentas, modelo, requer_gate_humano, prompt_versao, dono) values
  ('pub-medidor-d7', 'Medidor D+7', 'publicidade', 'Código: 7 dias depois, mede de novo cada decisão (problema continuou, oportunidade se manteve, alguém mexeu).', '{supabase_leitura}', null, false, null, 'Kauê'),
  ('pub-aprendiz', 'Aprendiz', 'publicidade', 'Agente (IA): lê avaliações do dono e resultado D+7 e propõe padrões. Padrão só vale com aprovação do dono.', '{supabase_leitura}', 'claude-opus-5-5', true, '2026-12-05.1', 'Kauê')
on conflict (slug) do nothing;
update public.agents set descricao = 'Código: agente × gestor nos quatro lados. Desligado até o gestor registrar o que faz.' where slug = 'pub-comparador';
-- Reversão: delete from public.agents where slug in ('pub-medidor-d7','pub-aprendiz');
