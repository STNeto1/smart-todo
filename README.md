# Smart To-Do (IA)

Monorepo com **NestJS** (`apps/api`) e **Next.js** (`apps/client`): lista de tarefas com geração assistida por LLM, persistência em **SQLite**, filas assíncronas em **Redis** (BullMQ) e autenticação com **Better Auth**.

## Pré-requisitos

- [Node.js](https://nodejs.org/) 20+
- [pnpm](https://pnpm.io/) 10 (o repositório fixa a versão em `package.json`)
- [Docker](https://docs.docker.com/get-docker/) com Docker Compose v2 (para subir a stack completa)

## Executar com Docker (recomendado para revisão)

1. Na raiz do repositório, crie um arquivo `.env` a partir do exemplo:

   ```bash
   cp .env.example .env
   ```

   Edite `.env` e defina `BETTER_AUTH_SECRET` e `LLM_ENCRYPTION_KEY` com **pelo menos 32 caracteres** cada (valores aleatórios fortes).

2. Suba API, frontend e Redis:

   ```bash
   docker compose up --build
   ```

3. Abra no browser:

   | Serviço    | URL |
   |------------|-----|
   | Frontend   | [http://localhost:3000](http://localhost:3000) |
   | API        | [http://localhost:4000](http://localhost:4000) |
   | Swagger UI | [http://localhost:4000/api/docs](http://localhost:4000/api/docs) |

Na primeira execução, o contentor da API executa **migrations** Drizzle antes de iniciar o Nest. Os dados SQLite ficam no volume Docker `api_data` (`DATABASE_URL=file:/data/dev.sqlite`).

## Desenvolvimento local (sem contêineres da app)

1. `pnpm install` na raiz.

2. Configure variáveis em `apps/api/.env` (veja [apps/api/.env.example](apps/api/.env.example)): `DATABASE_URL`, segredos de auth, `LLM_ENCRYPTION_KEY`, `LLM_REQUEST_TIMEOUT_MS`, etc.

3. Inicie o Redis (pode usar só o serviço existente):

   ```bash
   docker compose up -d redis
   ```

4. Na raiz:

   ```bash
   pnpm dev
   ```

   Isso executa os scripts `dev` de todos os pacotes do workspace (API e cliente em paralelo).

### Exemplos: falhas simuladas na geração de tarefas

Para testar os fluxos de erro (geração **síncrona** e **assíncrona** via worker), é possível definir no ambiente da API (por exemplo em `apps/api/.env` ou na raiz):

| Variável | Efeito |
|----------|--------|
| `DEBUG_TODO_GENERATION_FAIL_ALWAYS` | Se `1`, `true` ou `yes`, falha sempre antes da chamada ao LLM (mensagem `BadRequest` simulada). |
| `DEBUG_TODO_GENERATION_FAIL_PROBABILITY` | Probabilidade entre `0` e `1` (ex.: `0.1` para ~10% por pedido), ignorada se o modo *always* estiver ativo. |

Estas variáveis **são ignoradas quando `NODE_ENV=production`**. Com *always*, o generate síncrono mostra erro na UI; o generate assíncrono aceita o job e o trabalhador marca o job como falhado. Ver também comentários em [.env.example](.env.example).

## Como o projeto responde ao desafio (checklist)

### Backend (NestJS + TypeScript)

- **CRUD de tarefas** e domínio associado (comentários, tags, atividade) via módulos Nest (controllers, services, providers).
- **SQLite** com Drizzle ORM e LibSQL; modelo de tarefa inclui `id`, `title`, `isCompleted`, `createdAt` e origem da geração (`generationSource`: manual vs. IA) — ver [apps/api/src/database/schema.ts](apps/api/src/database/schema.ts).
- **IA**: endpoints para objetivos em texto; integração com fornecedores via SDKs configuráveis; respostas estruturadas e persistência das tarefas geradas. **Chaves de API de fornecedores** são guardadas de forma criptografada (nunca em código); a chave mestra é `LLM_ENCRYPTION_KEY` no ambiente.
- **Resiliência**: tratamento de erros em fluxos de geração (timeouts, payloads inválidos, falhas de rede) na camada de serviço/fila.
- **Timeout explícito de LLM**: `LLM_REQUEST_TIMEOUT_MS` (default `20000`) limita chamadas ao provedor e retorna erro claro quando o tempo expira.
- **Documentação HTTP**: **Swagger** em `/api/docs` (configuração em [apps/api/src/main.ts](apps/api/src/main.ts)).
- **Testes unitários** (exemplos): [apps/api/src/todos/todos.service.spec.ts](apps/api/src/todos/todos.service.spec.ts), [apps/api/src/todos/todos-generation.utils.spec.ts](apps/api/src/todos/todos-generation.utils.spec.ts), [apps/api/src/tags/tags.service.spec.ts](apps/api/src/tags/tags.service.spec.ts), entre outros `*.spec.ts`.

### Frontend (Next.js + TypeScript)

- **Estado e dados**: React Query para listagens e mutações sem recarregar a página inteira.
- **UX**: criação manual, concluir/desmarcar, eliminar; fluxos de IA com estados de carregamento e feedback de erro.
- **Configuração de IA**: UI para objetivos e para credenciais dos fornecedores (alinhado à API).

### Engenharia

- **Docker Compose** na raiz: um único comando sobe **frontend + backend + Redis** (ver seção acima).

## Arquitetura e trade-offs

- **Monorepo**: um repositório com `apps/api` e `apps/client` simplifica tipos partilhados, scripts únicos (`pnpm dev` / `pnpm build`) e revisão do desafio; o custo é coordenar versões de Node/pnpm e pipelines.
- **SQLite em ficheiro**: máxima portabilidade e zero dependência de servidor SQL dedicado para a demo; não é ideal para muitas réplicas a escrever em simultâneo — aceitável para o âmbito do desafio e para desenvolvimento.
- **Redis + BullMQ**: geração assíncrona e trabalho em fila desacoplam pedidos HTTP longos do usuário; exige o serviço Redis em todos os ambientes onde a fila é usada.
- **Better Auth + cookies**: sessões orientadas ao browser e mesma origem lógica com a API; `BETTER_AUTH_URL` aponta para o URL público da API (em Docker local, `http://localhost:4000`).
- **Não-determinismo dos LLMs**: validação e normalização da resposta, mensagens de erro claras na API e na UI; jobs em fila podem falhar de forma persistente e aparecem no fluxo de atividade.

## Scripts úteis (raiz)

| Comando        | Descrição |
|----------------|-----------|
| `pnpm dev`     | Desenvolvimento (workspaces) |
| `pnpm build`   | Build de todos os pacotes |
| `pnpm test`    | Testes nos pacotes que definem o script |
| `pnpm lint`    | Lint nos pacotes |

---

Entrega alinhada ao desafio **Sinky** (Smart To-Do com IA): instruções de execução e decisões técnicas documentadas para revisão pragmática.
