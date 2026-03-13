## Corrigir marcar como conluido - ✅ CORRIGIDO

Vamos corrigir o "Marcar como concluido" no alerta do robô, atualmente esta retornando erro de cors.

A tabela é: 
create table public.ml_robot_alerts (
  id uuid not null default gen_random_uuid (),
  owner_id uuid not null,
  mlb_id text null,
  title text not null,
  message text not null,
  type text not null default 'warning'::text,
  is_read boolean null default false,
  created_at timestamp with time zone null default now(),
  constraint ml_robot_alerts_pkey primary key (id)
) TABLESPACE pg_default;


## Limpeza do console - ✅ CORRIGIDO

Verifiquei que o console do f12 esta retornando mensagens, e eu não quero que isso aconteça, por isso vamos limpar todo console.log.
Deixando somente o log do backend. 

## Remover log do layout
Ficou faltando ainda esse log: 
[Layout] Redirection check: 

## Correção de painel e conexão

Quando o usuario não tem conexão ativa deverá aparecer um botão primeiro no anúncio para conectar a conta. E um redirecionamento para a tela de configurações para poder fazer a conexão. 

## Cadastro de usuario

Quando o usuario cadastra você esta criando na tabela do ml_tokens, que só deve ser criado quando o usuario fizer a conexão.  que essa será a tabela para armazenar os tokens dele do ML. Então lá só será criado a conta do ML dele, vou te passar um padrão que já é criado quando é manualmente. 

{"idx":5,"id":"407761e4-673d-446b-b665-a39a8b6d959b","access_token":"2e0dc2448faf8864b39a227f2183aee2:24fd2abbac1d5558b4e89347e1cb794fd6a9b1f61a685c4d444a6a8a91b73317f4e5295e6bf482ddb602c1e429649a2e1d975c0aa5d5f677ee6ca0c1e4b288b86ea1b1c7c42ba9af1d0f5a4794ecbb27","refresh_token":"f43063838dc24c5fc3a5a952dd694c36:afd7b03f80aa9a75f026b36430cae47e9d56489b07afd3ca5db72dccc1400ad94d9ff30e1c56aaa017b05f4d2e138069","expires_at":"2026-03-06 12:59:48.421+00","created_at":"2025-11-03 15:00:21.180124+00","updated_at":"2026-03-06 06:59:48.422+00","owner_id":"fcc1057b-4d6a-4afa-9b2b-0f1e915a48f4","ml_user_id":"166333095","ml_user_data":"{\"id\": 166333095, \"logo\": null, \"tags\": [\"normal\", \"business\", \"user_product_seller\", \"eshop\"], \"email\": \"nascca@gmail.com\", \"phone\": {\"number\": \"11999460656\", \"verified\": false, \"area_code\": \" \", \"extension\": \"\"}, \"credit\": {\"rank\": \"newbie\", \"consumed\": 0, \"credit_level_id\": \"MLB5\"}, \"gender\": \"\", \"points\": 7, \"status\": {\"buy\": {\"allow\": true, \"codes\": [], \"immediate_payment\": {\"reasons\": [], \"required\": false}}, \"list\": {\"allow\": true, \"codes\": [], \"immediate_payment\": {\"reasons\": [], \"required\": false}}, \"sell\": {\"allow\": true, \"codes\": [], \"immediate_payment\": {\"reasons\": [], \"required\": false}}, \"billing\": {\"allow\": true, \"codes\": []}, \"user_type\": \"complete_registration\", \"site_status\": \"active\", \"mercadoenvios\": \"not_accepted\", \"shopping_cart\": {\"buy\": \"allowed\", \"sell\": \"allowed\"}, \"confirmed_email\": true, \"required_action\": null, \"immediate_payment\": false, \"mercadopago_tc_accepted\": true, \"mercadopago_account_type\": \"personal\"}, \"address\": {\"city\": \"São Paulo\", \"state\": \"BR-SP\", \"address\": \"Avenida Conselheiro Rodrigues Alves 635\", \"zip_code\": \"04014011\"}, \"company\": {\"brand_name\": \"PET CARE VILA MARIANA LTDA\", \"city_tax_id\": \"\", \"cust_type_id\": \"BU\", \"state_tax_id\": \"\", \"corporate_name\": \"PET CARE VILA MARIANA LTDA\", \"identification\": \"44768101000182\", \"soft_descriptor\": \"PETCARE\"}, \"context\": {\"flow\": \"\", \"device\": \"\", \"source\": \"buflo\"}, \"site_id\": \"MLB\", \"nickname\": \"NACA9755820\", \"bill_data\": {\"accept_credit_note\": null}, \"last_name\": \"VILA MARIANA LTDA\", \"permalink\": \"http://perfil.mercadolivre.com.br/NACA9755820\", \"user_type\": \"normal\", \"country_id\": \"BR\", \"first_name\": \"PET CARE\", \"secure_email\": \"cnascim.nm3hgg@mail.mercadolivre.com\", \"identification\": {\"type\": \"CNPJ\", \"number\": \"44768101000182\"}, \"buyer_reputation\": {\"tags\": [], \"transactions\": {\"total\": null, \"period\": \"historic\", \"unrated\": {\"paid\": null, \"total\": null}, \"canceled\": {\"paid\": null, \"total\": null}, \"completed\": null, \"not_yet_rated\": {\"paid\": null, \"total\": null, \"units\": null}}, \"canceled_transactions\": 0}, \"alternative_phone\": {\"number\": \"\", \"area_code\": \"\", \"extension\": \"\"}, \"registration_date\": \"2014-09-08T20:31:38.000-04:00\", \"seller_experience\": \"INTERMEDIATE\", \"seller_reputation\": {\"metrics\": {\"sales\": {\"period\": \"60 days\", \"completed\": 213}, \"claims\": {\"rate\": 0.0045, \"value\": 1, \"period\": \"60 days\"}, \"cancellations\": {\"rate\": 0, \"value\": 0, \"period\": \"60 days\"}, \"delayed_handling_time\": {\"rate\": 0.0046, \"value\": 1, \"period\": \"60 days\"}}, \"level_id\": \"5_green\", \"transactions\": {\"total\": 314, \"period\": \"historic\", \"ratings\": {\"neutral\": 1, \"negative\": 0, \"positive\": 0}, \"canceled\": 14, \"completed\": 300}, \"power_seller_status\": null}, \"registration_identifiers\": [{\"metadata\": {\"number\": \"11999460656\", \"country_code\": \"55\"}, \"last_updated\": \"2024-02-16T20:47:55-04:00\", \"creation_date\": \"2024-02-16T20:47:55-04:00\", \"user_identifier\": \"5511999460656\", \"registration_type\": \"phone_identifier\"}]}","client_name":"Carla","tax_rate":"9","reunioes":"4","anuncios":"10","pesquisa_mercado":"150","plano":"Gestão","list_id":"90139231192","data_inicio":"2025-10-30","data_conclusao":null,"format_contrat":"mensal","health_threshold":"60","experience_threshold":"100","is_robot_active":true,"low_stock_threshold":"5","sync_status":"idle","sync_progress":"0"}