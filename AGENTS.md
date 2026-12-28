# Preceptoria — guia de trabalho

Produto da Secretaria de Educação de Itapissuma–PE. O fluxo principal é escolher turma e data, registrar frequência/fardamento/aulas e acompanhar FOs e fichas. Preceptores e administradores lançam registros conforme permissões da API; coordenação consulta. Os dados e permissões vêm da API, não da apresentação.

| Área | Onde trabalhar | Verificação |
|---|---|---|
| App Android, iOS e web | `src/app/` e `src/features/` — Expo SDK 58 / React Native 0.88 | `npx tsc --noEmit`, `npm run lint`, `npm run web` |
| Painel administrativo | `dashboard/src/` — React/Vite, Tailwind, Radix e Lucide | em `dashboard/`: `npm run lint`, `npm run build`, `npm run dev` |
| API e PDFs | `api/` — AdonisJS; instruções em `api/README.md` | em `api/`: `npm test`, `npm run lint` |

## Direção visual e manutenção

- **Escopo do redesign: somente `dashboard/`.** Preserve o design do app Expo (`src/`), incluindo Android, iOS e a versão web do Expo. O app, o painel administrativo e os PDFs têm identidades próprias.
- Referência local do painel: `../PROJETOS_PESSOAIS/ReadBible/admin/`; consulte `src/index.css` e `src/buttons.css` desse admin. Adapte os padrões visuais à Preceptoria.
- **Painel:** use neutros zinc e ações primárias quase pretas no claro e claras no escuro, como o admin do ReadBible. Reserve cor para estados e séries de dados. Preserve tabelas, atalhos de teclado, menu lateral e filtros próximos dos resultados.
- Fontes de verdade do painel: `dashboard/src/styles.css` e `dashboard/src/components/ui/`. A paleta existente do app fica em `src/constants/theme.ts`; a dos documentos institucionais, em `api/app/support/brand.ts`.
- Antes de editar a UI do painel, use `impeccable` (modo Operate) e `design-taste-frontend`/`taste-style-operations`. Compare componentes equivalentes com a referência. Verifique claro/escuro, foco, toque, largura compacta, carregamento, vazio e erro. Use dados sintéticos em capturas; não capture informações escolares reais.

### Padrões de tela

- O painel segue a aparência do sistema. Para adicionar uma cor, declare a variação clara e escura em `styles.css`; gráficos e pop-ups também devem consultar esses tokens. Use `success-ink`/`success-surface`, `destructive`/`danger-surface` e `warning-ink`/`warning-surface`.
- Para visualização local, use Node 22.13+; o painel abre em `/dashboard/`. Para uma API de desenvolvimento, configure `EXPO_PUBLIC_API_URL` no Expo e `VITE_API_URL` no painel, sem registrar credenciais no repositório. Para revisão de UI isolada, intercepte apenas as respostas de `/api/v1/` em uma sessão de teste do navegador. NFC exige build de desenvolvimento e aparelho físico; a prévia web não valida leitura ou gravação de cartão.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## WhatsApp attendance test

- WAHA is the temporary WhatsApp Web provider for attendance tests while Meta API access is pending. Meta is the default provider.
- To enable WAHA, apply the API migrations and set `WHATSAPP_ATTENDANCE_TEST_ENABLED=true`, `WHATSAPP_ATTENDANCE_TEST_PROVIDER=waha`, `WHATSAPP_WAHA_URL`, and `WHATSAPP_WAHA_API_KEY` in the API environment. Set `WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID` to the test classroom and `WHATSAPP_TEST_RECIPIENT` to one test number in international digits. The message contains no student data. [Setup instructions](api/README.md#whatsapp-de-teste-para-presença)
- Pair a dedicated test WhatsApp account with the WAHA `default` session, register a presence in the test classroom, and check the receiving phone. The `accepted` status in `attendance_whatsapp_tests` records WAHA's acceptance of the request.
- On 2026-12-10, all 105 API tests passed, including the simulated WAHA flow. Live delivery remained pending because the local Docker daemon denied access and the test account still needed pairing. API lint and type checking passed. Expo lint reported 19 existing app errors.

## Deploy e acesso ao servidor

Produção: `https://preceptoria.bibliafoco.com.br` (servidor `146.190.138.248`, Ubuntu + Apache). Detalhes do servidor em [`api/deploy/README.md`](api/deploy/README.md).

### Acesso SSH

- **Neste computador o acesso administrativo já está configurado: `ssh root@146.190.138.248` entra direto**, sem `-i`, usando a chave do `ssh-agent`. Não há entrada para o servidor em `~/.ssh/config`.
- Não force `-i ~/.ssh/id_ed25519` nem `IdentitiesOnly=yes`: essa chave é recusada (`Permission denied (publickey)`). Use o `ssh` simples.
- Não é preciso procurar nem testar outras chaves. O `ssh-agent` também guarda chaves de outros projetos (ex.: `b3-sftp-pem`); não as use aqui.
- A chave do GitHub Actions só executa `bin/deploy` (API). Ela não serve para publicar o dashboard nem alterar o Apache.

### API: push na `main`

- Push na `main` com mudanças em `api/**` dispara `.github/workflows/deploy-api.yml`: testes → build → SSH → migrations → restart → health-check, com rollback automático se falhar. As migrations rodam sozinhas e **não são desfeitas** no rollback.
- Antes de empurrar, rode `npm test` em `api/` numa árvore limpa (`git worktree add --detach /tmp/x HEAD`, `ln -s <repo>/api/node_modules`, `mkdir tmp`) com o ambiente do CI (`TZ=UTC PORT=3333 HOST=127.0.0.1 LOG_LEVEL=silent APP_KEY=<qualquer>`). O working tree local pode ter alterações que mascaram falhas do CI.
- Testes não podem depender do horário. A leitura NFC compara a hora de chegada (`arrival_time`, padrão: agora em Brasília) com o início da chamada; testes que leem o cartão devem fixar `arrival_time`.
- Acompanhe com `gh run list --workflow=deploy-api.yml --limit 1` e `gh run view <id>` (o `gh run watch` imprime em loop e trunca a saída). Depois confira `curl https://preceptoria.bibliafoco.com.br/health`.
- Commite só o que é da tarefa. Antes do commit, confira `git status`: o working tree costuma ter trabalho em andamento de outras frentes.

### Dashboard: publicação manual (não passa pelo CI)

O dashboard é estático em `/var/www/preceptoria/dashboard`, um link para `/var/www/preceptoria/releases/<sha completo do commit>/`. Rollback: apontar o link de volta para a release anterior (`readlink` antes de trocar). O build usa tokens de cor definidos em `dashboard/src/styles.css`; publique sempre o working tree/commit completo do dashboard, nunca só parte dele.

```bash
# 1) build e pacote (na raiz do repositório, com o commit já feito)
cd dashboard && npm run lint && npx tsc --noEmit
VITE_API_URL=https://preceptoria.bibliafoco.com.br VITE_BASE_PATH=/dashboard/ npm run build
tar -czf /tmp/dashboard.tgz -C dist . && scp /tmp/dashboard.tgz root@146.190.138.248:/tmp/

# 2) no servidor: extrair na release (sem trocar o dono) e conferir
SHA=$(git rev-parse HEAD)
ssh root@146.190.138.248 "R=/var/www/preceptoria/releases/$SHA; rm -rf \$R; mkdir -p \$R; \
  tar -xzf /tmp/dashboard.tgz -C \$R --no-same-owner; chmod -R u=rwX,go=rX \$R; rm /tmp/dashboard.tgz"

# 3) só se api/deploy/apache-preceptoria-static.conf mudou: backup, instalar, configtest e recarregar
scp api/deploy/apache-preceptoria-static.conf root@146.190.138.248:/tmp/preceptoria-static.new
ssh root@146.190.138.248 'C=/etc/apache2/conf-available/preceptoria-static.conf; cp -p $C $C.bak-$(date +%Y%m%d-%H%M%S); \
  install -m 644 /tmp/preceptoria-static.new $C && apache2ctl configtest && systemctl reload apache2'

# 4) troca atômica do link (alvo absoluto, como as releases anteriores)
ssh root@146.190.138.248 "cd /var/www/preceptoria && readlink dashboard && \
  ln -sfn /var/www/preceptoria/releases/$SHA dashboard.tmp && mv -T dashboard.tmp dashboard"
```

Confira depois de publicar:

- `curl -sI https://preceptoria.bibliafoco.com.br/dashboard/maps/brasil.json` deve dar `200 application/json` (não `text/html`), e `maps/uf/XX.json` inexistente deve dar **404**. O fallback do Apache para `index.html` só vale fora de `assets/` e `maps/`. Atenção: com a release antiga ativa (sem a pasta `maps/`) esse teste engana; vale só depois da troca do link.
- `…/dashboard/turmas` (rota da SPA) deve dar `200 text/html`.
- Para ver a interface sem senha nem dados reais, abra o dashboard publicado no Playwright interceptando só `**/api/v1/**` com respostas sintéticas (não capture informações escolares reais).

### O que não passa pelo deploy acima

- **App Expo/Android:** o push na `main` não gera build. APK/AAB saem pelo EAS (`eas.json`, `scripts/build-release.sh`); os celulares só recebem mudanças do app num build novo.
- **Mapa de endereços:** a posição dos bairros só funciona com `GEOCODING_ENABLED=true` (e `GEOCODING_CONTACT`) em `/opt/preceptoria/shared/.env` + `systemctl restart preceptoria`. Desligado por padrão, nada é enviado a serviço externo (veja `api/README.md`).
