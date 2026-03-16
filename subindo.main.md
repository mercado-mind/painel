Garanta que a homologação está salva no servidor:

powershell
git push origin homologacao
Mude para a branch principal:

powershell
git checkout main
Traga as mudanças da homologação para a main:

powershell
git merge homologacao
Suba para a produção (isso disparará o deploy na Vercel):

powershell
git push origin main
Volte para a homologação para continuar trabalhando:

powershell
git checkout homologacao