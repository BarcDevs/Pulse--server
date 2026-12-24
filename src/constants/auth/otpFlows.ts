import {
    MAX_CONFIRM_EMAIL_ATTEMPTS,
    MAX_DELETE_ACCOUNT_ATTEMPTS,
    MAX_EMAIL_CHANGE_ATTEMPTS,
    MAX_RESET_PASSWORD_ATTEMPTS
} from './authRules'

// The User columns behind each one-time code. `cleared` removes the code and
// everything that only means something while it is pending
export const otpFlows = {
    resetPassword: {
        code: 'resetPasswordOTP',
        expiration: 'resetPasswordExpiration',
        attempts: 'resetPasswordAttempts',
        maxAttempts: MAX_RESET_PASSWORD_ATTEMPTS,
        cleared: {
            resetPasswordOTP: null,
            resetPasswordExpiration: null,
            resetPasswordAttempts: 0
        }
    },
    confirmEmail: {
        code: 'confirmEmailOTP',
        expiration: 'confirmEmailExpiration',
        attempts: 'confirmEmailAttempts',
        maxAttempts: MAX_CONFIRM_EMAIL_ATTEMPTS,
        cleared: {
            confirmEmailOTP: null,
            confirmEmailExpiration: null,
            confirmEmailAttempts: 0
        }
    },
    emailChange: {
        code: 'emailChangeOTP',
        expiration: 'emailChangeExpiration',
        attempts: 'emailChangeAttempts',
        maxAttempts: MAX_EMAIL_CHANGE_ATTEMPTS,
        cleared: {
            pendingEmail: null,
            emailChangeOTP: null,
            emailChangeExpiration: null,
            emailChangeAttempts: 0
        }
    },
    deleteAccount: {
        code: 'deleteAccountOTP',
        expiration: 'deleteAccountExpiration',
        attempts: 'deleteAccountAttempts',
        maxAttempts: MAX_DELETE_ACCOUNT_ATTEMPTS,
        cleared: {
            deleteAccountOTP: null,
            deleteAccountExpiration: null,
            deleteAccountAttempts: 0
        }
    }
} as const

export type OtpFlow = typeof otpFlows[keyof typeof otpFlows]
