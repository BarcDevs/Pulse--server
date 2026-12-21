import type { Request, Response } from 'express'

import { ErrorCodes } from '../../constants/errorCodes'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { AuthError } from '../../errors/AuthError'
import { NotFoundError } from '../../errors/NotFoundError'
import { ValidationError } from '../../errors/ValidationError'
import { errorHandler } from '../../middlewares/errorHandler'
import { BODY_PARSE_FAILED_TYPE } from '../../utils/isMalformedJsonBody'
import logger from '../../utils/logger'
import {
    createMockNext,
    createMockRequest,
    createMockResponse
} from '../setup/testSetup'

describe('errorHandler Middleware', () => {
    it(
        'logs the path without the query string, which can hold OAuth codes',
        () => {
            const logSpy = jest.spyOn(logger, 'error')
                .mockImplementation(() => logger)
            const req = {
                ...createMockRequest(),
                method: 'GET',
                path: '/api/v2/auth/google/callback',
                originalUrl: '/api/v2/auth/google/callback?code=secret-code&state=s'
            } as unknown as Request
            const res = createMockResponse() as unknown as Response

            errorHandler(new Error('boom'), req, res, createMockNext())

            const logged = JSON.stringify(logSpy.mock.calls)
            expect(logged).toContain('/api/v2/auth/google/callback')
            expect(logged).not.toContain('secret-code')
            logSpy.mockRestore()
        }
    )

    describe('CustomError handling', () => {
        it(
            'should return serialized AuthError with correct status code',
            () => {
                const error = new AuthError(
                    'Unauthorized access!',
                    ErrorCodes.AUTH_UNAUTHORIZED
                )
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.UNAUTHORIZED
                )
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'Unauthorized access!',
                        error: expect.arrayContaining([
                            expect.objectContaining({
                                statusType: 'Authentication Error',
                                error: 'Unauthorized access!'
                            })
                        ])
                    })
                )
            }
        )

        it(
            'should return serialized ValidationError with correct status code',
            () => {
                const error = new ValidationError(
                    'Invalid email format',
                    ErrorCodes.VALIDATION_GENERIC,
                    'email'
                )
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.BAD_REQUEST
                )
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'Invalid email format',
                        error: expect.arrayContaining([
                            expect.objectContaining({
                                statusType: 'Validation Error',
                                error: 'Invalid email format',
                                property: 'email'
                            })
                        ])
                    })
                )
            }
        )

        it(
            'should return serialized NotFoundError with correct status code',
            () => {
                const error = new NotFoundError(
                    'Post not found!',
                    ErrorCodes.NOT_FOUND,
                    undefined,
                    'Not Found',
                    HttpStatusCodes.NOT_FOUND
                )
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.NOT_FOUND
                )
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'Post not found!'
                    })
                )
            }
        )

        it(
            'should return 401 for unauthorized AuthError',
            () => {
                const error = new AuthError(
                    'Unauthorized!',
                    ErrorCodes.AUTH_UNAUTHORIZED,
                    undefined,
                    'Unauthorized',
                    HttpStatusCodes.UNAUTHORIZED
                )
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.UNAUTHORIZED
                )
            }
        )

        it(
            'should return 409 for conflict AuthError',
            () => {
                const error = new AuthError(
                    'User already exists!',
                    ErrorCodes.AUTH_CONFLICT,
                    'email',
                    'Conflict',
                    HttpStatusCodes.CONFLICT
                )
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.CONFLICT
                )
            }
        )
    })

    describe('Generic Error handling', () => {
        it('should return 500 for generic Error', () => {
            const error = new Error('Something went wrong')
            const req = createMockRequest() as Request
            const res = createMockResponse() as unknown as Response
            const next = createMockNext()

            errorHandler(error, req, res, next)

            expect(res.status).toHaveBeenCalledWith(
                HttpStatusCodes.INTERNAL_SERVER_ERROR
            )
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: 'Something went wrong',
                    error: expect.arrayContaining([
                        expect.objectContaining({
                            statusType: 'Internal Server Error',
                            error: 'Internal server error'
                        })
                    ])
                })
            )
        })

        it('should return 500 for TypeError', () => {
            const error = new TypeError(
                'Cannot read property of undefined'
            )
            const req = createMockRequest() as Request
            const res = createMockResponse() as unknown as Response
            const next = createMockNext()

            errorHandler(error, req, res, next)

            expect(res.status).toHaveBeenCalledWith(
                HttpStatusCodes.INTERNAL_SERVER_ERROR
            )
        })

        it(
            'should return generic error with 500 status',
            () => {
                const error = new Error('Generic error')
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.INTERNAL_SERVER_ERROR
                )
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'Something went wrong'
                    })
                )
            }
        )
    })

    describe('Malformed JSON body', () => {
        const sentinel = 'S3ntinelPassword'
        const rawBody = `{"password":"${sentinel}`

        // Shaped like the body-parser error: the message and body echo the input
        const createParseError = () => Object.assign(
            new SyntaxError(`Unterminated string in ${rawBody}`),
            {
                type: BODY_PARSE_FAILED_TYPE,
                body: rawBody,
                status: HttpStatusCodes.BAD_REQUEST
            }
        )

        afterEach(() => {
            jest.restoreAllMocks()
        })

        it(
            'should return 400 with the validation error body',
            () => {
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response

                errorHandler(createParseError(), req, res, createMockNext())

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.BAD_REQUEST
                )
                expect(res.json).toHaveBeenCalledWith({
                    message: 'Invalid JSON body',
                    error: [
                        expect.objectContaining({
                            statusType: 'Validation Error',
                            code: ErrorCodes.VALIDATION_GENERIC,
                            property: 'body'
                        })
                    ]
                })
            }
        )

        it(
            'should log a warning that does not carry the body text',
            () => {
                const warnSpy = jest.spyOn(logger, 'warn')
                    .mockImplementation(() => logger)
                const errorSpy = jest.spyOn(logger, 'error')
                    .mockImplementation(() => logger)
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response

                errorHandler(createParseError(), req, res, createMockNext())

                expect(warnSpy).toHaveBeenCalledTimes(1)
                expect(errorSpy).not.toHaveBeenCalled()
                expect(JSON.stringify(warnSpy.mock.calls))
                    .not.toContain(sentinel)
            }
        )

        it(
            'should keep 500 for a SyntaxError that is not a parse failure',
            () => {
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response

                errorHandler(
                    new SyntaxError('Unexpected token'),
                    req,
                    res,
                    createMockNext()
                )

                expect(res.status).toHaveBeenCalledWith(
                    HttpStatusCodes.INTERNAL_SERVER_ERROR
                )
            }
        )
    })

    describe('Response format', () => {
        it(
            'should always include message property in response',
            () => {
                const error = new Error('Test error')
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'Something went wrong'
                    })
                )
            }
        )

        it(
            'should include error property in response',
            () => {
                const error = new Error('Test error')
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                const next = createMockNext()

                errorHandler(error, req, res, next)

                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        error: expect.anything()
                    })
                )
            }
        )
    })
})
