# 🧠 Skills Index — Pedro Mercado Mind

## Como usar este conjunto de skills

Este arquivo é o índice central. O agente deve carregar a skill específica conforme o contexto da tarefa.

---

## Skills disponíveis

| Skill | Arquivo | Ativar quando... |
|-------|---------|------------------|
| 🔐 Security Auditor | `security/SKILL.md` | Autenticação, RLS, tokens, variáveis de ambiente, permissões |
| ⚡ Rate Limit Engineer | `rate-limit/SKILL.md` | Proteção de API, throttle, brute force, webhooks |
| 🎨 UI/UX Designer | `designer/SKILL.md` | Criar ou revisar qualquer interface, componente, layout |
| 🐛 QA Engineer | `qa/SKILL.md` | Revisar código, encontrar bugs, analisar lógica |

---

## Stack do projeto

```
Frontend:  Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui
Backend:   Supabase (PostgreSQL + Auth + Realtime + Storage)
APIs:      REST + Webhooks (incluindo Mercado Livre API)
Infra:     Vercel + Upstash Redis
```

## Contexto de produto

- Plataforma SaaS para gestão de contas Mercado Livre
- Multi-tenant: cada usuário só acessa seus próprios dados
- Inclui dashboard de anúncios, análise de performance, robô de análise diária
- Design: minimalista, clean, shadcn style, mobile-first responsivo

---

## Combinações comuns

**Criar uma nova feature completa:**
→ Designer (UI) + QA (revisar antes de entregar) + Security (se tiver auth/dados)

**Criar novo endpoint de API:**
→ Rate Limit (proteção) + Security (validação/auth) + QA (revisar lógica)

**Code review geral:**
→ QA (bugs) + Security (vulnerabilidades) em paralelo

**Criar componente de interface:**
→ Designer (padrões mobile-first + shadcn)

---

## Modelos disponíveis no Antigravity

| Modelo | Melhor para |
|--------|-------------|
| **Claude Sonnet 4.6 (Thinking)** | QA complexo, análise de segurança, arquitetura |
| **Claude Opus 4.6 (Thinking)** | Problemas difíceis, revisão crítica, decisões de produto |
| **Gemini 3.1 Pro (High)** | Contexto muito longo, projetos grandes |
| **Gemini 3.1 Pro (Low)** | Tarefas rápidas, geração de código simples |
| **Gemini 3 Flash** | Iterações rápidas, rascunhos, prototipagem |
| **GPT-OSS 120B** | Comparação de abordagens, segunda opinião |
