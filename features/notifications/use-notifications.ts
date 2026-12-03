'use client'

import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'

export interface InAppNotification {
  id:string
  recipient_id:string
  actor_id:string|null
  notification_type:string
  payload:Record<string,unknown>
  read_at:string|null
  created_at:string
}
export interface SessionNotificationPreferences {
  user_id:string
  notify_session_starts:boolean
  notify_session_invites:boolean
  updated_at:string
}

export async function listMyInAppNotifications(){
  const session=await getValidCloudSession()
  return cloudRest<InAppNotification[]>(
    'in_app_notifications?recipient_id=eq.'+encodeURIComponent(session.user.id)+'&select=id,recipient_id,actor_id,notification_type,payload,read_at,created_at&order=created_at.desc&limit=100'
  )
}

export async function markMyNotificationRead(notificationId:string){
  const session=await getValidCloudSession()
  return cloudRest<InAppNotification[]>(
    'in_app_notifications?id=eq.'+encodeURIComponent(notificationId)+'&recipient_id=eq.'+encodeURIComponent(session.user.id),
    {method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({read_at:new Date().toISOString()})}
  )
}

export async function markAllMyNotificationsRead(){
  const session=await getValidCloudSession()
  return cloudRest<InAppNotification[]>(
    'in_app_notifications?recipient_id=eq.'+encodeURIComponent(session.user.id)+'&read_at=is.null',
    {method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({read_at:new Date().toISOString()})}
  )
}

export async function getMySessionNotificationPreferences(){
  const session=await getValidCloudSession()
  const rows=await cloudRest<SessionNotificationPreferences[]>(
    'study_session_notification_preferences?user_id=eq.'+encodeURIComponent(session.user.id)+'&select=user_id,notify_session_starts,notify_session_invites,updated_at&limit=1'
  )
  return rows[0]??{user_id:session.user.id,notify_session_starts:true,notify_session_invites:true,updated_at:new Date().toISOString()}
}

export async function saveMySessionNotificationPreferences(input:Pick<SessionNotificationPreferences,'notify_session_starts'|'notify_session_invites'>){
  const session=await getValidCloudSession()
  return cloudRest<SessionNotificationPreferences[]>(
    'study_session_notification_preferences?on_conflict=user_id',
    {method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({...input,user_id:session.user.id,updated_at:new Date().toISOString()})}
  )
}


/** Subscribe only to the signed-in member's persisted notifications; inbox polling remains the recovery fallback. */
export function subscribeMyNotificationsRealtime(onChange:()=>void) {
  let active=true
  let socket:WebSocket|null=null
  let reconnectDelay=1000
  let reconnectTimer:number|undefined
  let heartbeatTimer:number|undefined
  let tokenTimer:number|undefined
  let ref=1
  let topic=''
  const clearTimers=()=>{
    if(heartbeatTimer!==undefined)window.clearInterval(heartbeatTimer)
    if(tokenTimer!==undefined)window.clearInterval(tokenTimer)
    heartbeatTimer=undefined
    tokenTimer=undefined
  }
  const send=(channel:string,message:Record<string,unknown>)=>{
    if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({...message,topic:channel,ref:String(ref++)}))
  }
  const reconnect=()=>{
    if(!active)return
    if(reconnectTimer!==undefined)window.clearTimeout(reconnectTimer)
    reconnectTimer=window.setTimeout(()=>void connect(),reconnectDelay)
    reconnectDelay=Math.min(15000,reconnectDelay*2)
  }
  const connect=async()=>{
    if(!active)return
    try{
      const session=await getValidCloudSession()
      const base=process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')
      const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if(!base||!key)throw new Error('SUPABASE_ENV_NOT_CONFIGURED')
      topic='realtime:in-app-notifications-'+session.user.id
      const url=new URL(base.replace(/^https:/,'wss:').replace(/^http:/,'ws:')+'/realtime/v1/websocket')
      url.searchParams.set('apikey',key)
      url.searchParams.set('vsn','1.0.0')
      socket=new WebSocket(url.toString())
      socket.onopen=()=>{
        if(!active)return
        reconnectDelay=1000
        send(topic,{
          event:'phx_join',
          join_ref:String(ref),
          payload:{
            config:{
              broadcast:{ack:false,self:false},
              presence:{key:session.user.id},
              postgres_changes:[{
                event:'*',schema:'public',table:'in_app_notifications',
                filter:'recipient_id=eq.'+session.user.id
              }]
            },
            access_token:session.access_token
          }
        })
        heartbeatTimer=window.setInterval(()=>send('phoenix',{event:'heartbeat',payload:{}}),25000)
        tokenTimer=window.setInterval(()=>void getValidCloudSession().then(next=>{
          send(topic,{event:'access_token',payload:{access_token:next.access_token}})
        }).catch(()=>{}),240000)
      }
      socket.onmessage=event=>{
        try{
          const message=JSON.parse(String(event.data)) as {event?:string;payload?:{status?:string}}
          if(message.event==='postgres_changes')onChange()
          if(message.event==='phx_reply'&&message.payload?.status==='error')onChange()
        }catch{/* A periodic refresh remains authoritative if a frame is malformed. */}
      }
      socket.onerror=()=>onChange()
      socket.onclose=()=>{
        clearTimers()
        if(!active)return
        reconnect()
      }
    }catch{
      if(!active)return
      reconnect()
    }
  }
  void connect()
  return()=>{
    active=false
    clearTimers()
    if(reconnectTimer!==undefined)window.clearTimeout(reconnectTimer)
    socket?.close()
    socket=null
  }
}
