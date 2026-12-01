import { WebSocket } from 'ws'

import {
    addSocket,
    closeAllSockets,
    dispatchChatEvent,
    removeSocket
} from '../../lib/chat/chatSocketRegistry'

const subscribeToUser = jest.fn().mockResolvedValue(undefined)
const unsubscribeFromUser = jest.fn().mockResolvedValue(undefined)

jest.mock('../../lib/chat/chatEventSubscriber', () => ({
    subscribeToUser: (userId: string) => subscribeToUser(userId),
    unsubscribeFromUser: (userId: string) => unsubscribeFromUser(userId)
}))

const createSocket = () => ({
    readyState: WebSocket.OPEN,
    send: jest.fn(),
    close: jest.fn()
}) as unknown as WebSocket & { send: jest.Mock, close: jest.Mock }

const event = JSON.stringify({
    type: 'message.delta',
    conversation_id: 'c',
    seq: 0,
    data: { text: 'hi' }
})

describe('chat socket registry', () => {
    afterEach(() => {
        closeAllSockets()
        jest.clearAllMocks()
    })

    it('delivers an event to every socket of that user only', () => {
        const first = createSocket()
        const second = createSocket()
        const other = createSocket()

        addSocket('u1', first)
        addSocket('u1', second)
        addSocket('u2', other)
        dispatchChatEvent('u1', event)

        expect(first.send).toHaveBeenCalledWith(event)
        expect(second.send).toHaveBeenCalledWith(event)
        expect(other.send).not.toHaveBeenCalled()
    })

    it('subscribes on the first socket and unsubscribes on the last', () => {
        const first = createSocket()
        const second = createSocket()

        addSocket('u1', first)
        addSocket('u1', second)
        expect(subscribeToUser).toHaveBeenCalledTimes(1)

        removeSocket('u1', first)
        expect(unsubscribeFromUser).not.toHaveBeenCalled()

        removeSocket('u1', second)
        expect(unsubscribeFromUser).toHaveBeenCalledWith('u1')
    })

    it('drops a payload that is not a message event', () => {
        const socket = createSocket()

        addSocket('u1', socket)
        dispatchChatEvent('u1', '{"type":"admin.shutdown"}')
        dispatchChatEvent('u1', 'not json')

        expect(socket.send).not.toHaveBeenCalled()
    })

    it('closes the oldest socket past the per-user cap', () => {
        const sockets = Array.from({ length: 6 }, createSocket)

        sockets.forEach((socket) => addSocket('u1', socket))

        expect(sockets[0].close).toHaveBeenCalled()
        expect(sockets[5].close).not.toHaveBeenCalled()
    })
})
