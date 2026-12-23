import config from 'config'

import type {
    AIConfig,
    AIGenerationConfig,
    AppConfig,
    AuthConfig,
    ChatConfig,
    DatabaseConfig,
    EmailConfig,
    EnvConfig,
    GoogleOAuthConfig,
    JobsConfig,
    LaunchFunnelConfig,
    LoggingConfig,
    RabbitMqConfig,
    RedisConfig,
    ServerConfig,
    SupportReaderConfig
} from '../src/types/configType'

const env: EnvConfig = config.get<EnvConfig>('env')
const isDev = (env as string) === 'development'
const isProd = (env as string) === 'production'

const serverConfig: ServerConfig = {
    url: config.get<string>('server.url'),
    port: config.get<number>('server.port'),
    host: config.get<string>('server.host'),
    origin: config.get<string>('server.origin'),
    protocol: config.get<string>('server.protocol'),
    apiVersion: config.get<string>('server.apiVersion')
}

const appConfig: AppConfig = {
    start: config.get<string>('app.start'),
    workersEnabled: config.get<boolean>('app.workersEnabled'),
    ragEnabled: config.get<boolean>('app.ragEnabled'),
    riskFlagEnabled: config.get<boolean>('app.riskFlagEnabled')
}

const authConfig: AuthConfig = {
    jwtSecret: config.get<string>('auth.jwtSecret'),
    expiresIn: config.get<number>('auth.expiresIn'),
    otp_expiration: config.get<number>('auth.otp_expiration'),
    requireGuestHeader: config.get<boolean>('auth.requireGuestHeader')
}

const guestHeaderEnv = process.env.REQUIRE_GUEST_HEADER
if (guestHeaderEnv && !['true', 'false'].includes(guestHeaderEnv)) {
    // The logger imports this module, so console.warn avoids a cycle
    console.warn(
        'REQUIRE_GUEST_HEADER must be exactly "true" or "false"; '
        + `unrecognised value, so the flag is ${authConfig.requireGuestHeader}`
    )
}

if (authConfig.jwtSecret.length < 32) {
    throw new Error(
        'JWT_SECRET is missing or too short (min 32 chars), refusing to start'
    )
}

const databaseConfig: DatabaseConfig = {
    url: config.get<string>('database.url'),
    poolMax: config.get<number>('database.poolMax'),
    connectionTimeoutMs: config.get<number>(
        'database.connectionTimeoutMs'
    ),
    idleTimeoutMs: config.get<number>(
        'database.idleTimeoutMs'
    ),
    statementTimeoutMs: config.get<number>(
        'database.statementTimeoutMs'
    ),
    slowQueryMs: config.get<number>('database.slowQueryMs')
}

const redisConfig: RedisConfig = {
    host: config.get<string>('redis.host'),
    port: config.get<number>('redis.port'),
    password: config.get<string>('redis.password'),
    connectTimeoutMs: config.get<number>('redis.connectTimeoutMs'),
    commandTimeoutMs: config.get<number>('redis.commandTimeoutMs'),
    keyPrefix: config.get<string>('redis.keyPrefix')
}

const rabbitMqConfig: RabbitMqConfig = {
    host: config.get<string>('rabbitmq.host'),
    port: config.get<number>('rabbitmq.port'),
    vhost: config.get<string>('rabbitmq.vhost'),
    user: config.get<string>('rabbitmq.user'),
    password: config.get<string>('rabbitmq.password'),
    publishTimeoutMs: config.get<number>('rabbitmq.publishTimeoutMs'),
    reconnectDelayMs: config.get<number>('rabbitmq.reconnectDelayMs')
}

const jobsConfig: JobsConfig = {
    backend: config.get<string>('jobs.backend'),
    consumerConcurrency: config.get<number>('jobs.consumerConcurrency')
}

const chatConfig: ChatConfig = {
    url: config.get<string>('chat.url'),
    apiVersion: config.get<string>('chat.apiVersion'),
    internalApiKey: config.get<string>('chat.internalApiKey'),
    timeoutMs: config.get<number>('chat.timeoutMs')
}

const emailConfig: EmailConfig = {
    host: config.get<string>('email.host'),
    port: config.get<number>('email.port'),
    secure: config.get<boolean>('email.secure'),
    emailUser: config.get<string>('email.emailUser'),
    emailPass: config.get<string>('email.emailPass'),
    emailFrom: config.get<string>('email.emailFrom'),
    supportEmail: config.get<string>('email.supportEmail')
}

const googleOAuthConfig: GoogleOAuthConfig = {
    clientId: config.get<string>(
        'googleOAuth.clientId'
    ),
    clientSecret: config.get<string>(
        'googleOAuth.clientSecret'
    ),
    redirectUri: config.get<string>('googleOAuth.redirectUri')
        .replace(/\{protocol}/g, serverConfig.protocol)
        .replace(/\{host}/g, serverConfig.host)
        .replace(/\{port}/g, serverConfig.port.toString())
        .replace(/\{apiVersion}/g, serverConfig.apiVersion),
    clientUrl: config.get<string>(
        'googleOAuth.clientUrl'
    )
}

const aiConfig: AIConfig = {
    provider: config.get<string>('ai.provider'),
    anthropicModel: config.get<string>('ai.anthropicModel'),
    googleFreeModel: config.get<string>('ai.googleFreeModel'),
    googleModel: config.get<string>('ai.googleModel'),
    openaiModel: config.get<string>('ai.openaiModel'),
    openaiApiKey: config.get<string>('ai.openaiApiKey'),
    openaiBaseUrl: config.get<string>('ai.openaiBaseUrl'),
    anthropicApiKey: config.get<string>('ai.anthropicApiKey'),
    googleApiKey: config.get<string>('ai.googleApiKey'),
    googleFreeApiKey: config.get<string>('ai.googleFreeApiKey'),
    fallbackOrder: config.get<string>('ai.fallbackOrder')
}

const aiFallbackOrder: string[] = aiConfig.fallbackOrder
    ? aiConfig.fallbackOrder
        .split(',')
        .map(id => id.trim())
        .filter(Boolean)
    : []

const aiGenerationConfig: AIGenerationConfig = {
    maxOutputTokens: config.get<number>(
        'aiGeneration.maxOutputTokens'
    ),
    temperature: config.get<number>(
        'aiGeneration.temperature'
    ),
    timeoutMs: config.get<number>(
        'aiGeneration.timeoutMs'
    )
}

const loggingConfig: LoggingConfig = {
    dir: config.get<string>('logging.dir'),
    cloudWatchErrorLogGroup: config.get<string>('logging.cloudWatchErrorLogGroup'),
    cloudWatchRegion: config.get<string>('logging.cloudWatchRegion')
}

const launchFunnelConfig: LaunchFunnelConfig = {
    secret: config.get<string>('launchFunnel.secret'),
    issuedCodesUrl: config.get<string>('launchFunnel.issuedCodesUrl')
}

const supportReaderConfig: SupportReaderConfig = {
    secret: config.get<string>('supportReader.secret')
}

export {
    aiConfig,
    aiFallbackOrder,
    aiGenerationConfig,
    appConfig,
    authConfig,
    chatConfig,
    databaseConfig,
    emailConfig,
    env,
    googleOAuthConfig,
    isDev,
    isProd,
    jobsConfig,
    launchFunnelConfig,
    loggingConfig,
    rabbitMqConfig,
    redisConfig,
    serverConfig,
    supportReaderConfig
}
