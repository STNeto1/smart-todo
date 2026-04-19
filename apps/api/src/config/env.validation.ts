import * as Joi from "joi";

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid("development", "production", "test").default("development"),
  PORT: Joi.number().port().default(4000),
  API_PREFIX: Joi.string().default("api"),
  API_VERSION: Joi.string().default("v1"),
  RATE_LIMIT_TTL: Joi.number().default(60),
  RATE_LIMIT_MAX: Joi.number().default(100),
  REDIS_URL: Joi.string().uri().default("redis://localhost:6379"),
  QUEUE_ATTEMPTS: Joi.number().integer().min(1).default(3),
  QUEUE_BACKOFF_MS: Joi.number().integer().min(1).default(2000),
  QUEUE_REMOVE_ON_COMPLETE: Joi.number().integer().min(1).default(100),
  QUEUE_REMOVE_ON_FAIL: Joi.number().integer().min(1).default(200),
  LLM_REQUEST_TIMEOUT_MS: Joi.number().integer().min(1000).default(20000),
  DATABASE_URL: Joi.string().required(),
  BETTER_AUTH_SECRET: Joi.string().min(32).required(),
  BETTER_AUTH_URL: Joi.string().uri().required(),
  LLM_ENCRYPTION_KEY: Joi.string().min(32).required(),
});
