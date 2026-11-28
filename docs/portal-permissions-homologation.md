# Portal — Fase 6: matriz de autorização e homologação

Referência: código-fonte da rede municipal, não inspeção de políticas ou dados ativos no Lovable Cloud.

| Regra | Controle atual previsto no código | Pendência |
| --- | --- | --- |
| Portal ativo / bloqueios | RPC get_portal_patient_status, RLS de leitura própria e revalidação periódica na interface | Confirmar implantação e sessão revogada |
| Próximas consultas / histórico | Interface; RLS atual restringe a ficha, não cada categoria | Revisão de políticas e projeção de dados no servidor |
| Fila | RLS com verFila, inscrição e reconciliação condicionadas | Testar revogação e notificações |
| Edição | public-scheduling update-patient confere JWT, vínculo e editarDados; campos de login proibidos | Verificar políticas diretas de UPDATE e corrida entre conferência e gravação |
| Cancelamento | RPC e gatilho existentes, antes da chegada, inclusive fluxo externo | Testar sem alterar cotas ou status de terceiros |
| Comprovantes | Interface reconfirma autorização na RPC antes da impressão | Não impede cópia de conteúdo já recebido |
| Meus exames e laudos | Aba existente independente; liberação técnica controla exibição | Não existe permissão institucional independente; revisar exposição de custom_data e projeção de laudos |
| Meus dados | Leitura da própria ficha; edição controlada | Revisar minimização de campos clínicos e dados internos |

Ações futuras de banco exigem autorização específica. Não há migration automática nesta fase.

## Casos de homologação necessários
- Usuário paciente próprio, outro paciente, Master local, Master Global, funcionário e profissional externo.
- Alterar cada flag, verificar sessão aberta e retorno após perda de conexão; não presumir revogação por falha de rede.
- Tentar leitura direta da API para categorias ocultas, campos clínicos internos e laudo não liberado.
- Tentar edição direta de e-mail de login, custom_data interno, outro paciente e após editarDados=false.
- Preservar agendamentos externos, Agenda, Triagem, Prontuário e operações dos funcionários.
- Verificar a ação pública legada update-patient-cns e seus consumidores antes de qualquer alteração de contrato; não é coberta pela proteção de update-patient.
- Confirmar configuração e publicação das funções, Vitest, compilação, impressão e revalidação de permissões em navegador autenticado.

A conferência de permissão antes de uma gravação não equivale a transação atômica com a configuração. Não há garantia de isolamento transacional nesta fase.

## Primeiro acesso — opções de inclusão e implantação
- A escolha de ativação por e-mail é pública; a função aceita somente solicitação de link ao e-mail existente, com resposta genérica para cadastros inelegíveis.
- A retomada de conta já vinculada exige vínculo exclusivo, correspondência de e-mail e confirmação do link no Supabase Auth; nunca redefine senha pelo endpoint público.
- O endereço padrão de redirecionamento é `https://agendamento-saude-sms-oriximina.site/portal?credencial=1`. Conferir o allowlist do Auth, o template do link de e-mail, o SMTP, os limites e a publicação da Edge Function. O segredo de configuração `PORTAL_AUTH_REDIRECT_URL` pode definir o endereço institucional da implantação.
- A alternativa assistida orienta a atualização da ficha existente; não cria contas fictícias, não elimina o requisito de prova de identidade e não altera permissões.
- Ativação por celular não está habilitada: exige canal de OTP efetivamente configurado, política de verificação de titularidade, tratamento de contatos compartilhados/reciclados, recuperação e testes completos do ciclo de conta. Consentimento de WhatsApp para comunicações não equivale a verificação de identidade.
- A homologação deve usar contas fictícias autorizadas em ambiente controlado; não disparar e-mails a pacientes reais apenas para testar. Não há migration de banco nesta etapa.
