import type {
    ProfileTheme,
    ProfileVisibility
} from '../../prisma/generated/prisma/enums'
import { toPublicPost, toPublicReply } from '../lib/forumVisibility'
import { ensureProfileExists } from '../lib/profileHelpers'
import * as forumModel from '../models/forumModel'
import * as profileModel from '../models/profileModel'
import type { PostType } from '../types/data/PostType'
import type { ReplyType } from '../types/data/ReplyType'

type UpdateProfileData = {
    image?: string | null
    bio?: string | null
    location?: string | null
    timezone?: string
    theme?: ProfileTheme
    language?: string
    dailyReminder?: boolean
    communityAlerts?: boolean
    profileVisibility?: ProfileVisibility
    shareNotesWithAI?: boolean
    aiNotesPromptDismissed?: boolean
    dateOfBirth?: string
    recoveryType?: string
    careProvider?: string
    healthInterests?: string[]
    activityPreferences?: string[]
}

// Liked and saved items were written by others too
const toPublicInteractions = (
    interactions: Awaited<ReturnType<typeof forumModel.getProfileInteractions>>,
    viewerProfileId: string
) => {
    if (!('likedReplies' in interactions)) return interactions

    const {
        likedPosts,
        likedReplies,
        savedPosts
    } = interactions

    return {
        likedPosts: likedPosts?.map((post) =>
            toPublicPost(post as unknown as PostType, viewerProfileId)),
        likedReplies: likedReplies?.map((reply) =>
            toPublicReply(reply as unknown as ReplyType, viewerProfileId)),
        savedPosts: savedPosts?.map((post) =>
            toPublicPost(post as unknown as PostType, viewerProfileId))
    }
}

// region Profile CRUD
export const getProfile = async (
    userId: string,
    includePosts = false
) => {
    const profile = await ensureProfileExists(userId)
    const interactions = await forumModel
        .getProfileInteractions(profile.id, includePosts)
    return { ...profile, ...toPublicInteractions(interactions, profile.id) }
}

export const updateProfile = async (
    userId: string,
    data: UpdateProfileData
) => {
    const { dateOfBirth, ...rest } = data
    return profileModel.updateProfile(userId, {
        ...rest,
        ...(dateOfBirth !== undefined && { dateOfBirth: new Date(dateOfBirth) })
    })
}
// endregion

// region Available Options
export const getAvailableHealthInterests = () =>
    profileModel.getAvailableHealthInterests()

export const getAvailableActivityPreferences = () =>
    profileModel.getAvailableActivityPreferences()
// endregion