import { readdirSync } from 'fs'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import path from 'path'
import supertest from 'supertest'
import WebSocket from 'ws'

import { serverConfig } from '../../../config'
import App from '../../app'
import { CHAT_WS_SUBPATH } from '../../constants/chat/chat'
import { ErrorCodes } from '../../constants/errorCodes'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { attachChatSocket } from '../../lib/chat/chatSocketServer'
import {
    isAuthenticatedBeforeTerms,
    isAuthenticatedOrGuestBeforeTerms
} from '../../middlewares/isAuthenticated'
import { getSessionState } from '../../models/sessionModel'
import { createAuthToken, createMockUser } from '../setup/testSetup'

jest.mock('../../lib/chat/chatEventSubscriber', () => ({
    startChatEventSubscriber: jest.fn(),
    stopChatEventSubscriber: jest.fn(),
    subscribeToUser: async () => undefined,
    unsubscribeFromUser: async () => undefined
}))

type Layer = {
    name: string
    handle: { stack?: Layer[] }
    route?: {
        path: string
        stack: { method: string, handle: unknown }[]
    }
}

const collectOpenRoutes = (file: string, stack: Layer[]): string[] =>
    stack.flatMap(({ route, handle }) => {
        if (!route)
            return handle.stack
                ? collectOpenRoutes(file, handle.stack)
                : []

        return route.stack
            .filter((layer) =>
                layer.handle === isAuthenticatedBeforeTerms
                || layer.handle === isAuthenticatedOrGuestBeforeTerms
            )
            .map((layer) => `${file} ${layer.method} ${route.path}`)
    })

const routesDir = path.join(__dirname, '../../routes')
const apiPath = `/api/${serverConfig.apiVersion}`

const signedIn = () =>
    `accessToken=${createAuthToken(createMockUser())}`

describe('terms of use gate', () => {
    beforeEach(() => {
        jest.mocked(getSessionState).mockResolvedValue({
            active: true,
            isGuest: false,
            passwordUpdatedAt: new Date(0),
            termsAcceptedAt: null
        })
    })

    it('leaves only reading, accepting and deleting the account open', async () => {
        const files = readdirSync(routesDir)
            .filter((file) => file.endsWith('Route.ts'))

        const open = new Set<string>()
        for (const file of files) {
            const { default: router } = await import(`../../routes/${file}`)
            collectOpenRoutes(file, router.stack)
                .forEach((route) => open.add(route))
        }

        expect([...open].sort()).toEqual([
            'authRoute.ts get /me',
            'authRoute.ts get /refresh',
            'authRoute.ts post /accept-terms',
            'userRoute.ts delete /me',
            'userRoute.ts post /me/delete-code'
        ])
    })

    it.each([
        '/forum/posts',
        '/forum/recommendations',
        '/check-in',
        '/changelog/unseen',
        '/profile',
        '/chat/conversations',
        '/recovery-goals'
    ])('refuses %s with the terms error, not a sign-out', async (route) => {
        const response = await supertest(App)
            .get(`${apiPath}${route}`)
            .set('Cookie', signedIn())

        expect(response.status).toBe(HttpStatusCodes.FORBIDDEN)
        expect(JSON.stringify(response.body))
            .toContain(ErrorCodes.AUTH_TERMS_REQUIRED)
        expect(String(response.headers['set-cookie'] ?? ''))
            .not.toContain('accessToken=;')
    })

    it.each([
        ['refuses', null, HttpStatusCodes.UNAUTHORIZED],
        ['accepts', new Date(0), HttpStatusCodes.SWITCHING_PROTOCOLS]
    ])('%s the chat socket by acceptance', async (
        _,
        termsAcceptedAt,
        expected
    ) => {
        jest.mocked(getSessionState).mockResolvedValue({
            active: true,
            isGuest: false,
            passwordUpdatedAt: new Date(0),
            termsAcceptedAt
        })
        const server = createServer()
        const stop = attachChatSocket(server)
        await new Promise<void>((resolve) => server.listen(0, resolve))
        const { port } = server.address() as AddressInfo

        const socket = new WebSocket(
            `ws://localhost:${port}${apiPath}${CHAT_WS_SUBPATH}`,
            {
                headers: { cookie: signedIn() },
                origin: serverConfig.origin
            }
        )
        const status = await new Promise<number | undefined>((resolve) => {
            socket.on('open', () =>
                resolve(HttpStatusCodes.SWITCHING_PROTOCOLS))
            socket.on('unexpected-response', (__, response) =>
                resolve(response.statusCode))
        })

        socket.on('error', () => undefined)
        if (socket.readyState === WebSocket.OPEN) {
            const closed = new Promise((resolve) =>
                socket.once('close', resolve))
            socket.close()
            await closed
        }
        await stop()
        server.close()
        expect(status).toBe(expected)
    })
})
