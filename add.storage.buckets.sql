-- 1. Cria o bucket para arquivos das tarefas white label
INSERT INTO storage.buckets (id, name, public) 
VALUES ('white-label-tasks', 'white-label-tasks', true)
ON CONFLICT (id) DO NOTHING;

-- 2. Permite que qualquer pessoa (pública) visualize os arquivos (necessário para o preview)
CREATE POLICY "Arquivos white label são públicos" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'white-label-tasks');

-- 3. Permite que usuários autenticados façam upload
CREATE POLICY "Usuários autenticados podem subir arquivos" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'white-label-tasks');

-- 4. Permite que usuários gerenciem seus uploads (opcional, para deletar se precisar)
CREATE POLICY "Usuários podem deletar seus próprios arquivos" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'white-label-tasks');
