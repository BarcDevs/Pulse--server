export default {
    env: 'APP_ENV',
    app: {
        workersEnabled: {
            __name: 'WORKERS_ENABLED',
            __format: 'json'
        },
        ragEnabled: {
            __name: 'RAG_ENABLED',
            __format: 'json'
        },
        riskFlagEnabled: {
            __name: 'RISK_FLAG_ENABLED',
            __format: 'json'
        }
    },
    server: {
        port: 'PORT',
        origin: 'ORIGIN',
        apiVersion: 'SERVER_API_VERSION'
    },
    database: {
        url: 'DATABASE_URL'
    },
    auth: {
        jwtSecret: 'JWT_SECRET',
        requireGuestHeader: {
            __name: 'REQUIRE_GUEST_HEADER',
            __format: 'json'
        }
    },
    rabbitmq: {
        host: 'RABBITMQ_HOST',
        password: 'RABBITMQ_NODE_PASSWORD'
    },
    jobs: {
        backend: 'JOB_BACKEND',
        consumerConcurrency: {
            __name: 'JOB_CONSUMER_CONCURRENCY',
            __format: 'number'
        }
    },
    chat: {
        url: 'CHAT_SERVICE_URL',
        apiVersion: 'CHAT_SERVICE_API_VERSION',
        internalApiKey: 'CHAT_INTERNAL_API_KEY'
    },
    redis: {
        host: 'REDIS_HOST',
        port: {
            __name: 'REDIS_PORT',
            __format: 'number'
        },
        password: 'REDIS_PASSWORD'
    },
    email: {
        emailPass: 'EMAIL_PASSWORD',
        supportEmail: 'SUPPORT_EMAIL'
    },
    googleOAuth: {
        clientId: 'GOOGLE_CLIENT_ID',
        clientSecret: 'GOOGLE_CLIENT_SECRET',
        redirectUri: 'GOOGLE_REDIRECT_URI',
        clientUrl: 'ORIGIN'
    },
    ai: {
        provider: 'AI_PROVIDER',
        anthropicModel: 'ANTHROPIC_MODEL',
        googleFreeModel: 'GOOGLE_FREE_MODEL',
        googleModel: 'GOOGLE_MODEL',
        openaiModel: 'OPENAI_MODEL',
        openaiApiKey: 'OPENAI_API_KEY',
        openaiBaseUrl: 'OPENAI_BASE_URL',
        anthropicApiKey: 'ANTHROPIC_API_KEY',
        googleApiKey: 'GOOGLE_AI_API_KEY',
        googleFreeApiKey: 'GOOGLE_FREE_AI_API_KEY',
        fallbackOrder: 'AI_FALLBACK_ORDER'
    },
    aiGeneration: {
        maxOutputTokens: 'AI_MAX_OUTPUT_TOKENS',
        temperature: 'AI_TEMPERATURE'
    },
    logging: {
        dir: 'LOG_DIR'
    },
    launchFunnel: {
        secret: 'LAUNCH_FUNNEL_SECRET'
    },
    funnel: {
        excludedIps: 'FUNNEL_EXCLUDED_IPS'
    },
    supportReader: {
        secret: 'SUPPORT_READER_SECRET'
    }
}