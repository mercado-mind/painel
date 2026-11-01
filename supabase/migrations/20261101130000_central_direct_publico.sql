-- PRJ-TI-008 — bucket PÚBLICO só para material do direct (PDFs e iscas que já são públicos por natureza).
-- Decisão do Kaue (01/11/2026). Nada de posts, rascunhos ou mídias internas aqui: isso fica no central-midias (privado).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('central-direct', 'central-direct', true, 52428800, array['application/pdf','image/png','image/jpeg'])
on conflict (id) do nothing;
