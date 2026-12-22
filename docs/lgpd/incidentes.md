# Roteiro de Resposta a Incidentes de Segurança e Dados Pessoais

Este documento orienta a equipe da **EnergieWende (Eletrovan Ltda.)** em caso de suspeita ou confirmação de incidente envolvendo dados pessoais no sistema **Homologa EnergieWende**.

## 1. Conter imediatamente
- Se houver suspeita de conta comprometida: acesse `/admin/usuarios` e clique em **Desativar** no usuário afetado (o acesso é cortado imediatamente na requisição seguinte).
- Se houver suspeita de vazamento de link público do cliente: desative o link na tela do projeto.
- Se houver suspeita de vazamento de chave de API ou credencial: revogue e gere nova chave imediatamente no painel da **Vercel**, **Neon** ou **Resend**.

## 2. Preservar registros
- **Não apague** logs de acesso (`acessos_anexos`), histórico de alterações (`projeto_historico`), histórico da Vercel nem registros do Neon.
- Registre o ocorrido na tela **LGPD → Incidentes** (`/admin/lgpd`), incluindo data e hora em que a equipe tomou conhecimento (`quando_soubemos`). Registros de incidente são mantidos por no mínimo **5 anos** e não entram no descarte automático.

## 3. Trocar chaves e senhas
- Altere `AUTH_SECRET` na Vercel (isso invalida todas as sessões ativas imediatamente).
- Gere novos links de redefinição de senha para os usuários afetados.
- Caso a senha única legada ainda esteja ativa, remova ou altere `ENGENHEIRO_PASSWORD`.

## 4. Avaliar o risco e acionar o apoio jurídico no mesmo dia
- Levante quais dados foram afetados (ex.: CPF, fatura, documento com foto, procuração), quantos titulares foram atingidos e se houve acesso externo não autorizado.
- Acione o apoio jurídico da empresa **no mesmo dia** para avaliar a necessidade e o conteúdo da comunicação.

## 5. Prazos regulatórios (Resolução CD/ANPD nº 15/2024)
- A **Resolução CD/ANPD nº 15/2024** prevê o prazo de **3 dias úteis** (contados do conhecimento do incidente) para comunicar à **ANPD** e aos **titulares** quando o incidente puder acarretar risco ou dano relevante aos titulares.
- O eventual enquadramento em prazo complementar/estendido (por exemplo, para agentes de tratamento de pequeno porte, quando aplicável) **depende de validação expressa do apoio jurídico**.
