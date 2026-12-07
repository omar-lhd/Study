'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, BookOpen, Check, ChevronDown, Headphones, Grid3X3, History as HistoryIcon, LogOut, MessageCircle, MicOff, MoreHorizontal, Pause, Play, Plus, Send, Target, Timer, Users, Volume2, FileText, VolumeX, Mic, X, Coffee, Toilet, MessagesSquare, ImagePlus, Pencil, BellRing } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/field'
import { useT } from '@/components/providers/preferences-provider'
import type { MessageKey } from '@/i18n/messages/ar'
import { cn } from '@/lib/utils'
import {
 getSharedStudySessionSnapshot,joinSharedStudySession,leaveSharedStudySession,heartbeatSharedStudySession,sendSharedSessionImage,getSharedSessionImageUrl,
 setSharedStudySessionState,requestSharedPause,voteSharedPause,requestSharedSpeakerSeat,respondSharedSpeakerSeat,
 respondSharedSessionInvitation,listMyPendingSharedSessionInvitations,listSharedSessionParticipants,
 listSharedSessionGoals,addSharedSessionGoal,updateSharedSessionGoal,listSharedSessionChat,sendSharedSessionChat,listSharedSessionNotes,addSharedSessionNote,listSharedSessionFiles,uploadSharedSessionFile,getSharedSessionFileUrl,
 listSharedSessionSeatRequests,getSharedSessionSeatAssignments,addSharedSpeakerSeat,releaseSharedSpeakerSeat,listSharedSessionEvents,listSharedSessionPauseRequests,listSharedSessionTimeChangeRequests,proposeSharedSessionTimeChange,voteSharedSessionTimeChange,subscribeSharedSessionRealtime,setMyFocusMode,setMySessionPersonalStatus,completeExpiredSharedStudySession,requestSharedSessionResume,completeSharedSessionResume,cleanupSharedSessionPresence,expireSharedSessionVotes,getCloudCurrentUser,useNow,useSessionFormatters,
 type SharedSessionSnapshot,type LiveSessionParticipant,type LiveSessionGoal,type SessionEvent,type PersonalSessionStatus,type SessionPauseRequest,type SessionTimeChangeRequest
} from './use-sessions'
import { AgoraAudio } from './agora-audio'
import { SessionWhiteboard } from './session-whiteboard'
import { PrayerTimesPanel } from './prayer-times-panel'

function sessionFileName(file:File){
 const clean=file.name.normalize('NFKC').replace(/[^\p{L}\p{N}._ -]/gu,'_').trim().slice(0,120)
 return clean||'study-file'
}


type ChatMessage={id:string;sender_id:string;content:string;client_event_id:string;created_at:string;message_type?:'text'|'image';storage_path?:string|null;doodle_path?:string|null}
type SeatRequest={id:string;requester_id:string;target_participant_id:string;status:string;expires_at:string;created_at:string}
type Seat={seat_number:number;participant_id:string;participant:{user_id:string;profiles:{display_name:string;avatar_url:string|null}|null}}
type Invitation={invitation_id:string;session_id:string;title:string;session_type:string;subject:string|null;starts_at:string|null;planned_duration_seconds:number;inviter_id:string;inviter_name:string|null;created_at:string}
function participantPersonalStatus(participant:unknown):'coffee'|'restroom'|'quick_talk'|null{
 if(!participant||typeof participant!=='object')return null
 const status=(participant as {personal_status?:unknown}).personal_status
 return status==='coffee'||status==='restroom'||status==='quick_talk'?status:null
}

function SessionImageDoodleEditor({imageUrl,onClose,onSend}:{imageUrl:string;onClose:()=>void;onSend:(file:File)=>Promise<void>}){
 const canvasRef=useRef<HTMLCanvasElement|null>(null)
 const imageRef=useRef<HTMLImageElement|null>(null)
 const drawingRef=useRef(false)
 const [loaded,setLoaded]=useState(false)
 const [brushColor,setBrushColor]=useState('#ff4aa2')
 const [brushSize,setBrushSize]=useState(6)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState<string|null>(null)
 useEffect(()=>{
  let cancelled=false
  const image=new Image()
  image.crossOrigin='anonymous'
  image.onload=()=>{
   if(cancelled)return
   imageRef.current=image
   const canvas=canvasRef.current
   const ctx=canvas?.getContext('2d')
   if(!canvas||!ctx)return
   canvas.width=image.naturalWidth
   canvas.height=image.naturalHeight
   ctx.drawImage(image,0,0)
   setLoaded(true)
  }
  image.onerror=()=>{if(!cancelled)setError('تعذر تحميل الصورة للرسم عليها')}
  image.src=imageUrl
  return()=>{cancelled=true;image.onload=null;image.onerror=null}
 },[imageUrl])
 const point=(event:ReactPointerEvent<HTMLCanvasElement>)=>{
  const canvas=event.currentTarget,rect=canvas.getBoundingClientRect()
  return {x:(event.clientX-rect.left)*(canvas.width/rect.width),y:(event.clientY-rect.top)*(canvas.height/rect.height)}
 }
 const pointerDown=(event:React.PointerEvent<HTMLCanvasElement>)=>{
  if(!loaded||busy)return
  event.preventDefault()
  const canvas=event.currentTarget,ctx=canvas.getContext('2d')
  if(!ctx)return
  canvas.setPointerCapture(event.pointerId)
  const p=point(event)
  drawingRef.current=true
  ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+.1,p.y+.1)
  ctx.strokeStyle=brushColor
  ctx.lineWidth=brushSize*(canvas.width/Math.max(1,canvas.clientWidth))
  ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke()
 }
 const pointerMove=(event:React.PointerEvent<HTMLCanvasElement>)=>{
  if(!drawingRef.current)return
  const ctx=event.currentTarget.getContext('2d')
  if(!ctx)return
  const p=point(event);ctx.lineTo(p.x,p.y);ctx.stroke()
 }
 const pointerUp=(event:React.PointerEvent<HTMLCanvasElement>)=>{
  drawingRef.current=false
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId)
 }
 const clearDrawing=()=>{
  const canvas=canvasRef.current,ctx=canvas?.getContext('2d'),image=imageRef.current
  if(!canvas||!ctx||!image)return
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0)
 }
 const send=async()=>{
  const canvas=canvasRef.current
  if(!canvas||!loaded)return
  setBusy(true);setError(null)
  try{
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
   if(!blob)throw new Error('تعذر تجهيز الصورة المعدلة')
   await onSend(new File([blob],`study-doodle-${Date.now()}.png`,{type:'image/png'}))
  }catch(e){setError(e instanceof Error?e.message:'تعذر إرسال الصورة المعدلة')}
  finally{setBusy(false)}
 }
 return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-3 backdrop-blur-md">
  <Card className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden border-violet-400/30 bg-[#10122f] p-3">
   <div className="mb-2 flex items-center justify-between gap-2"><div><strong>الرسم على الصورة</strong><p className="text-[11px] text-slate-400">ارسم بإصبعك أو بالقلم فوق الصورة</p></div><button type="button" onClick={onClose} disabled={busy} className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/5" aria-label="إغلاق"><X className="size-4"/></button></div>
   <div className="min-h-0 flex-1 overflow-auto rounded-xl bg-black/30 p-1">
    {loaded?<canvas ref={canvasRef} className="mx-auto block max-h-[68dvh] max-w-full touch-none rounded-lg" style={{width:'100%',height:'auto'}} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}/>:<div className="grid min-h-48 place-items-center text-sm text-slate-300">{error||'جاري تحميل الصورة...'}</div>}
   </div>
   <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
    <div className="flex items-center gap-2"><span className="text-xs text-slate-300">القلم</span>{['#ff4aa2','#22d3ee','#facc15','#ffffff'].map(color=><button key={color} type="button" onClick={()=>setBrushColor(color)} aria-label={'لون '+color} aria-pressed={brushColor===color} className="size-7 rounded-full border-2" style={{backgroundColor:color,borderColor:brushColor===color?'#a78bfa':'#ffffff55'}}/>)}<input type="range" min="2" max="18" value={brushSize} onChange={e=>setBrushSize(Number(e.target.value))} aria-label="سمك القلم" className="w-20 accent-violet-500"/></div>
    <div className="flex items-center gap-2"><Button variant="outline" size="sm" onClick={clearDrawing} disabled={!loaded||busy}>مسح الرسم</Button><Button size="sm" onClick={()=>void send()} disabled={!loaded||busy}>{busy?'جاري الإرسال':'إرسال للجميع'}</Button></div>
   </div>
   {error?<p className="mt-2 text-xs text-rose-300">{error}</p>:null}
  </Card>
 </div>
}
const DEVICE_KEY='psc:study-session-device:v1'
function deviceId(){let id=localStorage.getItem(DEVICE_KEY);if(!id){id=crypto.randomUUID();localStorage.setItem(DEVICE_KEY,id)}return id}
function clock(value:number){const s=Math.max(0,Math.floor(value));const h=Math.floor(s/3600);const m=Math.floor((s%3600)/60);const sec=s%60;return h?String(h)+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0'):String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')}

export function SessionRoom({id}:{id:string}){
 const t=useT();const router=useRouter();const format=useSessionFormatters()
 const leaveStartedRef=useRef(false)
 const [snapshot,setSnapshot]=useState<SharedSessionSnapshot|null>(null)
 const [participants,setParticipants]=useState<LiveSessionParticipant[]>([])
 const [goals,setGoals]=useState<LiveSessionGoal[]>([])
 const [messages,setMessages]=useState<ChatMessage[]>([])
 const [seatRequests,setSeatRequests]=useState<SeatRequest[]>([])
 const [seats,setSeats]=useState<Seat[]>([])
 const [invitations,setInvitations]=useState<Invitation[]>([])
 const [userId,setUserId]=useState<string|null>(null)
 const [loading,setLoading]=useState(true);const [error,setError]=useState<string|null>(null)
 const [connected,setConnected]=useState(true)
 const [chatDraft,setChatDraft]=useState('');const [goalDraft,setGoalDraft]=useState('')
 const [chatImageBusy,setChatImageBusy]=useState(false);const [chatImageUploadPreview,setChatImageUploadPreview]=useState<{name:string;url:string}|null>(null);const [sessionFileBusy,setSessionFileBusy]=useState(false);const [sessionFileUploadPreview,setSessionFileUploadPreview]=useState<{name:string;size:number}|null>(null);const [viewingSessionPdf,setViewingSessionPdf]=useState<{name:string;url:string}|null>(null);const [sessionFiles,setSessionFiles]=useState<Array<{id:string;uploader_id:string;storage_path:string;file_name:string;mime_type:string;file_size:number;created_at:string}>>([])
 const [viewingImage,setViewingImage]=useState<{messageId:string;path:string;url:string}|null>(null)
 const [imageDoodle,setImageDoodle]=useState(false)
 const [chatImageUrlMap,setChatImageUrlMap]=useState<Record<string,{url:string;expiresAt:number}>>({})
 const chatImageUrlMapRef=useRef<Record<string,{url:string;expiresAt:number}>>({})
 const signingImagesRef=useRef(new Set<string>())
 const [noteDraft,setNoteDraft]=useState('');const [notes,setNotes]=useState<Array<{id:string;author_id:string;body:string;note_kind:string;created_at:string;updated_at:string}>>([]);const [noteKind,setNoteKind]=useState<'note'|'question'|'resource'>('note');const [mode,setMode]=useState<'focus'|'collaboration'>('collaboration')
 const [showRoster,setShowRoster]=useState(false)
 const [rosterOffset,setRosterOffset]=useState(0)
 const rosterDragStartRef=useRef<{y:number;offset:number}|null>(null)
 const [showSessionOptions,setShowSessionOptions]=useState(false)
 const [showGoalDetails,setShowGoalDetails]=useState(false)
 const [showLeaveConfirm,setShowLeaveConfirm]=useState(false)
 const [chatBubblePosition,setChatBubblePosition]=useState<{x:number;y:number}|null>(null)
 const [chatBubbleDragging,setChatBubbleDragging]=useState(false)
 const chatPressTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null)
 const chatDragRef=useRef<{pointerId:number;startX:number;startY:number;left:number;top:number}|null>(null)
 const chatDraggingRef=useRef(false)
 const suppressChatClickRef=useRef(false)
 const [panelOpen,setPanelOpen]=useState(false)
 const [pauseRequests,setPauseRequests]=useState<SessionPauseRequest[]>([])
 const [timeRequests,setTimeRequests]=useState<SessionTimeChangeRequest[]>([])
 const [events,setEvents]=useState<SessionEvent[]>([])
 const [showPauseConfirm,setShowPauseConfirm]=useState(false)
 const [showPauseVote,setShowPauseVote]=useState(false)
 const [showTimerAdjust,setShowTimerAdjust]=useState(false)
 const lastPauseCountRef=useRef(0)
 const lastTimeRequestCountRef=useRef(0)
 const focusModeRef=useRef<boolean|null>(null)
 const [notice,setNotice]=useState<string|null>(null)
 const audioContextRef=useRef<AudioContext|null>(null)
 const previousStatusRef=useRef<SharedSessionSnapshot['status']|null>(null)
 const lastCountdownSecondRef=useRef<number|null>(null)
 const completedResumeRef=useRef<string|null>(null)
 const [micEnabled,setMicEnabled]=useState(false)
 const [muteAll,setMuteAll]=useState(false)
 const [mutedUserIds,setMutedUserIds]=useState<string[]>([])
 const [volumes,setVolumes]=useState<Record<string,number>>({})
 const [voiceLevels,setVoiceLevels]=useState<Record<string,number>>({})
 const [rtcStatus,setRtcStatus]=useState<'connecting'|'connected'|'disconnected'|'error'>('connecting')
 const [rtcError,setRtcError]=useState<string|null>(null)
 const [timeDelta,setTimeDelta]=useState(600)
 const [panel,setPanel]=useState<'goals'|'chat'|'history'|'notes'|'files'|'board'|'prayer'>('goals')
 const now=useNow(1000,snapshot?.status==='active'||Boolean(snapshot?.resume_at)||pauseRequests.length>0||timeRequests.length>0)
 const elapsed=useMemo(()=>snapshot?Math.max(0,snapshot.accumulated_study_seconds+(snapshot.status==='active'&&snapshot.server_now?Math.floor((now-new Date(snapshot.server_now).getTime())/1000):0)):0,[snapshot,now])
 const remaining=snapshot?Math.max(0,snapshot.planned_duration_seconds-elapsed):0
 const countdownSeconds=snapshot?.status==='paused'&&snapshot.resume_at?Math.max(0,Math.ceil((new Date(snapshot.resume_at).getTime()-now)/1000)):null
 const playSessionTone=useCallback((frequency=700,volume=.055)=>{
  const context=audioContextRef.current
  if(!context||context.state!=='running')return
  try{
   const oscillator=context.createOscillator(),gain=context.createGain()
   oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,context.currentTime)
   gain.gain.setValueAtTime(.0001,context.currentTime)
   gain.gain.exponentialRampToValueAtTime(volume,context.currentTime+.018)
   gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.13)
   oscillator.connect(gain);gain.connect(context.destination)
   oscillator.start();oscillator.stop(context.currentTime+.14)
  }catch{/* audio output is optional */}
 },[])
 const uploadChatImage=async(file:File)=>{
  if(!userId)return
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024){toast.error('نوع أو حجم الصورة غير مسموح');return}
  const previewUrl=URL.createObjectURL(file)
  setChatImageUploadPreview({name:file.name,url:previewUrl});setChatImageBusy(true)
  try{await sendSharedSessionImage(id,userId,file,crypto.randomUUID());const next=await listSharedSessionChat(id);setMessages(next);void signChatImages(next);toast.success('تم إرسال الصورة')}
  catch(e){toast.error(e instanceof Error?e.message:'SESSION_IMAGE_UPLOAD_FAILED')}
  finally{URL.revokeObjectURL(previewUrl);setChatImageUploadPreview(null);setChatImageBusy(false)}
 }
 const openChatImage=async(message:ChatMessage)=>{
  if(!message.storage_path)return
  try{const url=await getSharedSessionImageUrl(message.storage_path);setViewingImage({messageId:message.id,path:message.storage_path,url})}
  catch(e){toast.error(e instanceof Error?e.message:'SESSION_IMAGE_LOAD_FAILED')}
 }
 const signChatImages=useCallback(async(rows:ChatMessage[])=>{
  const now=Date.now()
  const images=rows.filter(row=>row.message_type==='image'&&row.storage_path&&
   (!chatImageUrlMapRef.current[row.id]||(chatImageUrlMapRef.current[row.id]?.expiresAt??0)<now+60_000)&&
   !signingImagesRef.current.has(row.id))
  if(!images.length)return
  for(const image of images)signingImagesRef.current.add(image.id)
  try{
   const pairs=await Promise.all(images.map(async row=>{
    try{return [row.id,{url:await getSharedSessionImageUrl(row.storage_path!),expiresAt:Date.now()+14*60_000}] as const}
    finally{signingImagesRef.current.delete(row.id)}
   }))
   const next={...chatImageUrlMapRef.current,...Object.fromEntries(pairs)}
   chatImageUrlMapRef.current=next
   setChatImageUrlMap(next)
  }catch{/* retry on the next realtime refresh */}
 },[])

 const current=participants.find(p=>p.user_id===userId)
 const seated=useMemo(()=>new Set(seats.map(s=>s.participant.user_id)),[seats])
 const speakers=participants.filter(p=>p.attendance_state==='present'&&seated.has(p.user_id))
 const listeners=participants.filter(p=>p.attendance_state==='present'&&!seated.has(p.user_id))
 const isModerator=current?.participant_role==='host'||current?.participant_role==='moderator'
 const incomingSeatRequests=seatRequests.filter(r=>r.target_participant_id===current?.id)
 const currentUserSeat=seats.find(s=>s.participant.user_id===userId)
 const presentParticipants=participants.filter(p=>p.attendance_state==='present')

 const refresh=useCallback(async()=>{
  await completeExpiredSharedStudySession(id).catch(()=>false)
  await cleanupSharedSessionPresence(id).catch(()=>0)
  await expireSharedSessionVotes(id).catch(()=>0)
  const [s,p,g,c,sharedNotes,files,r,ss,inv,u,pauses,times,ev]=await Promise.all([
   getSharedStudySessionSnapshot(id),listSharedSessionParticipants(id),listSharedSessionGoals(id),
   listSharedSessionChat(id),listSharedSessionNotes(id),listSharedSessionFiles(id),listSharedSessionSeatRequests(id),getSharedSessionSeatAssignments(id),
   listMyPendingSharedSessionInvitations(),getCloudCurrentUser(),listSharedSessionPauseRequests(id),listSharedSessionTimeChangeRequests(id),listSharedSessionEvents(id)
  ])
  setSnapshot(s);setParticipants(p);setGoals(g);setMessages(c);setNotes(sharedNotes);setSessionFiles(files);setSeatRequests(r);setSeats(ss);setInvitations(inv);setUserId(u);setPauseRequests(pauses);setTimeRequests(times);setEvents(ev)
  if(pauses.length===0){setShowPauseVote(false)}else if(lastPauseCountRef.current===0){setShowPauseVote(true)}
  lastPauseCountRef.current=pauses.length
  if(times.length>lastTimeRequestCountRef.current)setShowTimerAdjust(true)
  lastTimeRequestCountRef.current=times.length
  const self=p.find(participant=>participant.user_id===u)
  if(self&&focusModeRef.current!==self.focus_mode){setMode(self.focus_mode?'focus':'collaboration');setMuteAll(self.focus_mode);focusModeRef.current=self.focus_mode}
  if(!ss.some(seat=>seat.participant.user_id===u))setMicEnabled(false)
  void signChatImages(c)
  setConnected(true);setError(null)
 },[id,signChatImages,setShowPauseVote,setShowTimerAdjust])
 useEffect(()=>{
  let alive=true
  joinSharedStudySession(id).then(()=>refresh()).catch(e=>{if(alive)setError(e instanceof Error?e.message:'SESSION_LOAD_FAILED')}).finally(()=>{if(alive)setLoading(false)})
  return()=>{alive=false}
 },[id,refresh])
 useEffect(()=>{
  if(!current||current.attendance_state!=='present')return
  const heartbeat=window.setInterval(()=>heartbeatSharedStudySession(id).then(()=>setConnected(true)).catch(()=>setConnected(false)),15000)
  const sync=window.setInterval(()=>refresh().catch(()=>setConnected(false)),25000)
  const online=()=>{setConnected(true);joinSharedStudySession(id).then(()=>refresh()).catch(()=>setConnected(false))}
  const offline=()=>setConnected(false)
  window.addEventListener('online',online);window.addEventListener('offline',offline)
  return()=>{clearInterval(heartbeat);clearInterval(sync);window.removeEventListener('online',online);window.removeEventListener('offline',offline)}
 },[id,current?.attendance_state,refresh])
 useEffect(()=>{leaveStartedRef.current=false;return()=>{if(!leaveStartedRef.current){leaveStartedRef.current=true;void leaveSharedStudySession(id).catch(()=>{})}}},[id])
 useEffect(()=>{
  if(!snapshot)return
  const previous=previousStatusRef.current
  if(previous&&previous!==snapshot.status){
   const message=snapshot.status==='paused'?'تم إيقاف الجلسة مؤقتًا':snapshot.status==='active'?'تم استئناف الجلسة':'انتهت الجلسة'
   setNotice(message);playSessionTone(snapshot.status==='active'?780:520,.065)
  }
  previousStatusRef.current=snapshot.status
 },[snapshot?.status,playSessionTone])
 useEffect(()=>{
  if(!notice)return
  const timer=window.setTimeout(()=>setNotice(null),2600)
  return()=>window.clearTimeout(timer)
 },[notice])
 useEffect(()=>{
  const resumeAt=snapshot?.resume_at
  if(snapshot?.status!=='paused'||!resumeAt){
   lastCountdownSecondRef.current=null
   completedResumeRef.current=null
   return
  }
  const seconds=Math.max(0,Math.ceil((new Date(resumeAt).getTime()-now)/1000))
  if(seconds>0&&lastCountdownSecondRef.current!==seconds){
   lastCountdownSecondRef.current=seconds
   playSessionTone(seconds===10?590:seconds<=3?850:710,seconds<=3?.07:.045)
  }
  if(seconds===0&&completedResumeRef.current!==resumeAt){
   completedResumeRef.current=resumeAt
   void completeSharedSessionResume(id).then(()=>refresh()).catch(error=>toast.error(error instanceof Error?error.message:'SESSION_RESUME_FAILED'))
  }
 },[snapshot?.status,snapshot?.resume_at,now,id,playSessionTone,refresh])
 const realtimeTimerRef=useRef<number|null>(null)
 const realtimeRefresh=useCallback(()=>{if(realtimeTimerRef.current!==null)window.clearTimeout(realtimeTimerRef.current);realtimeTimerRef.current=window.setTimeout(()=>{realtimeTimerRef.current=null;void refresh().catch(()=>setConnected(false))},300)},[refresh])
 useEffect(()=>{if(current?.attendance_state!=='present')return;return subscribeSharedSessionRealtime(id,realtimeRefresh)},[id,current?.attendance_state,realtimeRefresh])

 const handleRtcStatus=useCallback((status:'connecting'|'connected'|'disconnected'|'error',message?:string)=>{setRtcStatus(status);const denied=message?.includes('NotAllowedError')||message?.includes('PERMISSION_DENIED');setRtcError(status==='error'?(denied?'تم رفض إذن الميكروفون. اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح ثم أعد المحاولة.':message??'AGORA_AUDIO_ERROR'):null);if(status==='error')setMicEnabled(false)},[])
 const toggleMicrophone=async()=>{
  if(micEnabled){setMicEnabled(false);return}
  if(!navigator.mediaDevices?.getUserMedia){setRtcError('هذا المتصفح لا يدعم الوصول إلى الميكروفون.');return}
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true})
   stream.getTracks().forEach(track=>track.stop())
   setRtcError(null);setMicEnabled(true)
  }catch(error){
   const denied=error instanceof Error&&(error.name==='NotAllowedError'||error.name==='PermissionDeniedError')
   setMicEnabled(false);setRtcStatus('error')
   setRtcError(denied?'تم رفض إذن الميكروفون. افتح إعدادات الموقع في المتصفح واسمح بالميكروفون، ثم أعد المحاولة.':error instanceof Error?error.message:'تعذر تشغيل الميكروفون')
  }
 }
 const primeSessionAudio=useCallback(()=>{
  if(typeof window==='undefined')return
  const AudioContextConstructor=window.AudioContext
  if(!AudioContextConstructor)return
  try{
   if(!audioContextRef.current)audioContextRef.current=new AudioContextConstructor()
   if(audioContextRef.current.state==='suspended')void audioContextRef.current.resume().catch(()=>{})
  }catch{/* optional audio */}
 },[])

 const handleVolumes=useCallback((levels:Record<string,number>)=>setVoiceLevels(levels),[])
 const changePersonalStatus=async(status:PersonalSessionStatus)=>{try{await setMySessionPersonalStatus(id,status);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'PERSONAL_STATUS_FAILED')}}
 function eventLabel(event:SessionEvent){
  const targetId=typeof event.payload.participant_id==='string'?event.payload.participant_id:typeof event.payload.user_id==='string'?event.payload.user_id:typeof event.payload.target_participant_id==='string'?event.payload.target_participant_id:null
  const target=targetId?participants.find(person=>person.id===targetId||person.user_id===targetId):undefined
  const actor=participants.find(person=>person.user_id===event.actor_id)?.display_name??target?.display_name??'عضو'
  const targetName=target?.display_name??'عضو'
  switch(event.event_type){
   case 'participant.joined':return actor+' انضم للجلسة'
   case 'participant.left':return targetName+' غادر الجلسة'
   case 'speaker.seat_granted':return targetName+' صعد لمقعد الصوت'
   case 'speaker.seat_requested':return actor+' طلب التحدث من '+targetName
   case 'speaker.seat_request_accepted':return targetName+' وافق على طلب الصوت'
   case 'speaker.seat_request_rejected':return targetName+' رفض طلب الصوت'
   case 'speaker.seat_request_expired':return 'انتهت صلاحية طلب الصوت'
   case 'speaker.seat_released':return targetName+' ترك مقعد الصوت'
   case 'session.pause_requested':return actor+' طلب إيقاف المؤقت'
   case 'session.pause_vote':return actor+' صوّت على إيقاف المؤقت'
   case 'session.pause':return 'تم إيقاف المؤقت'
   case 'session.pause_rejected':return 'تم رفض طلب إيقاف المؤقت'
   case 'session.time_change_requested':return actor+' طلب تعديل وقت الجلسة'
   case 'session.time_change_vote':return actor+' صوّت على تعديل الوقت'
   case 'session.time_changed':return 'تم تعديل وقت الجلسة'
   case 'session.time_change_rejected':return 'تم رفض تعديل الوقت'
   case 'session.focus_changed':return actor+(event.payload.focus_mode===true?' فعّل وضع التركيز':' أوقف وضع التركيز')
    case 'participant.personal_status':return actor+(event.payload.status==='coffee'?' خرج لشرب القهوة':event.payload.status==='restroom'?' ذهب لدورة المياه':event.payload.status==='quick_talk'?' خرج لمحادثة قصيرة':' عاد للجلسة')
   case 'participant.whiteboard_opened':return targetName+' داخل السبورة'
   case 'participant.whiteboard_closed':return targetName+' خرج من السبورة'
   default:return actor+' قام بتحديث الجلسة'
  }
 }

 async function changeState(action:'start'|'pause'|'resume'|'complete'|'cancel'){
  try{
   primeSessionAudio()
   if(action==='resume'){
    await requestSharedSessionResume(id)
    setNotice('سيتم استئناف الجلسة خلال 10 ثوانٍ')
    playSessionTone(620,.06)
    await refresh()
   }else{
    await setSharedStudySessionState(id,action)
    await refresh()
   }
  }catch(e){toast.error(e instanceof Error?e.message:'SESSION_ACTION_FAILED')}
 }
 async function uploadSessionFile(file:File){
  if(!userId)return
  if(file.type!=='application/pdf'){toast.error('المتاح حالياً رفع ملفات PDF فقط');return}
  if(file.size>50*1024*1024){toast.error('حجم ملف PDF يتجاوز 50 ميجابايت');return}
  setSessionFileUploadPreview({name:file.name,size:file.size});setSessionFileBusy(true)
  try{await uploadSharedSessionFile(id,userId,file);await refresh();toast.success('تم رفع الملف لأعضاء الجلسة')}
  catch(error){toast.error(error instanceof Error?error.message:'SESSION_FILE_UPLOAD_FAILED')}
  finally{setSessionFileUploadPreview(null);setSessionFileBusy(false)}
 }
 async function openSessionFile(file:{storage_path:string;file_name:string;mime_type?:string}){
  try{const url=await getSharedSessionFileUrl(file.storage_path);if(file.mime_type==='application/pdf'||file.file_name.toLowerCase().endsWith('.pdf')){setViewingSessionPdf({name:file.file_name,url});return}const anchor=document.createElement('a');anchor.href=url;anchor.target='_blank';anchor.rel='noopener noreferrer';anchor.download=sessionFileName(new File([],file.file_name));anchor.click()}
  catch(error){toast.error(error instanceof Error?error.message:'SESSION_FILE_DOWNLOAD_FAILED')}
 }
 async function sendChat(){const value=chatDraft.trim();if(!value||!userId)return;try{await sendSharedSessionChat(id,userId,value,crypto.randomUUID());setChatDraft('');const next=await listSharedSessionChat(id);setMessages(next);void signChatImages(next)}catch(e){toast.error(e instanceof Error?e.message:'CHAT_SEND_FAILED')}}
 async function addGoal(){const value=goalDraft.trim();if(!value||!userId)return;try{await addSharedSessionGoal(id,value,userId);setGoalDraft('');await refresh()}catch(e){toast.error(e instanceof Error?e.message:'GOAL_ADD_FAILED')}}
 async function toggleGoal(goal:LiveSessionGoal){try{await updateSharedSessionGoal(goal.id,!goal.completed,userId||'');await refresh()}catch(e){toast.error(e instanceof Error?e.message:'GOAL_UPDATE_FAILED')}}
 async function requestSeat(target:LiveSessionParticipant){try{await requestSharedSpeakerSeat(id,target.user_id);toast.success(t('sessions.phase2.room.seatRequestSent'));setShowRoster(false);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'SEAT_REQUEST_FAILED')}}
 async function claimSeat(){if(!userId)return;try{await addSharedSpeakerSeat(id,userId);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'SPEAKER_SEAT_CLAIM_FAILED')}}
 async function respondSeat(req:SeatRequest,accept:boolean){try{await respondSharedSpeakerSeat(req.id,accept);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'SEAT_TRANSFER_FAILED')}}
 async function respondInvitation(inv:Invitation,join:boolean){try{await respondSharedSessionInvitation(inv.session_id,join);setInvitations(list=>list.filter(item=>item.invitation_id!==inv.invitation_id));if(join)router.push('/study/session?id='+encodeURIComponent(inv.session_id))}catch(e){toast.error(e instanceof Error?e.message:'INVITATION_FAILED')}}
 async function askPause(){setShowPauseConfirm(true)}
 async function confirmPauseVote(){setShowPauseConfirm(false);try{await requestSharedPause(id);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'PAUSE_REQUEST_FAILED')}}
 async function votePause(request:SessionPauseRequest,vote:'yes'|'no'){try{await voteSharedPause(request.id,vote);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'PAUSE_VOTE_FAILED')}}
 async function proposeTimeChange(delta:number){setShowTimerAdjust(false);try{await proposeSharedSessionTimeChange(id,delta);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'TIME_CHANGE_REQUEST_FAILED')}}
 async function voteTimeChange(request:SessionTimeChangeRequest,vote:'yes'|'no'){try{await voteSharedSessionTimeChange(request.id,vote);await refresh()}catch(e){toast.error(e instanceof Error?e.message:'TIME_CHANGE_VOTE_FAILED')}}
 async function toggleFocusMode(){const next=mode==='focus'?'collaboration':'focus';setMode(next);setMuteAll(next==='focus');try{await setMyFocusMode(id,next==='focus');await refresh()}catch(e){toast.error(e instanceof Error?e.message:'FOCUS_MODE_FAILED')}}
 async function onLeave(){if(leaveStartedRef.current)return;leaveStartedRef.current=true;try{await leaveSharedStudySession(id);router.push('/study')}catch(e){leaveStartedRef.current=false;toast.error(e instanceof Error?e.message:'SESSION_LEAVE_FAILED')}}
 function startChatBubbleDrag(event:React.PointerEvent<HTMLButtonElement>){
  if(event.button!==0)return
  const rect=event.currentTarget.getBoundingClientRect()
  chatDragRef.current={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,left:rect.left,top:rect.top}
  event.currentTarget.setPointerCapture(event.pointerId)
  chatPressTimerRef.current=setTimeout(()=>{chatDraggingRef.current=true;setChatBubbleDragging(true);suppressChatClickRef.current=true;setChatBubblePosition({x:rect.left,y:rect.top})},600)
 }
 function moveChatBubble(event:React.PointerEvent<HTMLButtonElement>){
  const drag=chatDragRef.current
  if(!drag||drag.pointerId!==event.pointerId)return
  if(!chatDraggingRef.current&&Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>9){
   if(chatPressTimerRef.current)clearTimeout(chatPressTimerRef.current)
   chatPressTimerRef.current=null
   chatDragRef.current=null
   return
  }
  if(chatDraggingRef.current){
   event.preventDefault()
   const x=Math.max(8,Math.min(window.innerWidth-64,drag.left+event.clientX-drag.startX))
   const y=Math.max(8,Math.min(window.innerHeight-64,drag.top+event.clientY-drag.startY))
   setChatBubblePosition({x,y})
  }
 }
 function endChatBubbleDrag(event:React.PointerEvent<HTMLButtonElement>){
  if(chatPressTimerRef.current)clearTimeout(chatPressTimerRef.current)
  chatPressTimerRef.current=null
  if(chatDragRef.current?.pointerId===event.pointerId)chatDragRef.current=null
  if(chatDraggingRef.current){chatDraggingRef.current=false;setChatBubbleDragging(false);suppressChatClickRef.current=true}
 }
 const unreadRequests=incomingSeatRequests.filter(req=>req.status==='pending')
  if(loading)return <div className="mx-auto max-w-5xl p-4"><Card className="p-8 text-center text-sm text-muted-foreground">{t('sessions.phase2.room.loading')}</Card></div>
  if(error||!snapshot)return <div className="mx-auto max-w-4xl space-y-4 p-4"><Link href="/study" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4 rtl:rotate-180"/>{t('sessions.room.back')}</Link><Card className="border-danger/30 p-5"><p className="font-semibold">{t('sessions.loadError.title')}</p><p className="mt-2 text-sm text-muted-foreground">{t('sessions.phase2.room.loadError')}</p><Button className="mt-4" variant="outline" onClick={()=>refresh().then(()=>setError(null)).catch(e=>setError(String(e)))}>{t('common.retry')}</Button></Card></div>
  const goalPercent=Math.min(100,Math.floor((elapsed/Math.max(1,snapshot.planned_duration_seconds))*100))
  const isFocus=mode==='focus'
  return <>
   <AgoraAudio sessionId={id} userId={userId} participants={presentParticipants} audioAvailable={snapshot.allow_audio&&(snapshot.status==='active'||snapshot.status==='paused')} canPublish={Boolean(currentUserSeat)&&snapshot.allow_audio&&snapshot.status==='active'} micEnabled={micEnabled} mutedAll={muteAll} mutedUserIds={mutedUserIds} volumes={volumes} onVolumes={handleVolumes} onStatus={handleRtcStatus}/>
  <main className="study-session-room mx-auto grid h-[100dvh] min-h-0 w-full max-w-none gap-2 px-3 pt-3 pb-2" data-session-status={snapshot.status} onPointerDownCapture={primeSessionAudio}>
   <div className="study-session-atmosphere" aria-hidden="true"/>
   <div className="study-room-header flex min-w-0 items-center justify-between gap-3">
    <button type="button" onClick={()=>setShowSessionOptions(true)} className="grid size-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-[#11132e]/75 text-slate-200 shadow-lg backdrop-blur-xl" aria-label="قائمة أدوات الجلسة"><MoreHorizontal className="size-5"/></button>
    <div className="flex min-w-0 flex-1 items-center gap-3">
     <div className="grid size-11 shrink-0 place-items-center rounded-2xl border border-violet-400/40 bg-gradient-to-br from-violet-600/30 to-blue-500/15 text-violet-300 shadow-[0_0_26px_rgba(109,66,255,.25)]"><Users className="size-6"/></div>
     <div className="min-w-0">
      <h1 className="truncate text-sm font-semibold sm:text-base">{snapshot.title}</h1>
      <button type="button" onClick={()=>setShowRoster(true)} className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
       <span className={cn('size-2 shrink-0 rounded-full',connected?'bg-emerald-400':'bg-rose-500')}/>
       <span className="truncate">{snapshot.status==='active'?'Live':snapshot.status==='paused'?'Paused':snapshot.status==='completed'?'منتهية':snapshot.status==='scheduled'?'مجدولة':snapshot.status} · {snapshot.participant_count} {t('sessions.phase2.room.present')}</span>
       <span className={cn('shrink-0',rtcStatus==='connected'?'text-emerald-300':rtcStatus==='error'?'text-rose-300':'text-slate-400')}>{rtcStatus==='connected'?'🎙 متصل':rtcStatus==='connecting'?'يتصل…':rtcStatus==='error'?'الصوت به خطأ':'الصوت غير متصل'}</span>
      </button>
     </div>
    </div>
   </div>
   <div className="study-room-goal relative z-20 shrink-0">
    <button type="button" onClick={()=>setShowGoalDetails(value=>!value)} aria-expanded={showGoalDetails} className="group flex min-h-9 w-full items-center gap-2 rounded-full border border-violet-300/20 bg-[#10132f]/65 px-3 py-1.5 text-start shadow-[0_5px_22px_rgba(52,35,140,.16)] backdrop-blur-xl transition-colors hover:bg-[#17183d]/80">
     <Target className="size-5 shrink-0 text-violet-300"/><span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-100">{goals.find(g=>!g.completed)?.text||snapshot.subject||snapshot.title}</span>
     <span className="relative h-1.5 min-w-12 flex-[1.2] overflow-hidden rounded-full bg-white/10"><span className="goal-liquid-progress absolute inset-y-0 start-0 rounded-full" style={{width:goalPercent+'%'}}/></span>
     <span className="shrink-0 text-[11px] font-bold tabular-nums text-cyan-100">{goalPercent}%</span>
    </button>
    {showGoalDetails?<><button type="button" aria-label="إغلاق تفاصيل الأهداف" className="fixed inset-0 z-20 cursor-default" onClick={()=>setShowGoalDetails(false)}/><Card className="absolute inset-x-0 top-full z-30 mt-2 border-violet-300/25 bg-[#171a3a]/95 p-3 shadow-2xl backdrop-blur-2xl"><div className="flex items-center justify-between gap-2"><strong className="flex items-center gap-2 text-sm"><Target className="size-4 text-violet-300"/>أهداف الجلسة</strong><span className="text-sm font-bold text-cyan-200">{goalPercent}%</span></div><p className="mt-1 text-xs text-slate-300">{goals.filter(g=>g.completed).length} من {goals.length} أهداف مكتملة · {goals.find(g=>!g.completed)?.text||'تم إنجاز جميع الأهداف'}</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-black/30"><div className="goal-liquid-progress h-full rounded-full" style={{width:goalPercent+'%'}}/></div><button type="button" onClick={()=>{setShowGoalDetails(false);setPanel('goals');setPanelOpen(true)}} className="mt-3 text-xs font-semibold text-cyan-200">إدارة الأهداف</button></Card></>:null}
   </div>
   {participantPersonalStatus(current)?<Card className="study-room-personal-status border-cyan-300/30 bg-[#0b2040]/95 p-2 shadow-lg">
    <div className="flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-cyan-100">{participantPersonalStatus(current)==='coffee'?<Coffee className="size-5"/>:participantPersonalStatus(current)==='restroom'?<Toilet className="size-5"/>:<MessagesSquare className="size-5"/>}<span>انت دلوقتي مشغول، خلصت؟</span></span><Button size="sm" variant="outline" onClick={()=>void changePersonalStatus(null)}>إيقاف</Button></div>
   </Card>:null}

   <section className="study-room-timer relative flex min-h-0 cursor-pointer items-center justify-center overflow-hidden py-1" role="button" tabIndex={0} aria-label="Adjust session timer" onClick={()=>setShowTimerAdjust(true)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setShowTimerAdjust(true)}}}>
   <div className="pointer-events-none absolute -inset-x-10 top-1/3 h-32 rotate-[-8deg] rounded-[50%] border-y border-cyan-400/20 bg-gradient-to-r from-transparent via-blue-500/10 to-violet-500/10 blur-xl"/>
   <div className="relative grid size-[min(62vw,14rem)] place-items-center rounded-full bg-[conic-gradient(from_20deg,#10d9ff,#416dff,#8b40ff,#2c31d7,#10d9ff)] p-[5px] shadow-[0_0_55px_rgba(75,71,255,.38)] sm:size-64">
    <div className="flex size-full flex-col items-center justify-center rounded-full border border-white/10 bg-[radial-gradient(circle_at_50%_35%,#141d51,#070a22_72%)] text-white">
     <div className="mb-2 grid size-10 place-items-center rounded-full bg-blue-500/15 text-cyan-300">{snapshot.status==='active'?<Pause className="size-5"/>:<Play className="size-5"/>}</div>
     <div className="text-[2.7rem] font-bold tracking-tight tabular-nums sm:text-5xl" dir="ltr">{clock(remaining)}</div>
     <div className="mt-2 rounded-full bg-white/5 px-3 py-1 text-[11px] text-slate-300">{t('sessions.room.elapsed')} · {clock(elapsed)}</div>
    </div>
   </div>
  </section>
  
<section className="study-room-seats grid min-h-0 shrink-0 grid-cols-3 gap-x-2 gap-y-1 px-1" aria-label="Six microphone seats">
    {Array.from({length:6},(_,index)=>{
     const seat=seats.find(item=>item.seat_number===index+1)
     const person=seat?presentParticipants.find(item=>item.user_id===seat.participant.user_id):null
     return (
      <button key={index} type="button" onClick={()=>{if(person){if(person.user_id===userId)setMicEnabled(v=>!v);else void requestSeat(person)}else void claimSeat()}} className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-transparent bg-transparent py-1 text-center" aria-label={person?person.display_name:'Claim empty microphone seat'}>
       <span className={cn('relative grid size-[clamp(3.25rem,9vh,5rem)] place-items-center rounded-full border-2 p-1 shadow-[0_0_24px_rgba(65,110,255,.22)]',person?'border-cyan-400 bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-600':'border-violet-400/40 bg-violet-500/10')}>
        {person?.avatar_url?<img src={person.avatar_url} alt="" className="size-full rounded-full object-cover"/>:<span className="grid size-full place-items-center rounded-full bg-[#101334] text-violet-200">{person?person.display_name.slice(0,1):<Plus className="size-4"/>}</span>}
        {person&&(voiceLevels[person.user_id]??0)>0.035?<span className="absolute -bottom-1 -end-1 grid size-7 place-items-center rounded-full border-2 border-[#090b25] bg-emerald-500 text-white shadow-lg"><span className="flex h-3 items-end gap-[2px]"><i className="w-[2px] rounded-full bg-white" style={{height:Math.max(3,(voiceLevels[person.user_id]??0)*13)}}/><i className="w-[2px] rounded-full bg-white" style={{height:Math.max(4,(voiceLevels[person.user_id]??0)*16)}}/><i className="w-[2px] rounded-full bg-white" style={{height:Math.max(3,(voiceLevels[person.user_id]??0)*11)}}/></span></span>:null}
        {person?.focus_mode?<Target className="absolute -top-1 -end-1 size-3 rounded-full bg-[#090b25] text-cyan-300"/>:null}
       </span>
       <span className="max-w-full truncate text-[11px] font-medium">{person?.display_name||'+'}</span>
      </button>
     )
    })}
   </section>
   <Card className="study-room-listeners shrink-0 border-violet-400/20 bg-[#0e1030]/80 p-2 shadow-[0_12px_38px_rgba(21,12,84,.25)] backdrop-blur-xl">
    <button type="button" onClick={()=>setShowRoster(true)} className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-sm font-medium">
     <span className="flex min-w-0 items-center gap-2"><Users className="size-5 shrink-0 text-violet-300"/><span className="truncate">{t('sessions.phase2.room.listeners')} · {listeners.length}</span><span className="text-xs text-muted-foreground">({snapshot.participant_count})</span></span><ChevronDown className="size-4 shrink-0 text-slate-400"/>
    </button>
    <button type="button" onClick={()=>setShowRoster(true)} disabled={listeners.length===0} className="mt-2 flex min-h-10 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-sm font-semibold text-white shadow-[0_8px_28px_rgba(70,72,255,.28)] disabled:opacity-45"><Headphones className="size-5"/>{t('sessions.phase2.room.requestSeat')}</button>
   </Card>
   <div className="study-room-personal-actions flex shrink-0 items-center justify-center gap-2" aria-label="حالة شخصية مؤقتة">
    <button type="button" onClick={()=>void changePersonalStatus(participantPersonalStatus(current)==='coffee'?null:'coffee')} aria-pressed={current?.personal_status==='coffee'} className={cn('grid size-9 place-items-center rounded-full border transition',current?.personal_status==='coffee'?'border-amber-300 bg-amber-400/20 text-amber-200':'border-white/10 bg-white/5 text-slate-200')} aria-label="استراحة قهوة"><Coffee className="size-4"/></button>
    <button type="button" onClick={()=>void changePersonalStatus(participantPersonalStatus(current)==='restroom'?null:'restroom')} aria-pressed={current?.personal_status==='restroom'} className={cn('grid size-9 place-items-center rounded-full border transition',current?.personal_status==='restroom'?'border-cyan-300 bg-cyan-400/20 text-cyan-200':'border-white/10 bg-white/5 text-slate-200')} aria-label="دورة المياه"><Toilet className="size-4"/></button>
    <button type="button" onClick={()=>void changePersonalStatus(participantPersonalStatus(current)==='quick_talk'?null:'quick_talk')} aria-pressed={current?.personal_status==='quick_talk'} className={cn('grid size-9 place-items-center rounded-full border transition',current?.personal_status==='quick_talk'?'border-violet-300 bg-violet-400/20 text-violet-200':'border-white/10 bg-white/5 text-slate-200')} aria-label="محادثة قصيرة"><MessagesSquare className="size-4"/></button>
   </div>
  <div className="study-room-tools grid shrink-0 grid-cols-3 gap-1.5">
   {(['files','history','board'] as const).map(p=><button key={p} onClick={()=>{setPanel(p);setPanelOpen(true)}} className={cn('flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border px-1 text-[10px] font-medium',panel===p?'border-violet-400/40 bg-violet-500/15 text-violet-200':'border-white/10 bg-[#10122d]/80 text-slate-300')}><span className="text-violet-300">{p==='history'?<HistoryIcon/>:p==='files'?<Pencil/>:<Grid3X3/>}</span>{p==='history'?'سجل الجلسة':p==='files'?'الملفات':'السبورة'}</button>)}
  </div>
  {panelOpen&&panel!=='board'&&panel!=='prayer'?<div className="fixed inset-x-3 bottom-24 top-24 z-[65] flex flex-col gap-2 overflow-hidden"><div className="flex shrink-0 justify-end"><button type="button" onClick={()=>setPanelOpen(false)} className="grid size-9 place-items-center rounded-full border border-white/10 bg-[#111333]" aria-label="Close session panel"><X className="size-4"/></button></div><div className="min-h-0 flex-1 overflow-hidden">
  {panel==='goals'?<Card className="h-full min-h-0 overflow-y-auto border-violet-400/15 bg-[#0d102b]/90 p-3"><div className="mb-3 flex items-center gap-2 font-semibold"><Target className="size-4 text-violet-300"/>{t('sessions.phase2.room.goals')}</div><div className="max-h-[calc(100%-5rem)] space-y-2 overflow-y-auto">{goals.map(g=><button key={g.id} onClick={()=>toggleGoal(g)} className="flex w-full items-center gap-2 rounded-xl bg-white/5 p-3 text-start text-sm"><span className={cn('grid size-5 place-items-center rounded-md border',g.completed?'border-cyan-400 bg-cyan-500/20 text-cyan-300':'border-white/20')}>{g.completed?<Check className="size-3.5"/>:null}</span><span className={cn(g.completed?'text-slate-500 line-through':'')}>{g.text}</span></button>)}</div><form className="mt-3 flex gap-2" onSubmit={e=>{e.preventDefault();void addGoal()}}><input value={goalDraft} onChange={e=>setGoalDraft(e.target.value)} placeholder={t('sessions.phase2.room.goalPlaceholder')} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"/><Button disabled={!goalDraft.trim()}><Send className="size-4"/></Button></form></Card>:null}
  {panel==='history'?<Card className="h-full min-h-0 overflow-y-auto border-violet-400/15 bg-[#0d102b]/90 p-3"><div className="mb-3 flex items-center gap-2 font-semibold"><HistoryIcon/><span>سجل الجلسة</span></div><div className="space-y-2">{events.slice(0,80).reverse().map(event=><div key={event.id} className="rounded-xl border border-white/5 bg-white/[0.035] px-3 py-2 text-xs text-slate-300">{eventLabel(event)}<span className="ms-2 text-[9px] opacity-50">{format.time(new Date(event.occurred_at).getTime())}</span></div>)}</div></Card>:null}
   {panel==='chat'?<Card className="flex h-full min-h-0 flex-col overflow-hidden border-violet-400/15 bg-[#0d102b]/90 p-3"><div className="mb-3 flex items-center gap-2 font-semibold"><MessageCircle className="size-4 text-violet-300"/><span>محادثة الجلسة</span></div><div className="min-h-0 flex-1 space-y-2 overflow-y-auto">{messages.map(m=><div key={m.id} className={cn('max-w-[85%] rounded-2xl p-2 text-sm',m.sender_id===userId?'ms-auto bg-violet-600/30':'bg-white/5')}>{m.message_type==='image'&&m.storage_path?<button type="button" onClick={()=>void openChatImage(m)} className="block"><img src={chatImageUrlMap[m.id]?.url||''} alt="صورة في المحادثة" className="max-h-52 max-w-full rounded-xl object-contain"/><span className="mt-1 block text-xs text-cyan-200">فتح الصورة والرسم عليها</span></button>:<p>{m.content}</p>}<p className="mt-1 text-[10px] opacity-60">{format.time(new Date(m.created_at).getTime())}</p></div>)}</div>{chatImageUploadPreview?<div className="mt-2 flex items-center gap-2 rounded-xl border border-cyan-300/20 bg-cyan-400/5 p-2"><img src={chatImageUploadPreview.url} alt="معاينة الصورة قبل الإرسال" className="size-12 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-xs">{chatImageUploadPreview.name}</p><p className="text-[10px] text-cyan-200">جاري رفع الصورة وإرسالها للجميع…</p><div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-violet-400 to-cyan-300"/></div></div></div>:null}<form className="mt-3 flex items-center gap-2" onSubmit={e=>{e.preventDefault();void sendChat()}}><label className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl border border-white/10 bg-white/5" aria-label="إرفاق صورة"><ImagePlus className="size-5"/><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={chatImageBusy} onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void uploadChatImage(file);e.currentTarget.value=''}}/></label><input value={chatDraft} onChange={e=>setChatDraft(e.target.value)} placeholder={t('sessions.phase2.room.chatPlaceholder')} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"/><Button disabled={!chatDraft.trim()||chatImageBusy}><Send className="size-4"/></Button></form></Card>:null}
  {panel==='files'?<Card className="flex h-full min-h-0 flex-col overflow-hidden border-violet-400/15 bg-[#0d102b]/90 p-3"><div className="mb-3 flex items-center gap-2 font-semibold">ملفات الجلسة · {sessionFiles.length}</div><div className="min-h-0 flex-1 space-y-2 overflow-y-auto">{sessionFiles.map(file=><button key={file.id} type="button" onClick={()=>void openSessionFile(file)} className="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-start"><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{file.file_name}</span><span className="text-[10px] text-slate-400">{Math.ceil(file.file_size/1024)} KB · {format.time(new Date(file.created_at).getTime())}</span></span><span className="text-xs text-cyan-200">فتح</span></button>)}{!sessionFiles.length?<p className="py-6 text-center text-xs text-slate-400">مفيش ملفات مشتركة حتى الآن.</p>:null}</div>{sessionFileUploadPreview?<div className="mt-3 flex items-center gap-2 rounded-xl border border-cyan-300/20 bg-cyan-400/5 p-2"><FileText className="size-8 shrink-0 text-rose-300"/><div className="min-w-0 flex-1"><p className="truncate text-xs">{sessionFileUploadPreview.name}</p><p className="text-[10px] text-cyan-200">جاري رفع ملف PDF · {Math.ceil(sessionFileUploadPreview.size/1024)} KB</p><div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-violet-400 to-cyan-300"/></div></div></div>:null}<label className="mt-3 flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-violet-600 px-3 text-sm font-semibold">{sessionFileBusy?'جاري رفع الملف…':'إضافة ملف PDF للجلسة'}<input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={sessionFileBusy} onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void uploadSessionFile(file);e.currentTarget.value=''}}/></label><p className="mt-2 text-[10px] text-slate-400">المتاح: PDF فقط · الملفات خاصة بالمشاركين المصرح لهم داخل الجلسة.</p></Card>:null}
  {panel==='notes'?<Card className="flex h-full min-h-0 flex-col overflow-hidden border-violet-400/15 bg-[#0d102b]/90 p-3"><div className="mb-3 flex items-center gap-2 font-semibold"><BookOpen className="size-4 text-violet-300"/>{t('sessions.phase2.room.notes')} · {notes.length}</div><div className="min-h-0 flex-1 space-y-2 overflow-y-auto">{notes.map(note=><article key={note.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3"><div className="mb-1 flex items-center justify-between gap-2"><span className="rounded-full bg-violet-400/10 px-2 py-1 text-[10px] text-violet-200">{note.note_kind==='question'?'سؤال':note.note_kind==='answer'?'إجابة':note.note_kind==='resource'?'مصدر':'ملاحظة'}</span><time className="text-[10px] text-slate-400">{format.time(new Date(note.created_at).getTime())}</time></div><p className="whitespace-pre-wrap text-sm leading-6" dir="auto">{note.body}</p><p className="mt-1 text-[10px] text-slate-500">{participants.find(person=>person.user_id===note.author_id)?.display_name??'عضو'}</p></article>)}{!notes.length?<p className="py-6 text-center text-xs text-slate-400">لسه مفيش مساهمات. ابدأ بملاحظة أو سؤال للجميع.</p>:null}</div><form className="mt-3 grid gap-2" onSubmit={async e=>{e.preventDefault();if(!userId||!noteDraft.trim())return;try{await addSharedSessionNote(id,userId,noteDraft.trim(),noteKind);setNoteDraft('');await refresh()}catch(error){toast.error(error instanceof Error?error.message:'NOTE_SAVE_FAILED')}}}><div className="flex items-center gap-2"><select value={noteKind} onChange={e=>setNoteKind(e.target.value as 'note'|'question'|'resource')} className="h-9 rounded-lg border border-white/10 bg-[#10122d] px-2 text-xs"><option value="note">ملاحظة مشتركة</option><option value="question">سؤال للنقاش</option><option value="resource">مصدر أو رابط</option></select><span className="ms-auto text-[10px] text-slate-400">كل المشاركين يمكنهم المساهمة</span></div><Textarea value={noteDraft} onChange={e=>setNoteDraft(e.target.value)} placeholder="اكتب ملاحظة أو سؤالًا يراه أعضاء الجلسة..." className="min-h-20"/><Button type="submit" disabled={!noteDraft.trim()||!userId}><Send className="size-4"/>{t('sessions.phase2.room.send')}</Button></form></Card>:null}
  </div>
  </div>:null}
  <div className={cn("fixed inset-x-3 bottom-24 top-24 z-[69] flex flex-col gap-2 overflow-y-auto",panelOpen&&panel==='prayer'?'':'hidden')}>
   <div className="flex shrink-0 justify-end"><button type="button" onClick={()=>setPanelOpen(false)} className="grid size-9 place-items-center rounded-full border border-white/10 bg-[#111333]" aria-label="Close prayer panel"><X className="size-4"/></button></div>
   <PrayerTimesPanel sessionId={id} allowAutoPause={userId===snapshot.host_id} sharedSession />
  </div>
  {panelOpen&&panel==='board'?<SessionWhiteboard sessionId={id} userId={userId} onClose={()=>setPanelOpen(false)}/>:null}
  {unreadRequests.map(req=><Card key={req.id} className="fixed bottom-24 end-3 z-50 max-h-28 w-[min(90vw,24rem)] overflow-y-auto border-cyan-400/30 bg-[#111333] p-3"><p className="text-sm font-semibold">{t('sessions.phase2.room.seatRequestPending')}</p><div className="mt-2 flex gap-2"><Button onClick={()=>respondSeat(req,true)}>{t('sessions.phase2.room.accept')}</Button><Button variant="outline" onClick={()=>respondSeat(req,false)}>{t('sessions.phase2.room.reject')}</Button></div></Card>)}
  {!panelOpen?<button type="button" onPointerDown={startChatBubbleDrag} onPointerMove={moveChatBubble} onPointerUp={endChatBubbleDrag} onPointerCancel={endChatBubbleDrag} onClick={()=>{if(suppressChatClickRef.current){suppressChatClickRef.current=false;return}setPanel('chat');setPanelOpen(true)}} style={chatBubblePosition?{position:'fixed',left:chatBubblePosition.x,top:chatBubblePosition.y,right:'auto',bottom:'auto'}:undefined} className={cn("fixed bottom-28 end-4 z-[68] grid size-12 touch-none place-items-center rounded-full border border-cyan-300/40 bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-[0_0_28px_rgba(75,113,255,.5)] transition-transform duration-200",chatBubbleDragging&&"scale-110")} aria-label="فتح محادثة الجلسة" title="اضغط لفتح المحادثة أو اضغط مطولاً لتحريك الزر"><MessageCircle className="size-5"/></button>:null}
  <div className="fixed inset-x-3 bottom-24 top-24 z-[69] hidden" aria-hidden="true" />
  <div className="study-room-controls sticky bottom-0 z-40 grid shrink-0 grid-cols-[minmax(0,1fr)_3.25rem_3.25rem] items-center gap-2 rounded-[2rem] border border-violet-400/20 bg-[#0b0d27]/95 p-2 shadow-[0_-8px_32px_rgba(12,9,45,.35)] backdrop-blur-2xl" style={{paddingBottom:'max(.5rem,env(safe-area-inset-bottom))'}}>
    <button type="button" onClick={()=>setShowLeaveConfirm(true)} className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-rose-600 via-rose-600 to-pink-600 px-3 text-sm font-semibold text-white shadow-[0_8px_28px_rgba(244,63,94,.25)]"><LogOut className="size-5 shrink-0"/><span className="truncate">{t('sessions.phase2.room.leave')}</span></button>
    <button type="button" onClick={()=>setMuteAll(value=>!value)} className={cn('grid size-12 place-items-center rounded-full border transition-colors',muteAll?'border-rose-400/50 bg-rose-500/15 text-rose-300':'border-white/10 bg-[#171a3b] text-slate-200')} aria-label={muteAll?'Unmute session audio':'Mute session audio'} aria-pressed={muteAll}>{muteAll?<VolumeX className="size-5"/>:<Volume2 className="size-5"/>}</button>
    <button type="button" disabled={!currentUserSeat} onClick={()=>void toggleMicrophone()} className={cn('grid size-12 place-items-center rounded-full border transition-colors disabled:opacity-35',micEnabled?'border-emerald-400/50 bg-emerald-500/15 text-emerald-300':'border-white/10 bg-[#171a3b] text-slate-200')} aria-label={micEnabled?'Mute microphone':'Enable microphone'} aria-pressed={micEnabled}>{micEnabled?<Mic className="size-5"/>:<MicOff className="size-5"/>}</button>
   </div>
  {null}
  {showSessionOptions?<div className="fixed inset-0 z-[79] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"><Card className="w-full max-w-md border-violet-400/30 bg-[#111333] p-4"><div className="mb-3 flex items-center justify-between"><strong className="flex items-center gap-2"><MoreHorizontal className="size-5 text-violet-300"/>أدوات الجلسة</strong><button type="button" onClick={()=>setShowSessionOptions(false)} className="grid size-9 place-items-center rounded-full bg-white/5" aria-label="Close session options"><X className="size-4"/></button></div><div className="grid grid-cols-3 gap-2">
    <button type="button" onClick={()=>{setShowSessionOptions(false);setPanel('goals');setPanelOpen(true)}} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs"><Target className="size-6 text-violet-300"/>أهداف الجلسة</button>
    <button type="button" onClick={()=>{setShowSessionOptions(false);setPanel('notes');setPanelOpen(true)}} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs"><BookOpen className="size-6 text-violet-300"/>ملاحظات مشتركة</button>
    <button type="button" onClick={()=>{setShowSessionOptions(false);setPanel('prayer');setPanelOpen(true)}} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs"><BellRing className="size-6 text-violet-300"/>مواقيت الصلاة</button>
    <button type="button" onClick={()=>{setShowSessionOptions(false);void toggleFocusMode()}} className={cn('flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border text-xs',isFocus?'border-violet-400 bg-violet-500/20 text-violet-100':'border-white/10 bg-white/5')}><span className={cn('relative',isFocus&&'animate-[focusAim_1.4s_ease-in-out_infinite]')}><Target className="size-6"/></span>{isFocus?'إيقاف التركيز':'وضع التركيز'}</button>
    <button type="button" onClick={()=>setMuteAll(v=>!v)} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs">{muteAll?<VolumeX className="size-6"/>:<Volume2 className="size-6"/>}{muteAll?'تشغيل الصوت':'كتم الصوت'}</button>
    {snapshot.status==='paused'?<button type="button" onClick={()=>{setShowSessionOptions(false);void changeState('resume')}} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-cyan-300/30 bg-cyan-500/10 text-xs"><Play className="size-6"/>استئناف للجميع</button>:isModerator&&snapshot.status==='active'?<button type="button" onClick={()=>{setShowSessionOptions(false);void changeState('pause')}} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs"><Pause className="size-6"/>إيقاف مؤقت</button>:isModerator&&snapshot.status==='scheduled'?<button type="button" onClick={()=>{setShowSessionOptions(false);void changeState('start')}} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs"><Play className="size-6"/>بدء الجلسة</button>:<button type="button" onClick={()=>{setShowSessionOptions(false);void askPause()}} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs"><Pause className="size-6"/>طلب إيقاف مؤقت</button>}
   </div><p className="mt-3 text-center text-[10px] text-slate-400">{isModerator?'تحكم المشرف في حالة الجلسة':'طلب الإيقاف يظهر للتصويت بين الموجودين'}</p></Card></div>:null}{showPauseConfirm?<div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"><Card className="w-full max-w-sm border-violet-400/30 bg-[#111333] p-5"><div className="mb-2 flex items-center gap-2"><Pause className="size-5 text-violet-300"/><strong>هل تريد طلب إيقاف مؤقت؟</strong></div><p className="text-sm text-slate-300">سيظهر تصويت للجميع لمدة دقيقة، ويتوقف المؤقت عند موافقة الأغلبية.</p><div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" onClick={()=>setShowPauseConfirm(false)}>لأ</Button><Button onClick={()=>void confirmPauseVote()}>آه، اطلب التصويت</Button>{isModerator?<Button className="col-span-2" variant="danger" onClick={()=>{setShowPauseConfirm(false);void changeState('pause')}}>إيقاف فوري للمشرف</Button>:null}</div></Card></div>:null}
  {showPauseVote&&pauseRequests.length>0?<div className="fixed inset-0 z-[81] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"><Card className="max-h-[80dvh] w-full max-w-md overflow-y-auto border-violet-400/30 bg-[#111333] p-4"><div className="mb-3 flex items-center justify-between"><strong>تصويت إيقاف المؤقت</strong><button type="button" onClick={()=>setShowPauseVote(false)} className="grid size-9 place-items-center rounded-full bg-white/5" aria-label="Close pause vote"><X className="size-4"/></button></div>{pauseRequests.map(request=><div key={request.id} className="rounded-xl border border-white/10 p-3"><p className="text-sm">هل توافق على إيقاف المؤقت؟</p><p className="mt-1 text-xs text-muted-foreground">{request.yes_count} موافق · {request.no_count} رافض · {request.electorate.length} مشارك · متبقي {Math.max(0,Math.ceil((new Date(request.expires_at).getTime()-now)/1000))} ث</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-gradient-to-r from-violet-500 to-cyan-400" style={{width:Math.min(100,Math.round((request.yes_count/request.electorate.length)*100))+'%'}}/></div><div className="mt-3 flex gap-2"><Button className="flex-1" onClick={()=>void votePause(request,'yes')}>آه</Button><Button className="flex-1" variant="outline" onClick={()=>void votePause(request,'no')}>لأ</Button></div></div>)}</Card></div>:null}
  {showTimerAdjust?<div className="fixed inset-0 z-[82] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"><Card className="max-h-[85dvh] w-full max-w-md overflow-y-auto border-violet-400/30 bg-[#111333] p-4"><div className="mb-3 flex items-center justify-between"><strong className="flex items-center gap-2"><Timer className="size-5 text-violet-300"/>تعديل وقت الجلسة</strong><button type="button" onClick={()=>setShowTimerAdjust(false)} className="grid size-9 place-items-center rounded-full bg-white/5" aria-label="Close timer controls"><X className="size-4"/></button></div>{isModerator&&(snapshot.status==='active'||snapshot.status==='paused')?<><p className="text-sm text-slate-300">اختر الزيادة أو النقصان. لن يتغير الوقت إلا بعد موافقة نصف الأعضاء الآخرين المطلوبين.</p><div className="mt-3 grid grid-cols-3 gap-2"><Button variant="outline" onClick={()=>void proposeTimeChange(-900)}>-15 د</Button><Button variant="outline" onClick={()=>void proposeTimeChange(600)}>+10 د</Button><Button variant="outline" onClick={()=>void proposeTimeChange(3300)}>+55 د</Button></div><div className="mt-4 rounded-xl bg-white/5 p-3"><div className="flex justify-between text-sm"><span>تعديل مخصص</span><strong dir="ltr">{timeDelta/60>0?'+':''}{timeDelta/60} min</strong></div><input className="mt-3 w-full accent-violet-500" type="range" min="-480" max="480" step="5" value={timeDelta/60} onChange={e=>setTimeDelta(Number(e.target.value)*60)} aria-label="Custom session duration adjustment"/><Button className="mt-3 w-full" disabled={timeDelta===0} onClick={()=>void proposeTimeChange(timeDelta)}>طلب تعديل الوقت</Button></div></>:<p className="text-sm text-slate-300">طلبات تعديل الوقت تنتظر موافقتك هنا.</p>}{timeRequests.map(request=><div key={request.id} className="mt-3 rounded-xl border border-white/10 p-3"><p className="text-sm">{participants.find(person=>person.user_id===request.requested_by)?.display_name??'المشرف'} يريد {request.delta_seconds>0?'إضافة':'تقليل'} {Math.abs(request.delta_seconds)/60} دقيقة.</p><p className="mt-1 text-xs text-muted-foreground">{request.yes_count} موافق · {request.no_count} رافض · المطلوب {Math.ceil((request.electorate.length+1)/2)} من {request.electorate.length+1} · متبقي {Math.max(0,Math.ceil((new Date(request.expires_at).getTime()-now)/1000))} ث</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-gradient-to-r from-violet-500 to-cyan-400" style={{width:Math.min(100,Math.round((request.yes_count/request.electorate.length)*100))+'%'}}/></div>{request.requested_by===userId?<p className="mt-3 text-xs text-cyan-200">طلبك — بانتظار موافقة الأعضاء</p>:<div className="mt-3 flex gap-2"><Button className="flex-1" onClick={()=>void voteTimeChange(request,'yes')}>آه</Button><Button className="flex-1" variant="outline" onClick={()=>void voteTimeChange(request,'no')}>لأ</Button></div>}</div>)}</Card></div>:null}
  {showLeaveConfirm?<div className="fixed inset-0 z-[96] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"><Card className="w-full max-w-sm border-rose-400/30 bg-[#111333] p-5 shadow-2xl"><strong className="text-base">متأكد عاوز تخرج من الجلسة؟</strong><div className="mt-5 grid grid-cols-2 gap-2"><Button variant="outline" onClick={()=>setShowLeaveConfirm(false)}>لأ</Button><Button variant="danger" onClick={()=>{setShowLeaveConfirm(false);void onLeave()}}>آه</Button></div></Card></div>:null}
  {rtcError?<div className="fixed inset-x-3 top-20 z-[60] mx-auto max-w-lg rounded-xl border border-rose-400/30 bg-[#211127] p-3 text-xs text-rose-200">{rtcError==='AGORA_NOT_CONFIGURED'?'Agora غير مهيأ على الخادم. يجب ضبط AGORA_APP_ID و AGORA_APP_CERTIFICATE في Supabase Edge Function Secrets. لا ترسل الشهادة السرية في المحادثة.':rtcError==='AGORA_SDK_LOAD_FAILED'?'تعذر تحميل Agora Web SDK. تحقق من اتصال الإنترنت وسياسة تحميل السكربت.':rtcError}</div>:null}
  {viewingSessionPdf?<div className="fixed inset-0 z-[91] flex flex-col bg-[#07091d]/95 p-2 backdrop-blur-md"><div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#111333] p-2"><strong className="min-w-0 truncate text-sm">{viewingSessionPdf.name}</strong><button type="button" onClick={()=>setViewingSessionPdf(null)} className="grid size-9 shrink-0 place-items-center rounded-full bg-white/5" aria-label="إغلاق ملف PDF"><X className="size-4"/></button></div><iframe title={viewingSessionPdf.name} src={viewingSessionPdf.url+'#toolbar=1&navpanes=0'} className="mt-2 min-h-0 flex-1 rounded-xl bg-white"/><a href={viewingSessionPdf.url} target="_blank" rel="noopener noreferrer" className="mt-2 rounded-xl bg-violet-600 px-4 py-3 text-center text-sm font-semibold text-white">فتح PDF في عارض الجهاز</a></div>:null}
  {viewingImage?<SessionImageDoodleEditor imageUrl={viewingImage.url} onClose={()=>setViewingImage(null)} onSend={async(file)=>{await uploadChatImage(file);setViewingImage(null)}}/>:null}
  {showRoster?<div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"><Card className="max-h-[82dvh] w-full max-w-md overflow-y-auto border-violet-400/30 bg-[#111333] p-4" style={{transform:`translateY(${rosterOffset}px)`}}><div className="mb-3 flex items-center justify-between" onPointerDown={e=>{rosterDragStartRef.current={y:e.clientY,offset:rosterOffset};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(rosterDragStartRef.current)setRosterOffset(Math.max(-120,Math.min(180,rosterDragStartRef.current.offset+e.clientY-rosterDragStartRef.current.y)))}} onPointerUp={()=>{rosterDragStartRef.current=null}} onPointerCancel={()=>{rosterDragStartRef.current=null}} style={{touchAction:"none",cursor:"grab"}}><strong className="text-base">{t('sessions.phase2.room.present')} · {snapshot.participant_count}</strong><button type="button" onClick={()=>{setShowRoster(false);setRosterOffset(0)}} className="grid size-9 place-items-center rounded-full bg-white/5" aria-label="Close participant list"><X className="size-4"/></button></div><p className="mb-3 text-xs text-muted-foreground">النقطة الخضراء = مقعد صوت · الصفراء = مستمع</p><div className="space-y-2">{presentParticipants.map(person=>{const speaker=seated.has(person.user_id);const muted=mutedUserIds.includes(person.user_id);return <div key={person.id} className="rounded-xl bg-white/[0.035] p-2"><button type="button" onClick={()=>speaker&&person.user_id!==userId?void requestSeat(person):undefined} className="flex w-full items-center gap-3 text-start"><span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-white',speaker?'bg-emerald-500':'bg-amber-500')}>{speaker?<Mic className="size-3.5"/>:<MessageCircle className="size-3.5"/>}</span>{person.avatar_url?<img src={person.avatar_url} alt="" className="size-9 rounded-full object-cover"/>:<span className="grid size-9 place-items-center rounded-full bg-violet-500/20">{person.display_name.slice(0,1)}</span>}<span className="min-w-0 flex-1 truncate text-sm">{person.display_name}</span>{person.whiteboard_open?<span className="text-[10px] text-cyan-300">داخل السبورة</span>:null}{person.focus_mode?<Target className="size-4 shrink-0 text-cyan-300" aria-label="Focus mode"/>:null}{speaker?<Headphones className="size-4 shrink-0 text-violet-300"/>:null}</button>{speaker&&person.user_id!==userId?<div className="mt-2 flex items-center gap-2 ps-6"><button type="button" onClick={()=>setMutedUserIds(list=>list.includes(person.user_id)?list.filter(id=>id!==person.user_id):[...list,person.user_id])} className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/5" aria-label={muted?'Unmute member':'Mute member'}>{muted?<VolumeX className="size-4"/>:<Volume2 className="size-4"/>}</button><input type="range" min="0" max="100" step="5" value={volumes[person.user_id]??100} onChange={e=>setVolumes(values=>({...values,[person.user_id]:Number(e.target.value)}))} className="min-w-0 flex-1 accent-violet-500" aria-label={'Volume '+person.display_name}/><span className="w-8 text-end text-[10px] tabular-nums">{volumes[person.user_id]??100}%</span></div>:null}</div>})}</div></Card></div>:null}
  {invitations.filter(i=>i.session_id!==id).map(inv=><div key={inv.invitation_id} className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"><Card className="w-full max-w-sm border-violet-400/30 bg-[#111333] p-5"><div className="mb-3 flex items-center gap-2 text-violet-300"><Users className="size-5"/><strong>{t('sessions.phase2.invitation.title')}</strong></div><p className="text-sm">{inv.title}</p><div className="mt-4 flex flex-col gap-2"><Button onClick={()=>respondInvitation(inv,true)}>{t('sessions.phase2.invitation.join')}</Button><Button variant="outline" onClick={()=>respondInvitation(inv,false)}><X className="me-2 size-4"/>{t('sessions.phase2.invitation.keepSolo')}</Button></div></Card></div>)}
 </main>
 {notice?<div className="pointer-events-none fixed left-1/2 top-16 z-[95] -translate-x-1/2 rounded-full border border-cyan-300/30 bg-[#101535]/95 px-4 py-2 text-sm font-semibold text-cyan-100 shadow-[0_8px_35px_rgba(34,211,238,.18)] backdrop-blur-xl">{notice}</div>:null}
 </>
}
