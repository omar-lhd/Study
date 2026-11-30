import {
  BookMarked,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Flag,
  GraduationCap,
  Languages,
  Palette,
  type LucideIcon,
} from 'lucide-react'
import type { MessageKey } from '@/i18n/config'

export interface SectionDef {
  slug: string
  icon: LucideIcon
  titleKey: MessageKey
  descriptionKey: MessageKey
  /** True only when the route provides persisted, user-facing behaviour. */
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

/**
 * Community destinations without a complete backend-backed workflow are intentionally
 * not exposed. Member discovery and conversations remain available through Chats.
 */
export const COMMUNITY_SECTIONS: SectionDef[] = []

/** Only language and appearance currently have persisted, app-wide effects. */
export const SETTINGS_SECTIONS: SectionDef[] = [
  { slug: 'language', icon: Languages, titleKey: 'settings.language', descriptionKey: 'settings.language.description', implemented: true },
  { slug: 'appearance', icon: Palette, titleKey: 'settings.appearance', descriptionKey: 'settings.appearance.description', implemented: true },
]

/** Identity editing is provided on the profile overview; no placeholder subroutes are exposed. */
export const PROFILE_SECTIONS: SectionDef[] = []
