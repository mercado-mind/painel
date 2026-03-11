Role	Aba / Item	Está no LocalStorage?	Chave Utilizada
Geral	Sessão / Auth	SIM	mm_session
Geral	Papel do Usuário	SIM	app_sidebar_role
Geral	Conta Selecionada	SIM	selected_owner_id
Cliente / SAAS	Visão Geral	SIM	dashboard_cache_{userId}
Cliente / SAAS	Meus Anúncios	SIM	pricing_cache_{userId}
Gestão / Admin	Tarefas	SIM	dashboard_cache_{userId}
Todos	Métricas	NÃO	Somente em memória (React Query)
Todos	Configurações	NÃO	Busca direta via API
Todos	Plano de Ação	NÃO	Busca direta via API
Admin	Clientes / Logs	NÃO	Busca direta via API