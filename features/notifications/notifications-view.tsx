'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Award, Bell, BellRing, CalendarClock, ExternalLink, Swords, Target } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/headers'
import { EmptyState, ErrorState } from '@/components/ui/states'
import { usePreferences, useT } from '@/components/providers/preferences-provider'
import { cn } from '@/lib/utils'
import { isFocusModeActive, playNotificationTone, readLocalAppSettings, shouldShowDesktopNotifications, writeLocalAppSettings } from '@/lib/preferences/local-settings'
import {
  getMySessionNotificationPreferences,listMyInAppNotifications,markMyNotificationRead,markAllMyNotificationsRead,subscribeMyNotificationsRealtime,
  saveMySessionNotificationPreferences,type InAppNotification,type SessionNotificationPreferences
} from './use-notifications'


function payloadText(notification:InAppNotification,key:string,fallback:string){
 const value=notification.payload[key]
 return typeof value==='string'&&value.trim()?value:fallback
}

export function NotificationsView(){
 const t=useT()
 const {locale}=usePreferences()
 const ar=locale==='ar'
 const router=useRouter()
 const [notifications,setNotifications]=useState<InAppNotification[]>([])
 const [preferences,setPreferences]=useState<SessionNotificationPreferences|null>(null)
 const [tab,setTab]=useState<'inbox'|'preferences'>('inbox')
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [permission,setPermission]=useState<NotificationPermission>('default')
 const knownIds=useRef<Set<string>>(new Set())
 const firstLoad=useRef(true)

 const refresh=useCallback(async(showLoading=false)=>{
  if(showLoading)setLoading(true)
  try{
   const [rows,prefs]=await Promise.all([listMyInAppNotifications(),getMySessionNotificationPreferences()])
   if(!firstLoad.current){
    const newRows=rows.filter(row=>!knownIds.current.has(row.id))
    if(newRows.length>0&&document.visibilityState==='visible'&&!isFocusModeActive())playNotificationTone()
    if(document.visibilityState==='hidden'&&typeof Notification!=='undefined'&&Notification.permission==='granted'&&shouldShowDesktopNotifications()){
     for(const row of newRows){
      const isSessionStart=row.notification_type==='study_session_started'||row.notification_type==='study_session_created'
      const isSessionInvite=row.notification_type==='study_session_invitation'
      if(!(isSessionStart&&prefs.notify_session_starts)&&!(isSessionInvite&&prefs.notify_session_invites))continue
      const title=payloadText(row,'title',ar?'جلسة مذاكرة':'Study session')
      const message=payloadText(row,'message',ar?'لديك تحديث جديد':'You have an update')
      const notification=new Notification(title,{body:message,tag:row.id})
      notification.onclick=()=>{
       window.focus()
       const sessionId=row.payload.session_id
       if(typeof sessionId==='string')router.push('/study/session?id='+encodeURIComponent(sessionId))
       notification.close()
      }
     }
    }
   }
   knownIds.current=new Set(rows.map(row=>row.id))
   firstLoad.current=false
   setNotifications(rows)
   setPreferences(prefs)
   setError('')
  }catch{
   setError(ar?'تعذر تحميل الإشعارات. تحقق من الاتصال وحاول مرة أخرى.':'Could not load notifications. Check your connection and retry.')
  }
  finally{setLoading(false)}
 },[router,ar])

 useEffect(()=>{
  const permissionTimer=window.setTimeout(()=>{
   if(typeof Notification!=='undefined')setPermission(Notification.permission)
  },0)
  const initialRefresh=window.setTimeout(()=>void refresh(true),0)
  const timer=window.setInterval(()=>void refresh(),20000)
  const unsubscribeRealtime=subscribeMyNotificationsRealtime(()=>void refresh())
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh()}
  window.addEventListener('focus',onVisible)
  document.addEventListener('visibilitychange',onVisible)
  return()=>{window.clearTimeout(permissionTimer);window.clearTimeout(initialRefresh);window.clearInterval(timer);unsubscribeRealtime();window.removeEventListener('focus',onVisible);document.removeEventListener('visibilitychange',onVisible)}
 },[refresh])

 const updatePreference=async(key:'notify_session_starts'|'notify_session_invites',value:boolean)=>{
  if(!preferences)return
  const next={...preferences,[key]:value}
  setPreferences(next)
  try{await saveMySessionNotificationPreferences({notify_session_starts:next.notify_session_starts,notify_session_invites:next.notify_session_invites})}
  catch{setPreferences(preferences)}
 }
 const requestBrowserPermission=async()=>{
  if(typeof Notification==='undefined')return
  const result=await Notification.requestPermission()
  setPermission(result)
  if(result==='granted'){
   const current=readLocalAppSettings()
   writeLocalAppSettings({...current,device:{...current.device,desktopNotifications:true}})
  }
 }
 const openNotification=async(notification:InAppNotification)=>{
  if(!notification.read_at){
   setNotifications(rows=>rows.map(row=>row.id===notification.id?{...row,read_at:new Date().toISOString()}:row))
   void markMyNotificationRead(notification.id).catch(()=>{})
  }
  const sessionId=notification.payload.session_id
  const conversationId=notification.payload.conversation_id
  const storyId=notification.payload.story_id
  const challengeId=notification.payload.challenge_id
  const goalId=notification.payload.goal_id
  if(typeof sessionId==='string') router.push('/study/session?id='+encodeURIComponent(sessionId))
  else if(typeof conversationId==='string') router.push('/chats?conversationId='+encodeURIComponent(conversationId))
  else if(typeof storyId==='string') router.push('/chats?storyId='+encodeURIComponent(storyId))
  else if(typeof challengeId==='string') router.push('/community/challenges?challengeId='+encodeURIComponent(challengeId))
  else if(typeof goalId==='string') router.push('/planner/goals?goalId='+encodeURIComponent(goalId))
  else if(notification.notification_type==='study_progress_earned') router.push('/profile')
 }

 const unread=notifications.filter(row=>!row.read_at).length
 const markAllRead=async()=>{
  const readAt=new Date().toISOString()
  setNotifications(rows=>rows.map(row=>row.read_at?row:{...row,read_at:readAt}))
  try{await markAllMyNotificationsRead()}catch{void refresh()}
 }
 return <div className="mx-auto max-w-3xl space-y-4">
  <PageHeader title={t('notifications.title')} description={t('notifications.description')}/>
  {tab==='inbox'&&unread>0?<div className="flex justify-end"><Button size="sm" variant="outline" onClick={()=>void markAllRead()}>{ar?'تحديد الكل كمقروء':'Mark all as read'}</Button></div>:null}
  <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-1">
   <button type="button" onClick={()=>setTab('inbox')} className={tab==='inbox'?'rounded-lg bg-primary/15 px-3 py-2 text-sm font-semibold text-primary':'rounded-lg px-3 py-2 text-sm text-muted-foreground'}>{t('notifications.tab.inbox')} {unread>0?<Badge className="ms-1">{unread}</Badge>:null}</button>
   <button type="button" onClick={()=>setTab('preferences')} className={tab==='preferences'?'rounded-lg bg-primary/15 px-3 py-2 text-sm font-semibold text-primary':'rounded-lg px-3 py-2 text-sm text-muted-foreground'}>{t('notifications.tab.preferences')}</button>
  </div>
  {tab==='inbox'?<div className="space-y-2">
   {error&&notifications.length===0?<Card><ErrorState icon={<Bell/>} title={ar?'تعذر تحميل الإشعارات':'Notifications could not be loaded'} description={error} action={<Button size="sm" variant="outline" onClick={()=>void refresh(true)}>{ar?'إعادة المحاولة':'Retry'}</Button>}/></Card>:null}
   {error&&notifications.length>0?<div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/5 p-3 text-xs text-danger"><span>{error}</span><Button size="sm" variant="outline" onClick={()=>void refresh(true)}>{ar?'إعادة المحاولة':'Retry'}</Button></div>:null}
   {loading&&notifications.length===0?<Card><p className="text-sm text-muted-foreground">{ar?'جاري تحميل الإشعارات...':'Loading notifications...'}</p></Card>:null}
   {!loading&&notifications.length===0?<Card><EmptyState icon={<Bell/>} title={t('notifications.inbox.empty')}/></Card>:null}
   {notifications.map(notification=>{
    const isSession=notification.notification_type==='study_session_started'||notification.notification_type==='study_session_created'||notification.notification_type==='study_session_invitation'
    const isChallenge=notification.notification_type==='study_challenge_completed'
    const isGoal=notification.notification_type==='study_goal_completed'
    const isProgress=notification.notification_type==='study_progress_earned'
    const title=payloadText(notification,'title',isChallenge?(ar?'اكتمل التحدي':'Challenge completed'):isGoal?(ar?'اكتمل هدفك الدراسي':'Study goal completed'):isProgress?(ar?'تقدم دراسي جديد':'Study progress earned'):notification.notification_type==='study_session_started'?(ar?'جلسة مذاكرة نشطة':'Study session started'):notification.notification_type==='study_session_created'?(ar?'جلسة مذاكرة مجدولة':'Study session scheduled'):notification.notification_type==='study_session_invitation'?(ar?'دعوة لجلسة مذاكرة':'Study session invitation'):notification.notification_type==='private_message'?(ar?'رسالة خاصة جديدة':'New private message'):notification.notification_type==='group_message'?(ar?'رسالة جديدة في مجموعة':'New group message'):(ar?'تفاعل جديد على قصتك':'New reaction to your story'))
    const points=notification.payload.points
    const progressMessage=isProgress&&typeof points==='number'?(ar?'حصلت على '+points+' نقطة':'You earned '+points+' points'):isChallenge?(ar?'أكملت هدف التحدي. أحسنت!':'You reached the challenge goal. Well done!'):isGoal?(ar?'أكملت هدفك الدراسي. أحسنت!':'You completed your study goal. Well done!'):(ar?'لديك إشعار جديد':'You have a new notification')
    const message=payloadText(notification,'message',progressMessage)
    return <Card key={notification.id} className={cn('p-0',!notification.read_at?'border-primary/25 bg-primary/[0.035]':'')}>
     <button type="button" onClick={()=>void openNotification(notification)} className="flex w-full items-start gap-3 p-3 text-start">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">{isSession?<CalendarClock className="size-5"/>:isChallenge?<Swords className="size-5"/>:isGoal?<Target className="size-5"/>:isProgress?<Award className="size-5"/>:<BellRing className="size-5"/>}</span>
      <span className="min-w-0 flex-1"><span className="flex items-center gap-2 text-sm font-semibold">{title}{!notification.read_at?<span className="size-2 rounded-full bg-primary"/>:null}</span><span className="mt-1 block text-xs text-muted-foreground">{message}</span><span className="mt-2 block text-[10px] text-muted-foreground">{new Date(notification.created_at).toLocaleString(ar ? 'ar-EG' : 'en-US')}</span></span>
      {isSession?<ExternalLink className="size-4 shrink-0 text-muted-foreground"/>:null}
     </button>
    </Card>
   })}
  </div>:<div className="space-y-3">
   <Card className="space-y-3">
    <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold">{ar ? 'جلسات المذاكرة' : 'Study sessions'}</p><p className="text-xs text-muted-foreground">{ar ? 'تحكم في إشعارات الجلسات والدعوات.' : 'Control notifications for session starts and invitations.'}</p></div>{permission==='granted'?<Badge>{ar?'مفعّلة':'Enabled'}</Badge>:<Button size="sm" variant="outline" onClick={()=>void requestBrowserPermission()}>{permission==='denied'?(ar?'الإعدادات محظورة':'Blocked in browser settings'):(ar?'تفعيل إشعارات الجهاز':'Enable device notifications')}</Button>}</div>
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><span><span className="block text-sm font-medium">{ar?'الجلسات التي تبدأ الآن':'Sessions starting now'}</span><span className="block text-xs text-muted-foreground">{ar?'تنبيه عند بدء جلسة في مجتمعك.':'Notify me when a session starts in my community.'}</span></span><input type="checkbox" checked={preferences?.notify_session_starts??true} onChange={e=>void updatePreference('notify_session_starts',e.target.checked)} className="size-5 accent-primary"/></label>
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><span><span className="block text-sm font-medium">{ar?'دعوات الجلسات':'Session invitations'}</span><span className="block text-xs text-muted-foreground">{ar?'تنبيه عند دعوتك لجلسة مذاكرة.':'Notify me when someone invites me to a study session.'}</span></span><input type="checkbox" checked={preferences?.notify_session_invites??true} onChange={e=>void updatePreference('notify_session_invites',e.target.checked)} className="size-5 accent-primary"/></label>
    <p className="text-xs text-muted-foreground">{ar?'إشعارات الجهاز تظهر عندما تسمح بها المتصفح. إشعارات الجلسات محفوظة أيضًا في صندوق الوارد داخل التطبيق.':'Browser notifications require your permission. Session notifications are also saved in your in-app inbox.'}</p>
   </Card>
   
  </div>}
 </div>
}
