import type { Express } from 'express'

jest.mock('../../controllers/serverController', () => ({
    getServerReadiness: jest.fn(),
    getServerStatus: jest.fn()
}))
jest.mock('../../controllers/swaggerController', () => ({
    swagger: jest.fn()
}))
jest.mock('../../middlewares/errorHandler', () => ({
    errorHandler: jest.fn()
}))
jest.mock('../../routes/aiModelRoute', () => 'aiModelRoute')
jest.mock('../../routes/authRoute', () => 'authRoute')
jest.mock('../../routes/checkInRoute', () => 'checkInRoute')
jest.mock('../../routes/devRoute', () => 'devRoute')
jest.mock('../../routes/forumRoute', () => 'forumRoute')
jest.mock('../../routes/insightRoute', () => 'insightRoute')
jest.mock('../../routes/profileRoute', () => 'profileRoute')
jest.mock('../../routes/recoveryGoalRoute', () => 'recoveryGoalRoute')
jest.mock('../../routes/supportRoute', () => 'supportRoute')
jest.mock('../../routes/userRoute', () => 'userRoute')
jest.mock('../../utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn() }
}))
jest.mock('../../lib/redis/rateLimitStore', () => ({
    createRateLimitStore: () => undefined
}))

const { serverConfig } = jest.requireActual('../../../config')
const devPath = `/api/${serverConfig.apiVersion}/dev`
const docsPath = '/api-docs'

const mountRoutes = (env: string) => {
    jest.doMock('../../../config', () => ({
        env,
        serverConfig
    }))

    const mockApp = {
        get: jest.fn(),
        use: jest.fn()
    } as unknown as Express

    const { declareRoutes } = require('../../routes/declare_routes')
    declareRoutes(mockApp)

    return mockApp.use as jest.Mock
}

describe('route gating by environment', () => {
    afterEach(() => {
        jest.resetModules()
    })

    it.each(['development', 'staging'])(
        'mounts the dev route and %s docs outside production',
        env => {
            const use = mountRoutes(env)

            expect(use).toHaveBeenCalledWith(devPath, 'devRoute')
            expect(use).toHaveBeenCalledWith(
                docsPath,
                expect.anything(),
                expect.anything(),
                expect.anything()
            )
        }
    )

    it('mounts neither the dev route nor the docs in production', () => {
        const use = mountRoutes('production')

        expect(use).not.toHaveBeenCalledWith(devPath, expect.anything())
        expect(use).not.toHaveBeenCalledWith(
            docsPath,
            expect.anything(),
            expect.anything(),
            expect.anything()
        )
    })
})
