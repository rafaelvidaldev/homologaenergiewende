# Inventário de Dados Pessoais — Homologa EnergieWende

> **Observação:** As bases legais abaixo estão marcadas como **"a validar com o jurídico"**. Este documento serve como apoio técnico para a governança de dados da EnergieWende (Eletrovan Ltda.).

## 1. Dados de clientes e titulares (projetos)

| Dado | Finalidade | Onde fica | Quem acessa | Base legal |
|---|---|---|---|---|
| Nome completo / Razão social | Identificação do titular na homologação Celesc | `projetos`, `projeto_revisoes`, `localStorage` (rascunho offline) | Admin, Engenheiro (enquanto ativo no projeto) e Cliente (apenas 1º nome PF no link público) | *a validar com o jurídico* |
| CPF / CNPJ | Titularidade e validação cadastral na distribuidora | `projetos`, `projeto_revisoes`, `localStorage` | Admin e Engenheiro (enquanto não encerrado o acesso) | *a validar com o jurídico* |
| Data de nascimento (PF) | Exigência cadastral da Celesc para pessoa física | `projetos`, `projeto_revisoes`, `localStorage` | Admin e Engenheiro (enquanto não encerrado o acesso) | *a validar com o jurídico* |
| E-mail e Telefone (opcionais) | Contato pela distribuidora ou vistoria | `projetos`, `projeto_revisoes`, `localStorage` | Admin e Engenheiro | *a validar com o jurídico* |
| Nº da UC e Beneficiárias (UC, titular, CPF/CNPJ, endereço) | Enquadramento e rateio de créditos na Celesc | `projetos` (`beneficiarias`), `localStorage` | Admin e Engenheiro | *a validar com o jurídico* |
| Endereço completo, coordenadas e demarcações | Projeto elétrico, ART e vistoria | `projetos`, `localStorage` | Admin e Engenheiro | *a validar com o jurídico* |
| Fatura, Documento com foto, Procuração, Fotos, Docs ambientais | Composição documental da homologação | `projeto_anexos` + `arquivos_binarios`, `IndexedDB` (fila offline) | Admin e Engenheiro (URL assinada 10 min) | *a validar com o jurídico* |

## 2. Dados de usuários internos, acessos e governança (Etapas 1 a 6)

| Dado | Finalidade | Onde fica | Quem acessa | Base legal |
|---|---|---|---|---|
| Nome, e-mail, perfil, `senha_hash` (`scrypt`), status ativo | Autenticação individual e controle de permissão | `usuarios`, `tokens_acesso`, `tentativas_login` | Admin (exceto `senha_hash`, nunca exposto) | *a validar com o jurídico* |
| Logs de visualização/download de anexos | Rastreabilidade de acesso a documentos restritos | `acessos_anexos` | Apenas Admin | *a validar com o jurídico* |
| Avisos e fila de e-mails | Notificações operacionais sem dados sensíveis do cliente | `notificacoes`, `fila_emails`, `preferencias_aviso` | Usuário destinatário (sino/prefs) e Admin (falhas definitivas) | *a validar com o jurídico* |
| Token público do cliente (apenas hash SHA-256) | Acompanhamento simplificado pelo titular | `projeto_links_publicos`, `rate_limit_publico` | Admin (gestão) e portador do link (whitelist pública) | *a validar com o jurídico* |
| Aceites do termo de uso dos dados | Registro de ciência de confidencialidade | `lgpd_aceites_termo` | Admin | *a validar com o jurídico* |
| Pedidos do titular e Incidentes | Atendimento a direitos (art. 18 LGPD) e registro de incidentes | `lgpd_pedidos_titular`, `lgpd_incidentes`, `lgpd_descartes` | Apenas Admin | *a validar com o jurídico* |

## 3. Serviços externos e transferência internacional (Resolução CD/ANPD nº 19/2024)

| Serviço | Dados recebidos | Localização dos servidores | Observação jurídica |
|---|---|---|---|
| **Vercel** (hospedagem e funções API) | Requisições autenticadas e públicas (trânsito) | Global Edge / EUA | **Transferência internacional:** avaliar cláusulas-padrão (Resolução CD/ANPD nº 19/2024) com o jurídico. |
| **Neon (Lakebase Postgres)** | Todos os dados persistidos e anexos (`bytea`) | **`aws-us-east-2` (Ohio, EUA)** | **Transferência internacional:** avaliar cláusulas-padrão (Resolução CD/ANPD nº 19/2024) e janela de retenção de backups/PITR. |
| **Resend** (e-mail transacional) | E-mail do usuário interno (`admin`/`engenheiro`), código do projeto e link de acesso (sem dados pessoais do cliente) | EUA | **Transferência internacional:** avaliar cláusulas-padrão (Resolução CD/ANPD nº 19/2024) com o jurídico. |
| **ViaCEP** | Apenas o CEP digitado | Brasil | Sem envio de nome/CPF. |
| **OpenStreetMap / Nominatim / Google Maps Tiles** | Endereço/coordenadas ao clicar em localizar ou abrir mapa | Internacional | Sem envio de nome, CPF ou UC. |
