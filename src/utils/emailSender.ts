import nodemailer from 'nodemailer'

import { emailConfig } from '../../config'
import {
    EMAIL_LOGO_CID,
    EMAIL_LOGO_PATH
} from '../constants/emailLogo'
import type { EmailAttachment } from '../types/emailAttachment'

import logger from './logger'

const transporter = nodemailer.createTransport({
    host: emailConfig.host,
    port: emailConfig.port,
    secure: emailConfig.secure,
    auth: {
        user: emailConfig.emailUser!,
        pass: emailConfig.emailPass!
    }
})

export const sendEmail = async (
    email: string,
    subject: string,
    text: string,
    html?: string,
    replyTo?: string,
    attachments: EmailAttachment[] = []
): Promise<void> => {
    const logoAttachments = html?.includes(`cid:${EMAIL_LOGO_CID}`)
        ? [{
            filename: 'pulse-logo.png',
            path: EMAIL_LOGO_PATH,
            cid: EMAIL_LOGO_CID
        }]
        : []
    const allAttachments = [...logoAttachments, ...attachments]
    const mailOptions = {
        from: emailConfig.emailFrom,
        to: email,
        subject,
        text,
        ...(html && { html }),
        ...(allAttachments.length > 0 && { attachments: allAttachments }),
        ...(replyTo && { replyTo })
    }

    try {
        const info =
            await transporter.sendMail(mailOptions)
        logger.info(`Email sent: ${info.response}`)
    } catch (error) {
        const user = emailConfig.emailUser ?? ''
        logger.error('Failed to send email', {
            to: email,
            subject,
            smtpUser: `${user.slice(0, 4)}****`,
            smtpHost: emailConfig.host,
            smtpPort: emailConfig.port,
            error: error instanceof Error
                ? {
                    ...error,
                    message: error.message,
                    name: error.name
                }
                : String(error)
        })
        throw new Error(
            'Failed to send email. Please try again later.',
            { cause: error }
        )
    }
}

export const verifyEmailTransport = async (): Promise<void> => {
    try {
        await transporter.verify()
        logger.info(`Email transport ready (${emailConfig.host}:${emailConfig.port})`)
    } catch (error) {
        logger.error('Email transport verification failed', {
            smtpHost: emailConfig.host,
            smtpPort: emailConfig.port,
            error: error instanceof Error
                ? error.message
                : String(error)
        })
    }
}
