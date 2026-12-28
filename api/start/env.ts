/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

export default await Env.create(new URL('../', import.meta.url), {
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  APP_KEY: Env.schema.string(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),

  /*
  |----------------------------------------------------------------------------
  | Banco de dados: SQLite no desenvolvimento, PostgreSQL em produção
  |----------------------------------------------------------------------------
  */
  DB_CONNECTION: Env.schema.enum.optional(['sqlite', 'pg'] as const),
  DB_FILENAME: Env.schema.string.optional(),
  DB_HOST: Env.schema.string.optional({ format: 'host' }),
  DB_PORT: Env.schema.number.optional(),
  DB_USER: Env.schema.string.optional(),
  DB_PASSWORD: Env.schema.string.optional(),
  DB_DATABASE: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------------------------
  | Armazenamento de arquivos privados (fotos de estudantes)
  |----------------------------------------------------------------------------
  */
  STORAGE_PATH: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------------------------
  | Administrador inicial criado pelo seeder
  |----------------------------------------------------------------------------
  */
  ADMIN_EMAIL: Env.schema.string.optional(),
  ADMIN_PASSWORD: Env.schema.string.optional(),

  WHATSAPP_ATTENDANCE_TEST_ENABLED: Env.schema.boolean.optional(),
  WHATSAPP_ATTENDANCE_TEST_CLASSROOM_ID: Env.schema.number.optional(),
  WHATSAPP_ATTENDANCE_TEST_PROVIDER: Env.schema.enum.optional(['meta', 'waha'] as const),
  WHATSAPP_TEST_RECIPIENT: Env.schema.string.optional(),
  WHATSAPP_WAHA_URL: Env.schema.string.optional(),
  WHATSAPP_WAHA_API_KEY: Env.schema.string.optional(),
  WHATSAPP_WAHA_SESSION: Env.schema.string.optional(),
  WHATSAPP_TRIGGERS_ENABLED: Env.schema.boolean.optional(),
  WHATSAPP_TRIGGERS_TEST_CLASSROOM_ID: Env.schema.number.optional(),
  WHATSAPP_PHONE_NUMBER_ID: Env.schema.string.optional(),
  WHATSAPP_ACCESS_TOKEN: Env.schema.string.optional(),
  WHATSAPP_APP_SECRET: Env.schema.string.optional(),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: Env.schema.string.optional(),
  WHATSAPP_ATTENDANCE_TEMPLATE: Env.schema.string.optional(),
  WHATSAPP_ATTENDANCE_TEMPLATE_LANGUAGE: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------------------------
  | Mapa do painel: posição aproximada dos bairros (só "bairro, cidade, UF")
  |----------------------------------------------------------------------------
  */
  GEOCODING_ENABLED: Env.schema.boolean.optional(),
  GEOCODING_URL: Env.schema.string.optional(),
  GEOCODING_CONTACT: Env.schema.string.optional(),

  /*
  |----------------------------------------------------------
  | Variables for configuring the limiter package
  |----------------------------------------------------------
  */
  LIMITER_STORE: Env.schema.enum(['database', 'memory'] as const),
  MCP_PUBLIC_URL: Env.schema.string.optional(),
  MCP_FIRST_PARTY_USERS: Env.schema.string.optional(),
  MCP_OAUTH_ISSUER: Env.schema.string.optional(),
  MCP_OAUTH_JWKS_URL: Env.schema.string.optional(),
  MCP_USER_LINKS: Env.schema.string.optional(),
})
