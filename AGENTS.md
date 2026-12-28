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
