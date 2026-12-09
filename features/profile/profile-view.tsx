'use client'

import { useCallback, useEffect, useState, type FormEvent, type ChangeEvent } from 'react'
import { Camera, ExternalLink, Send, MessageCircle, Music2, AtSign, Link2, X } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/headers'
import { Input, Label, Textarea } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { listMyStudyCommunities, listCommunityMemberProfiles, listMyStudyBonds, inviteStudyBondPartner, acceptStudyBond, leaveStudyBond, subscribeMyStudyBondsRealtime } from '@/features/study/sessions/use-sessions'

type Profile = { id: string; display_name: string; username: string | null; bio: string | null; profile_metadata?: Record<string, unknown> | null; created_at?: string | null }
type SocialLink = { platform: string; url: string }
type BondRow = { id: string; member_low: string; member_high: string; status: 'pending'|'active'|'paused'|'ended'; level: number; xp_total: number; cycle_hours: 48; next_deadline_at: string|null; created_by: string; ended_at: string|null }
type BondPeer = { id: string; display_name: string; username: string|null; avatar_url: string|null }

function detectSocialPlatform(value: string) {
  try {
    const host = new URL(value.startsWith('http¶»§q«^