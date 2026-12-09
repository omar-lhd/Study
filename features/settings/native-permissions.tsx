'use client'
import { useEffect, useState } from 'react'
import { Bell, Camera, CheckCircle2, FileImage, MapPin, Mic, ShieldCheck, Smartphone, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { usePreferences } from '@/components/providers/preferences-provider'

type NativePlugin={checkPermissions?:()=>Promise<Record<string,string>>;requestPermissions?:()=>Promise<Record<string,string>>;getPhoto?:(options:Record<string,unknown>)=>Promise<unknown>;getCurrentPosition?:(options:Record<string,unknown>)=>Promise<unknown>}
type NativeBridge={isNativePlatform?:()=>boolean;Plugins?:Record<string,NativePlugin>}

export function NativePermissionsPanel(){
 const {locale}=usePreferences();const ar=locale==='ar'
 const [busy,setBusy]=useState('');const [result,setResult]=useState<Record<string,string>>({});const [native,setNative]=useState(false)
 useEffect(()=>{const timer=window.setTimeout(()=>setNative(Boolean((window as Window & { Capacitor?: NativeBridge }).Capacitor?.isNativePlatform?.())),0);return()=>window.clearTimeout(timer)},[])
 async function run(key:string,action:()=>Promise<string>){setBusy(key);try{const value=await action();setResult(s=>({...s,[key]:value}))}catch(e){setResult(s=>({...s,[key]:e instanceof Error?e.message:(ar?'تعذر طلب الإذن':'Permission request failed')}))}finally{setBusy('')}}
 const labels=[
  {key:'notifications',title:ar?'الإشعارات':'Notifications',description:ar?'السماح للتطبيق بإرسال تنبيهات ومواعيد المذاكرة.':'Allow Nafas to deliver study reminders and alerts.',icon:Bell},
  {key:'microphone',title:ar?'الميكروفون':'Microphone',description:ar?'يُطلب عند تشغيل الميكروفون في الشات أو الجلسات الصوتية.':'Requested when you turn on the mic in chats or study rooms.',icon:Mic},
  {key:'camera',title:ar?'الكاميرا':'Camera',description:ar?'لالتقاط صورة مباشرة؛ اختيار صورة من المعرض يستخدم منتقي الصور الآمن.':'For taking a photo; gallery selection uses the system photo picker.',icon:Camera},
  {key:'location',title:ar?'الموقع':'Location',description:ar?'يُطلب فقط عند استخدام ميزة تحتاج موقعك.':'Requested only when a feature needs your location.',icon:MapPin},
  {key:'files',title:ar?'الصور والملفات':'Photos and files',description:ar?'يفتح منتقي النظام لاختيار الملف دون طلب صلاحية تخزين شاملة.':'Opens the Android system picker without broad storage access.',icon:FileImage},
 ]
 async function request(key:string){
  if(key==='microphone'){const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getTracks().forEach(t=>t.stop());return ar?'تم منح إذن الميكروفون':'Microphone permission granted'}
  if(key==='location'){const plugin=(window as Window & { Capacitor?: NativeBridge }).Capacitor?.Plugins?.Geolocation;if(plugin?.getCurrentPosition){await plugin.getCurrentPosition({enableHighAccuracy:false,timeout:12000});return ar?'تم منح إذن الموقع':'Location permission granted'}await new Promise<void>((resolve,reject)=>navigator.geolocation.getCurrentPosition(()=>resolve(),e=>reject(new Error(e.message)),{enableHighAccuracy:false,timeout:12000}));return ar?'تم منح إذن الموقع':'Location permission granted'}
  if(key==='notifications'){
   const plugin=(window as Window & { Capacitor?: NativeBridge }).Capacitor?.Plugins?.LocalNotifications
   if(plugin?.requestPermissions){const status=await plugin.requestPermissions();return JSON.stringify(status)}
   if(typeof Notification!=='undefined'){const permission=await Notification.requestPermission();return permission}
   throw new Error(ar?'واجهة الإشعارات الأصلية غير متاحة في هذه النسخة':'Native notifications are not available in this build')
  }
  if(key==='camera'){
   const plugin=(window as Window & { Capacitor?: NativeBridge }).Capacitor?.Plugins?.Camera
   if(plugin?.getPhoto){await plugin.getPhoto({quality:85,allowEditing:false,resultType:'uri',source:'CAMERA'});return ar?'تم فتح الكاميرا':'Camera opened'}
   const input=document.getElementById('nafas-camera-permission') as HTMLInputElement|null;input?.click();return ar?'افتح الكاميرا من منتقي النظام':'Choose or capture an image in the system picker'
  }
  const input=document.getElementById('nafas-files-permission') as HTMLInputElement|null;input?.click();return ar?'تم فتح منتقي الملفات':'System file picker opened'
 }
 return <Card className="space-y-4">
  <div><h2 className="font-semibold">{ar?'أذونات التطبيق':'App permissions'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar?'الأذونات تُطلب وقت الحاجة فقط. لا نطلب صلاحيات غير مستخدمة ولا نفتح الميكروفون أو الموقع في الخلفية دون إجراء واضح منك.':'Permissions are requested only when needed. Nafas does not request unused access or silently use your microphone or location.'}</p></div>
  <div className="space-y-3">{labels.map(item=>{const Icon=item.icon;return <div key={item.key} className="flex items-center gap-3 rounded-xl border border-border p-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5"/></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{item.title}</p><p className="mt-0.5 text-xs leading-5 text-muted-foreground">{item.description}</p>{result[item.key]?<p className="mt-1 break-words text-xs text-emerald-600">{result[item.key]}</p>:null}</div><Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={()=>void run(item.key,()=>request(item.key))}>{busy===item.key?<LoaderCircle className="size-4 animate-spin"/>:result[item.key]?<CheckCircle2 className="size-4"/>:ar?'تجربة':'Enable'}</Button></div>})}</div>
  <input id="nafas-camera-permission" type="file" accept="image/*" capture="environment" className="hidden"/>
  <input id="nafas-files-permission" type="file" className="hidden"/>
  <div className="rounded-xl bg-secondary/50 p-3 text-xs leading-5 text-muted-foreground"><ShieldCheck className="me-1 inline size-4"/>{ar?'الملفات تستخدم منتقي Android ولا تحتاج إذن READ_EXTERNAL_STORAGE أو صلاحية وصول شامل للصور. تشغيل المهام في الخلفية يديره Android عبر جدولة النظام، وليس إذنًا عامًا يمكن طلبه؛ وقد يقيّد النظام التنفيذ لتوفير البطارية.':'Files use Android’s system picker and do not need broad storage permissions. Background work is scheduled by Android rather than granted through a generic permission; the OS may throttle it to save battery.'}</div>
  <p className="text-xs text-muted-foreground">{native?(ar?'تم اكتشاف بيئة Android الأصلية.':'Native Android runtime detected.'):(ar?'بعض طلبات الأذونات الأصلية تتطلب تشغيل نسخة APK.':'Some native permission prompts require running the APK build.')}</p>
 </Card>
}
