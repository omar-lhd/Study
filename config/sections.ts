import {
  BellRing, BookMarked, BookOpen, CalendarCheck, CalendarClock, CalendarDays,
  Camera, Flag, GraduationCap, HandHelping, Languages, Lock, Moon, Palette,
  Smartphone, Swords, UserCog, UserRoundCheck, Users, Volume2, ShieldCheck, type LucideIcon,
} from 'lucide-react'
import type { MessageKey } from '@/i18n/config'

export interface SectionDef {
  slug: string
  icon: LucideIcon
  titleKey: MessageKey
  descriptionKey: MessageKey
  implemented?: boolean
}

export const PLANNER_SECTIONS: SectionDef[] = [
  { slug: 'subjects', icon: GraduationCap, titleKey: 'planner.subjects', descriptionKey: 'planner.subjects.description' },
  { slug: 'lessons', icon: BookOpen, titleKey: 'planner.lessons', descriptionKey: 'planner.lessons.description' },
  { slug: 'tasks', icon: CalendarCheck, titleKey: 'planner.tasks', descriptionKey: 'planner.tasks.description' },
  { slug: 'exams', icon: Flag, titleKey: 'planner.exams', descriptionKey: 'planner.exams.description' },
  { slug: 'schedule', icon: CalendarClock, titleKey: 'planner.schedule', descriptionKey: 'planner.schedule.description' },
  { slug: 'calendar', icon: CalendarDays, titleKey: 'planner.calendar', descriptionKey: 'planner.calendar.description' },
  { slug: 'goals', icon: BookMarked, titleKey: 'planner.goals', descriptionKey: 'planner.goals.description', implemented: true },
]

export const COMMUNITY_SECTIONS: SectionDef[] = [
  { slug: 'friends', icon: UserRoundCheck, titleKey: 'community.friends', descriptionKey: 'community.friends.description' },
  { slug: 'stories', icon: Camera, titleKey: 'community.stories', descriptionKey: 'community.stories.description' },
  { slug: 'activity', icon: Users, titleKey: 'community.activity', descriptionKey: 'community.activity.description' },
  { slug: 'challenges', icon: Swords, titleKey: 'community.challenges', descriptionKey: 'community.challenges.description' },
  { slug: 'help', icon: HandHelping, titleKey: 'community.help', descriptionKey: 'community.help.description' },
]

export const SETTINGS_SECTIONS: SectionDef[] = [
  { slug: 'language', icon: Languages, titleKey: 'settings.language', descriptionKey: 'settings.language.description', implemented: true },
  { slug: 'appearance', icon: Palette, titleKey: 'settings.appearance', descriptionKey: 'settings.appearance.description', implemented: true },
  { slug: 'account', icon: UserCog, titleKey: 'settings.account', descriptionKey: 'settings.account.description', implemented: true },
  { slug: 'privacy', icon: Lock, titleKey: 'settings.privacy', descriptionKey: 'settings.privacy.description', implemented: true },
  { slug: 'notifications', icon: BellRing, titleKey: 'settings.notifications', descriptionKey: 'settings.notifications.description', implemented: true },
  { slug: 'permissions', icon: ShieldCheck, titleKey: 'settings.permissions', descriptionKey: 'settings.permissions.description', implemented: true },
  { slug: 'sound', icon: Volume2, titleKey: 'settings.sound', descriptionKey: 'settings.sound.description', implemented: true },
  { slug: 'devices', icon: Smartphone, titleKey: 'settings.devices', descriptionKey: 'settings.devices.description', implemented: true },
  { slug: 'focus', icon: Moon, titleKey: 'settings.focus', descriptionKey: 'settings.focus.description', implemented: true },
  { slug: 'groups', icon: Users, titleKey: 'settings.groups', descriptionKey: 'settings.groups.description', implemented: true },
]

export const PROFILE_SECTIONS: SectionDef[] = []
