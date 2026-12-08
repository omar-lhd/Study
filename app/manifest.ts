import type {MetadataRoute} from 'next'
import {DEFAULT_LOCALE,createTranslator} from '@/i18n/config'
export const dynamic='force-static'
export default function manifest():MetadataRoute.Manifest{const t=createTranslator(DEFAULT_LOCALE);return{name:t('app.name'),short_name:t('app.nameShort'),start_url:'/',display:'standalone',background_color:'#111629',theme_color:'#7867F7',icons:[{src:'/app-icons/01.svg',sizes:'any',type:'image/svg+xml',purpose:'any'},{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'monochrome'}]}}
