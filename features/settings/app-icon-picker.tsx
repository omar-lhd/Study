'use client'

import Image from 'next/image'
import { useSyncExternalStore, useState } from 'react'
import { Check, ChevronDown, RotateCcw, Sparkles } from 'lucide-react'
import { usePreferences } from '@/components/providers/preferences-provider'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const icons = ['49684','49697','49698','49699','49707','49708','49709','49710','49711','49712','49713','49717','49718','49720','49721','49722','49723','49724','49725','49726','49727','49728','49731','49957','49960','49961','49962','49963','49964','49965','49966','49967','49968'] as const
const key='nafas:app-icon:v1'
const normalize=(v:string|null)=>{const n=Number(v);return Number.isInteger(n)&&n>=1&&n<=33?String(n).padStart(2,'0'):'02'}
const get=()=>{try{return normalize(localStorage.getItem(key))}catch{return '02'}}
const server=()=> '02'
const subscribe=(cb:()=>void)=>{window.addEventListener('storage',cb);window.addEventListener('nafas:app-icon-change',cb);return()=>{window.removeEventListener('storage',cb);window.removeEventListener('nafas:app-icon-change',cb)}}
declare global { interface Window { NafasAndroid?: {setIcon?:(id:string)=>boolean;getIcon?:()=>string} } }
export function AppIconPicker(){
 const {locale}=usePreferences(),ar=locale==='ar'
 const selected=useSyncExternalStore(subscribe,get,server)
 const [saved,setSaved]=useState(false)
 function choose(id:string){
  try{localStorage.setItem(key,id)}catch{}
  window.dispatchEvent(new Event('nafas:app-icon-change'))
  const link=document.querySelector<HTMLLinkElement>('link[data-nafas-icon]')||document.createElement('link')
  link.rel='icon';link.type='image/png';link.href='/app-icons/'+icons[Number(id)-1]+'.png';link.dataset.nafasIcon='true';if(!link.parentNode)document.head.appendChild(link)
  const result=window.NafasAndroid?.setIcon?.(id);setSaved(result!==false)
 }
 return <div className="space-y-3"><Card className="space-y-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-primary/10 p-2 text-primary"><Sparkles className="size-5"/></div><div className="min-w-0 flex-1"><h2 className="font-semibold">{ar?'أيقونة التطبيق':'App icon'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar?'اختر أيقونتك من التصاميم الأصلية.':'Choose from the original icon artwork.'}</p></div><div className="size-11 shrink-0 overflow-hidden rounded-[22%]"><Image src={'/app-icons/'+icons[Number(selected)-1]+'.png'} alt="" width={44} height={44} className="h-full w-full object-contain"/></div></div><div className="flex items-center justify-between border-t border-border pt-3"><span className="text-xs text-muted-foreground">{ar?'الأيقونة '+Number(selected)+' من 33':'Icon '+Number(selected)+' of 33'}</span><Button type="button" variant="outline" size="sm" onClick={()=>choose('02')} disabled={selected==='02'}><RotateCcw className="size-4"/>{ar?'الافتراضية':'Default'}</Button></div></Card><details className="group rounded-2xl border border-border bg-card/50 px-3 py-2"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-1 text-sm font-semibold"><span>{ar?'عرض الأيقونات (33)':'Browse icons (33)'}</span><ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"/></summary><div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-7">{icons.map((asset,i)=>{const id=String(i+1).padStart(2,'0'),active=id===selected;return <button key={asset} type="button" onClick={()=>choose(id)} aria-label={(ar?'اختيار الأيقونة ':'Select icon ')+(i+1)} aria-pressed={active} className={'min-w-0 rounded-xl border p-1 transition '+(active?'border-primary bg-primary/10 ring-2 ring-primary/30':'border-border hover:border-primary/50')}><span className="relative block aspect-square overflow-hidden rounded-[22%]"><Image src={'/app-icons/'+asset+'.png'} alt="" fill sizes="(max-width: 640px) 18vw, 9vw" className="object-contain"/></span><span className="flex items-center justify-center pt-1 text-[10px] text-muted-foreground">{active?<Check className="size-3.5 text-primary"/>:String(i+1).padStart(2,'0')}</span></button>})}</div></details><p role="status" aria-live="polite" className="text-xs text-muted-foreground">{saved?(ar?'تم تطبيق الاختيار على الجهاز.':'Selection applied to this device.'):(ar?'اختر أيقونة لمعاينتها وتطبيقها.':'Choose an icon to preview and apply it.')}</p></div>
}
