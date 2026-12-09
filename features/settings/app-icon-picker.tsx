'use client'
import { useSyncExternalStore, useState } from 'react'
import { Check, ChevronDown, RotateCcw, Sparkles } from 'lucide-react'
import { usePreferences } from '@/components/providers/preferences-provider'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const themes = [
['Verdant Glass','#073D37','#A8E86B','#00BDA8','#F7D95B'],['Tropical','#063F56','#7AF0D0','#12A9C8','#F9D65C'],['Citrus','#315C24','#D9F66D','#58C96A','#FFC43D'],['Ocean','#052B54','#70D5FF','#1264C4','#B2F4FF'],['Royal Gold','#100D16','#FFE0A0','#C47B21','#FFB52E'],['Onyx Gold','#08090D','#F5D49B','#8D5B23','#FFB43C'],['Amethyst','#1D103A','#E4A9FF','#8235E9','#FF6ACB'],['Ice Crystal','#071B3A','#E7FAFF','#65B9F4','#8AE8FF'],['Aurora','#10142D','#B3F6FF','#8C5AFF','#4FE0C1'],['Lava','#211013','#FFB17A','#D92727','#FF5B26'],['Lotus','#17102D','#E5B6FF','#8A4ED7','#E56BFF'],['Midnight','#070D1C','#A6D8FF','#365BBA','#7B78FF'],['Sage','#253A32','#D0E6B0','#73A98A','#E8D28C'],['Coral','#4A1829','#FFD0B4','#F06472','#FFB54F'],['Arctic','#0A2635','#E3FCFF','#42B9D0','#A1E8FF'],['Plum','#28112D','#F2C0E8','#A34C9C','#F28BCE'],['Emerald','#062C24','#B8FFD6','#079C70','#A7E95D'],['Sapphire','#081A43','#D6E5FF','#2D65D6','#5BCBFF'],['Amber','#38200A','#FFE5A5','#D88420','#FFC04D'],['Rose Quartz','#3B2032','#FFE0EE','#D47CA7','#F5B7C9'],['Graphite','#17191F','#E4E7ED','#687080','#D5A66B'],['Cyber Blue','#06172D','#73E7FF','#1469E8','#00BFFF'],['Neon Violet','#160D2D','#E2B8FF','#7934E9','#F05DFF'],['Forest','#10291D','#C8E8A4','#3B8B50','#D5C66C'],['Glacier','#102C40','#E7FAFF','#5E9CC6','#B0F3FF'],['Crimson','#350D1A','#FFD3D9','#B82043','#FF536B'],['Solar','#38230A','#FFF0A6','#E89A24','#FFCF36'],['Cosmic Violet','#100A2A','#D8C5FF','#6335C9','#F35CFF'],['Deep Space','#080F26','#B6C9FF','#3158A8','#8E70FF'],['Obsidian','#090A0D','#D7D9DF','#555B68','#D9A65D'],['Jade','#063B35','#D1F8B5','#26A78A','#F2D56B'],['Electric','#11132D','#F0D6FF','#4968F5','#FF73B7'],['Pearl','#E9F3EF','#1A6D65','#53B7A3','#E7B94B']
]
const key = 'nafas:app-icon:v1'
const valid = (value: string) => /^(0?[1-9]|[12][0-9]|3[0-3])$/.test(value)
const normalize = (value: string | null) => {
  const id = value && valid(value) ? String(Number(value)).padStart(2, '0') : '02'
  return id
}
const getSelectedIcon = () => {
  try { return normalize(window.localStorage.getItem(key)) } catch { return '01' }
}
const getServerSelectedIcon = () => '02'
const subscribeSelectedIcon = (callback: () => void) => {
  window.addEventListener('storage', callback)
  window.addEventListener('nafas:app-icon-change', callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener('nafas:app-icon-change', callback)
  }
}
function Art({id}:{id:string}) {
 const t=themes[Number(id)-1]!
 const bg=t[1],a=t[2],b=t[3],glow=t[4],g='nafas-'+id
 return <svg viewBox="0 0 128 128" className="h-full w-full" aria-hidden="true"><defs><linearGradient id={g+'b'} x1="0" y1="0" x2="1" y2="1"><stop stopColor={bg}/><stop offset="1" stopColor={b}/></linearGradient><linearGradient id={g+'m'} x1="0" y1="0" x2="1" y2="1"><stop stopColor={a}/><stop offset=".55" stopColor={b}/><stop offset="1" stopColor={glow}/></linearGradient></defs><rect width="128" height="128" rx="28" fill={'url(#'+g+'b)'}/><path d="M24 90V48c0-19 22-27 35-12l20 23c9 10 25 5 25-9V38" fill="none" stroke="#000" strokeOpacity=".35" strokeWidth="21" strokeLinecap="round" strokeLinejoin="round" transform="translate(0 4)"/><path d="M24 90V48c0-19 22-27 35-12l20 23c9 10 25 5 25-9V38" fill="none" stroke={'url(#'+g+'m)'} strokeWidth="17" strokeLinecap="round" strokeLinejoin="round"/><circle cx="105" cy="25" r="8" fill={glow}/><path d="M111 12q12 7 12 18M116 5q16 9 16 25" fill="none" stroke={glow} strokeWidth="3" strokeLinecap="round"/><rect x="4" y="4" width="120" height="120" rx="26" fill="none" stroke="#fff" strokeOpacity=".38"/></svg>
}
declare global { interface Window { NafasAndroid?: {setIcon?:(id:string)=>boolean;getIcon?:()=>string} } }
export function AppIconPicker(){
 const {locale}=usePreferences(),ar=locale==='ar'
 const selected=useSyncExternalStore(subscribeSelectedIcon,getSelectedIcon,getServerSelectedIcon)
 const [saved,setSaved]=useState(false)
 function choose(id:string){
  try{window.localStorage.setItem(key,id)}catch{}
  window.dispatchEvent(new Event('nafas:app-icon-change'))
  const link=document.querySelector<HTMLLinkElement>('link[data-nafas-icon]')||document.createElement('link')
  link.rel='icon';link.type='image/svg+xml';link.href='/app-icons/'+id+'.svg';link.dataset.nafasIcon='true'
  if(!link.parentNode)document.head.appendChild(link)
  const result=window.NafasAndroid?.setIcon?.(id)
  setSaved(result!==false)
 }
 return <div className="space-y-4"><Card className="space-y-4"><div className="flex items-center gap-3"><div className="rounded-xl bg-primary/10 p-2 text-primary"><Sparkles className="size-5"/></div><div className="min-w-0 flex-1"><h2 className="font-semibold">{ar?'تخصيص أيقونة Nafas':'Customize Nafas icon'}</h2><p className="mt-1 text-sm text-muted-foreground">{ar?'33 معالجة لونية وخامات مختلفة مع الحفاظ على علامة Nafas.':'33 color and material treatments while preserving the Nafas mark.'}</p></div><div className="size-10 shrink-0 overflow-hidden rounded-xl"><Art id={selected}/></div></div><div className="flex items-center justify-between border-t border-border pt-3"><span className="text-xs text-muted-foreground">{ar?'التصميم '+Number(selected)+' من 33':'Design '+Number(selected)+' of 33'}</span><Button type="button" variant="outline" size="sm" onClick={()=>choose('02')} disabled={selected==='02'}><RotateCcw className="size-4"/>{ar?'استعادة الافتراضية':'Restore default'}</Button></div></Card><details className="group rounded-2xl border border-border bg-card/50 px-3 py-2"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-1 text-sm font-semibold"><span>{ar?"عرض الأيقونات (33)":"Browse icons (33)"}</span><ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"/></summary><div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-6">{themes.map((t,i)=>{const id=String(i+1).padStart(2,'0'),active=id===selected;return <button key={id} type="button" onClick={()=>choose(id)} aria-label={(ar?'اختيار ':'Select ')+t[0]} aria-pressed={active} className={'overflow-hidden rounded-xl border bg-card p-1 text-start transition '+(active?'border-primary ring-2 ring-primary/30':'border-border hover:border-primary/50')}><span className="block aspect-square overflow-hidden rounded-lg"><Art id={id}/></span><span className="flex items-center justify-between gap-1 px-1 pt-1.5 text-[11px] text-muted-foreground"><span className="truncate">{t[0]}</span>{active?<Check className="size-4 text-primary"/>:null}</span></button>})}</div></details><p role="status" aria-live="polite" className="text-xs text-muted-foreground">{saved?(ar?'تم حفظ الاختيار.':'Your selection has been saved.'):(ar?'سيُحفظ اختيارك على الجهاز.':'Your selection is saved on this device.')}</p></div>
}
