import type { AiModelChatStatus } from '../constants/aiModel'
import type { ProviderType } from '../services/aiProviders/ProviderFactory'

export type ModelRef = {
    provider: string
    model: string
}

export type CheckInModelRef = ModelRef & {
    provider: ProviderType
}

export type ChatModelInfo = {
    primary: ModelRef
    fallback: ModelRef | null
}

type ChatModelStatus =
    typeof AiModelChatStatus[keyof typeof AiModelChatStatus]

export type AiModelsResponse = {
    checkIn: {
        chain: CheckInModelRef[]
    }
    chat:
        | ({ status: typeof AiModelChatStatus.OK } & ChatModelInfo)
        | { status: Exclude<ChatModelStatus, typeof AiModelChatStatus.OK> }
}
