'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Activity, ArrowUpRight, BookOpen, CalendarDays, CheckCircle2, Clock3, GraduationCap, ListChecks, Target, Timer, Users, type LucideIcon } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, LoadingState } from '@/components/ui/states'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cn } from '@/lib/utils'
import { APP_TIME_ZONE } from '@/config/app'
import { loadAcademicGoals, loadPlanner, type AcademicGoal, type PlannerItem, type AcademicSubject } from '@/lib/planner/service'
import { elapsedMs } from '@/lib/sessions/logic'
import { useSessions } from '@/features/study/sessions/use-sessions'
import { listMySharedSessions } from '@/features/study/sessions/use-sessions'

type SharedRow = { id: string; title: string; status: string; starts_at: string | null }

function dayKey(date: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function startOfWeekKey(date: Date) {
  const key = dayKey(date)
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day, 12))
  utc.setUTCDate(utc.getUTCDate() - ((utc.getUTCDay() + 1) % 7))
  return utc.toISOString().slice(0, 10)
}

function formatMinutes(millis¶»§q«^v·bŸfbŸb¨ƒbŸffbÏb³fb¤ƒff(ƒfb»bßbßf¸œ€è€Q…Í­Ì°±•ÍÍ½¹Ì…¹•á…µÌÍ…Ù•¥¸å½ÕÈÁ±…¹¹•È¸ôğ½Àøğ½‘¥Øø(€€€€€€€€€€ñ1¥¹¬¡É•˜ôˆ½Á±…¹¹•È½…±•¹‘…Èˆ±…ÍÍ9…µ”õí‰ÕÑÑ½¹Y…É¥…¹ÑÌ¡ìÍ¥é”è€‰Í´ˆ°Ù…É¥…¹Ğè€‰¡½ÍĞˆô¥ôùí…È€ü€ŸbŸfb«ff#f+fœ€è€…±•¹‘…Èô€ñÉÉ½İUÁI¥¡Ğ±…ÍÍ9…µ”ô‰Í¥é”´Ğˆ€¼øğ½1¥¹¬ø(€€€€€€€€ğ½‘¥Øø(€€€€€€€íÁ±…¹¹•ÉU¹…Ù…¥±…‰±”€ü€ñµÁÑåMÑ…Ñ”¥½¸õìñÑ¥Ù¥Ñä€¼ùôÑ¥Ñ±”õí…È€ü€ŸbŸffb»bßbÜƒbëf+bÄƒfb«bŸb´ƒb·bŸff+f/bœœ€è€A±…¹¹•È¥ÌÑ•µÁ½É…É¥±äÕ¹…Ù…¥±…‰±”ô‘•ÍÉ¥ÁÑ¥½¸õí…È€ü€Ÿb«bçbÃbÄƒb«b·ff+fƒb£f+bŸfbŸb«fƒbŸfb¿bÇbŸbÏf+b¤¸ƒb³bÇfGb ƒfb«b´ƒbŸffb»bßbÜƒfbÇb¤ƒbb»bÇf$¸œ€è€e½ÕÈ……‘•µ¥Œ‘…Ñ„½Õ±¹½Ğ‰”±½…‘•¸=Á•¸Ñ¡”Á±…¹¹•ÈÑ¼É•ÑÉä¸ô…Ñ¥½¸õìñ1¥¹¬¡É•˜ôˆ½Á±…¹¹•Èˆ±…ÍÍ9…µ”õí‰ÕÑÑ½¹Y…É¥…¹ÑÌ¡ìÙ…É¥…¹Ğè€‰½ÕÑ±¥¹”ˆô¥ôùí…È€ü€Ÿfb«b´ƒbŸffb»bßbÜœ€è€=Á•¸Á±…¹¹•Èôğ½1¥¹¬ùô€¼ø€èÉ••¹Ñ%Ñ•µÌ¹±•¹Ñ €ü€ñÕ°±…ÍÍ9…µ”ô‰‘¥Ù¥‘”µä‘¥Ù¥‘”µ‰½É‘•ÈˆùíÉ••¹Ñ%Ñ•µÌ¹µ…À¡¥Ñ•´€ôø€ñ±¤­•äõí¥Ñ•´¹¥‘ô±…ÍÍ9…µ”ô‰™±•à¥Ñ•µÌµÍÑ…ÉĞ…À´ÌÁä´Ìˆø(€€€€€€€€€€ñÍÁ…¸±…ÍÍ9…µ”ô‰µĞ´ÈÍ¥é”´ÈÍ¡É¥¹¬´ÀÉ½Õ¹‘•µ™Õ±°ˆÍÑå±”õíì‰…­É½Õ¹‘½±½Èè¥Ñ•´¹ÍÕ‰©•Ğü¹½±½È€üü€Ù…È ´µ½±½ÈµÁÉ¥µ…Éä¤œõô€¼ø(€€€€€€€€€€ñ‘¥Ø±…ÍÍ9…µ”ô‰µ¥¸µÜ´À™±•à´ÄˆøñÀ±…ÍÍ9…µ”ô‰ÑÉÕ¹…Ñ”Ñ•áĞµÍ´™½¹Ğµµ•‘¥Õ´ˆùí¥Ñ•´¹Ñ¥Ñ±•ôğ½ÀøñÀ±…ÍÍ9…µ”ô‰Ñ•áĞµáÌÑ•áĞµµÕÑ•µ™½É•É½Õ¹ˆùí¥Ñ•´¹ÍÕ‰©•Ğü¹Ñ¥Ñ±”€üü€¡…È€ü€Ÿb£b¿f#fƒfbŸb¿b¤œ€è€9¼ÍÕ‰©•Ğœ¥ôƒ
Üí¥Ñ•µQåÁ•1…‰•°¡¥Ñ•´¹¥Ñ•µ}ÑåÁ”°…È¥ôğ½Àøğ½‘¥Øø(€€€€€€€€€€ñÑ¥µ”±…ÍÍ9…µ”ô‰Í¡É¥¹¬´ÀÑ•áĞµáÌÑ•áĞµµÕÑ•µ™½É•É½Õ¹ˆ‘…Ñ•Q¥µ”õí¥Ñ•´¹‘Õ•}…Ğ€üüÕ¹‘•™¥¹•‘ôùí¥Ñ•´¹‘Õ•}…Ğ€ü¹•Ü%¹Ñ°¹…Ñ•Q¥µ•½Éµ…Ğ¡…È€ü€…Èµœ€è€•¸¶ÚîÆ­y×G&ç6ÆFR×’ÓãR†÷fW#¦&÷&FW"×&–Ö'’ó3†÷fW#§6†F÷r×æVÂ6Ó§ÓB#à¢ÄÆ–æ²‡&Vc×¶‡&VgÒ6Æ74æÖSÒ&w&÷WfÆW‚Ö–â×rÓ—FV×2Ö6VçFW"vÓ"6Ó¦vÓ2#à¢Ä–6öåF–ÆR–6öã×´–6öçÒ6—¦SÒ'6Ò"óà¢Ç7â6Æ74æÖSÒ&Ö–â×rÓfÆW‚Ó#à¢Ç7â6Æ74æÖSÒ&&Æö6²'&V²×v÷&G2FW‡BÕ²ãw&VÕÒÆVF–ær×6çVrFW‡BÖ×WFVBÖf÷&Vw&÷VæB6Ó§FW‡B×‡2#ç¶Æ&VÇÓÂ÷7ãà¢Ç7â6Æ74æÖSÒ&×BÓ&Æö6²'&V²×v÷&G2FW‡B×†ÂföçB×6VÖ–&öÆBÆVF–ær×F–v‡BF'VÆ"ÖçV×26Ó§FW‡BÓ'†Â#ç·fÇVWÓÂ÷7ãà¢Â÷7ãà¢Ä'&÷uW&–v‡B6Æ74æÖSÒ'6—¦RÓ2ãR6‡&–æ²ÓFW‡BÖ×WFVBÖf÷&Vw&÷VæBG&ç6—F–öâ×G&ç6f÷&ÒGW&F–öâÓ#w&÷WÖ†÷fW#¢×G&ç6ÆFR×’ÓãRw&÷WÖ†÷fW#§G&ç6ÆFR×‚ÓãR6Ó§6—¦RÓB"óà¢ÂôÆ–æ³à¢Âô6&Cà¢§Ğ ¦gVæ7F–öâÖ–æ”ÖWG&–2‡²–6öã¢–6öâÂÆ&VÂÂfÇVRÓ¢²–6öã¢ÇV6–FT–6öã²Æ&VÃ¢7G&–æs²fÇVS¢çVÖ&W"Ò’°¢&WGW&â€¢Ä6&Bf&–çCÒ'æVÂ"6Æ74æÖSÒ&fÆW‚—FV×2Ö6VçFW"vÓ2G&ç6—F–öâÖ6öÆ÷'2GW&F–öâÓ#†÷fW#¦&÷&FW"×&–Ö'’ó#R#à¢Ä–6öåF–ÆR–6öã×´–6öçÒ6—¦SÒ'6Ò"óà¢ÆF—cãÇ6Æ74æÖSÒ'FW‡B×†ÂföçB×6VÖ–&öÆBF'VÆ"ÖçV×2#ç·fÇVWÓÂ÷ãÇ6Æ74æÖSÒ'FW‡B×‡2FW‡BÖ×WFVBÖf÷&Vw&÷VæB#ç¶Æ&VÇÓÂ÷ãÂöF—cà¢Âô6&Cà¢§Ğ  ¦gVæ7F–öâvVV¶Ç•7GVG”6†'B‡²6W76–öç2Âæ÷rÂ"Ó¢²6W76–öç3¢–×÷'B‚töÆ–"÷6W76–öç2÷G—W2r’å7GVG•6W76–öåµÓ²æ÷s¢çVÖ&W#²#¢&ööÆVâÒ’°¢6öç7BF—2Ò'&’æg&öÒ‡²ÆVæwFƒ¢rÒÂ…òÂ–æFW‚’Óâ°¢6öç7BFFRÒæWrFFR†æ÷r¢FFRç6WD†÷W'2ƒ"ÂÂÂ¢FFRç6WDFFR†FFRævWDFFR‚’Ò‚†FFRævWDF’‚’²’Rr’²–æFW‚¢6öç7B¶W’ÒF”¶W’†FFR¢;kºwµç