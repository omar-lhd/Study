'use client'

import { useCallback, useEffect, useState, type FormEvent, type ChangeEvent } from 'react'
import { Camera, ExternalLink, Send, MessageCircle, Music2, AtSign, Link2, X } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/headers'
import { Input, Label, Textarea } from '@/components/ui/field'
import { usePreferences } from '@/components/providers/preferences-provider'
import { cloudRest, getValidCloudSession } from '@/lib/chats/cloud-client'
import { listMyStudyCommunities, listCommunityMemberProfiles, listMyStudyBonds, inviteStudyBondPartner, acceptStudyBond, leaveStudyBond, subscribeMyStudyBondsRealtime } from '@/features/study/sessions/use-sessions'

type Profile = { id: string; display_name: string; username: string | null; bio: string | null; profile_metadata?: Record<string, unknown> | null; created_at?: string | null }
type SocialLink = { platform: string; url: string }
type BondRow = { id: string; member_low: string; member_high: string; status: 'pending'|'active'|'paused'|'ended'; level: number; xp_total: number; cycle_hours: 48; next_deadline_at: string|null; created_by: string; ended_at: string|null }
type BondPeer = { id: string; display_name: string; username: string|null; avatar_url: string|null }

function detectSocialPlatform(value: string) {
  try {
    const host = new URL(value.startsWith('http¶»§q«^uÙ…Ñ…É}‘…Ñ„€è€œœ¤(€€€€€€€€€Í•Ñ	…¹¹•ÉUÉ°¡ÑåÁ•½˜µ•Ñ…‘…Ñ„¹‰…¹¹•É}‘…Ñ„€ôôô€ÍÑÉ¥¹œœ€üµ•Ñ…‘…Ñ„¹‰…¹¹•É}‘…Ñ„€è€œœ¤(€€€€€€€€€Í•ÑM½¥…±1¥¹­Ì¡ÉÉ…ä¹¥ÍÉÉ…ä¡µ•Ñ…‘…Ñ„¹Í½¥…±}±¥¹­Ì¤€üµ•Ñ…‘…Ñ„¹Í½¥…±}±¥¹­Ì¹™¥±Ñ•È ¡¥Ñ•´¤è¥Ñ•´¥ÌM½¥…±1¥¹¬€ôø€„…¥Ñ•´€˜˜ÑåÁ•½˜¥Ñ•´€ôôô€½‰©•Ğœ€˜˜ÑåÁ•½˜€¡¥Ñ•´…ÌM½¥…±1¥¹¬¤¹Á±…Ñ™½É´€ôôô€ÍÑÉ¥¹œœ€˜˜ÑåÁ•½˜€¡¥Ñ•´…ÌM½¥…±1¥¹¬¤¹ÕÉ°€ôôô€ÍÑÉ¥¹œœ¤€èmt¤(€€€€€€€€€Í•Ñ)½¥¹•‘Ğ¡ÁÉ½™¥±”¹É•…Ñ•‘}…Ğ€üü€œœ¤(€€€€€€€ô(€€€€€ô…Ñ ì(€€€€€€€¥˜€¡…Ñ¥Ù”¤Í•ÑÉÉ½È¡…È€ü€Ÿb«bçbÃbÄƒb«b·ff+fƒb£f+bŸfbŸb¨ƒbŸffffƒbŸfbÓb»b×f(¸ƒb«b·ffƒffƒbŸb«b×bŸffƒb¯fƒb·bŸf#fƒfb³b¿b¿f/bœ¸œ€è€½Õ±¹½Ğ±½…å½ÕÈÁÉ½™¥±”¸¡•¬å½ÕÈ½¹¹•Ñ¥½¸…¹ÑÉä……¥¸¸œ¤(€€€€€ô™¥¹…±±äì(€€€€€€€¥˜€¡…Ñ¥Ù”¤Í•Ñ1½…‘¥¹œ¡™…±Í”¤(€€€€€ô(€€€ô(€€€Ù½¥±½… ¤(€€€É•ÑÕÉ¸€ ¤€ôøì…Ñ¥Ù”€ô™…±Í”ô(€ô°m…Ét¤((€ÕÍ•™™•Ğ  ¤€ôøì(€€€±•Ğ…Ñ¥Ù”€ôÑÉÕ”(€€€½¹ÍĞÉ•™É•Í €ô€ ¤€ôøì(€€€€€Ù½¥É•™É•Í¡	½¹‘Ì ¤¹…Ñ   ¤€ôøì(€€€€€€€¥˜€¡…Ñ¥Ù”¤Í•Ñ	½¹‘ÉÉ½È¡…È€ü€Ÿb«bçbÃbÄƒb«b·ff+fƒbÇf#bŸb£bÜƒbŸffbÃbŸfbÇb¤¸ƒb·bŸf#fƒb«b·b¿f+b¬ƒbŸffbŸb›fb¤¸œ€è€½Õ±¹½Ğ±½…MÑÕ‘ä	½¹‘Ì¸QÉäÉ•™É•Í¡¥¹œÑ¡”±¥ÍĞ¸œ¤(€€€€€ô¤¹™¥¹…±±ä  ¤€ôøì¥˜€¡…Ñ¥Ù”¤Í•Ñ	½¹‘1½…‘¥¹œ¡™…±Í”¤ô¤(€€€ô(€€€É•™É•Í  ¤(€€€½¹ÍĞÍÑ½ÁI•…±Ñ¥µ”€ôÍÕ‰ÍÉ¥‰•5åMÑÕ‘å	½¹‘ÍI•…±Ñ¥µ”¡É•™É•Í ¤(€€€½¹ÍĞ¥¹Ñ•ÉÙ…°€ôİ¥¹‘½Ü¹Í•Ñ%¹Ñ•ÉÙ…°¡É•™É•Í °€ÌÁ|ÀÀÀ¤(€€€É•ÑÕÉ¸€ ¤€ôøì…Ñ¥Ù”€ô™…±Í”ìÍÑ½ÁI•…±Ñ¥µ” ¤ìİ¥¹‘½Ü¹±•…É%¹Ñ•ÉÙ…°¡¥¹Ñ•ÉÙ…°¤ô(€ô°m…È°É•™É•Í¡	½¹‘Ít¤((€…Íå¹Œ™Õ¹Ñ¥½¸ÉÕ¹	½¹‘Ñ¥½¸¡…Ñ¥½¸è€¥¹Ù¥Ñ”ğ…•ÁĞğ±•…Ù”œ°‰½¹‘%üèÍÑÉ¥¹œ¤ì(€€€ÎÚîÆ­yÚ}˜M‹Š}˜}‹Š’˜MŠŠ}˜-˜¢Š}˜M˜]‹=Š­ŠíŠı˜]˜­˜bâr¢uWFFRF†RW'6öæÂ–æf÷&ÖF–öâ÷F†W"V÷ÆR6â6VRâwĞ¢óà¢Ä6&Bf&–çCÒ'æVÂ"6Æ74æÖSÒ'76R×’ÓR#à¢ÆF—b6Æ74æÖSÒ&÷fW&fÆ÷rÖ†–FFVâ&÷VæFVBÓ'†Â&÷&FW"&÷&FW"×v†—FRó&r×6ÆFRÓ“Só##à¢ÆÆ&VÂ6Æ74æÖSÒ'&öf–ÆRÖ&ææW"&VÆF—fRfÆW‚‚Ó3b7W'6÷"×ö–çFW"—FV×2Ö6VçFW"§W7F–g’Ö6VçFW"÷fW&fÆ÷rÖ†–FFVâ6Ó¦‚ÓCB"7G–ÆS×¶&ææW%W&Âò²&6¶w&÷VæD–ÖvS¢Æ–æV"Öw&F–VçBƒ“FVrÇ&v&ƒÃ2Ã#‚Âã#"’Ç&v&ƒÃ2Ã#‚ÂãC"’’ÇW&Â‚G¶&ææW%W&ÇÒ–Ò¢VæFVf–æVGÓà¢Ç7â6Æ74æÖSÒ'&÷VæFVBÖgVÆÂ&÷&FW"&÷&FW"×v†—FRó#&r×6ÆFRÓ“SóCR‚Ó2’Ó"FW‡B×‡2föçB×6VÖ–&öÆBFW‡B×v†—FR&6¶G&÷Ö&ÇW"ÖÖB#ãÄ6ÖW&6Æ74æÖSÒ&ÖRÓ–æÆ–æR6—¦RÓB"óç¶"ò}Š­‹­˜­˜­‹Š}˜M‹­˜MŠ}˜r¢t6†ævR&ææW"wÓÂ÷7ãà¢Æ–çWB&–ÖÆ&VÃ×¶"ò}Š}ŠíŠ­˜­Š}‹‹]˜‹Š’Š}˜M‹­˜MŠ}˜r¢t6†ö÷6R&ææW"–ÖvRwÒ6Æ74æÖSÒ'7"ÖöæÇ’"G—SÒ&f–ÆR"66WCÒ&–ÖvRò¢"öä6†ævS×¶WfVçBÓâfö–B&VE&öf–ÆT–ÖvR†WfVçBÂ6WD&ææW%W&Â—Òóà¢ÂöÆ&VÃà¢ÆF—b6Æ74æÖSÒ"Ö×BÓ"fÆW‚fÆW‚Ö6öÂ—FV×2Ö6VçFW"‚ÓB"ÓRFW‡BÖ6VçFW"#à¢ÆÆ&VÂ6Æ74æÖSÒ'&öf–ÆRÖfF"×WÆöB&VÆF—fRÖ"Ó27W'6÷"×ö–çFW"&÷VæFVBÖgVÆÂÓ#à¢¶fF%W&ÂòÆ–Ör7&3×¶fF%W&ÇÒÇCÒ""6Æ74æÖSÒ'6—¦RÓ#B&÷VæFVBÖgVÆÂ&÷&FW"ÓB&÷&FW"Ö6&Bö&¦V7BÖ6÷fW"6†F÷r×†Â"óâ¢ÄfF"æÖS×¶F—7Æ”æÖRÇÂ†"ò}‹‹m˜‚r¢tÖVÖ&W"r—Ò6—¦SÒ'†Â"óçĞ¢Ç7â6Æ74æÖSÒ&'6öÇWFR&÷GFöÒÓVæBÓw&–B6—¦RÓ‚Æ6RÖ—FV×2Ö6VçFW"&÷VæFVBÖgVÆÂ&÷&FW"Ó"&ûkºwµç]Û‚ˆÙ]‚ˆÜÛØÚX[[šÜË›[™İÈ]ˆÛ\ÜÓ˜[YOH™›^›^]Ü˜\Ø\LˆÜÛØÚX[[šÜË›X\
[šÈOˆÜ[ˆÙ^O^Û[šËœ]›Ü›_HÛ\ÜÓ˜[YOHš[›[™KY›^][\ËXÙ[\ˆØ\Lˆ›İ[™YY[›Ü™\ˆ›Ü™\‹X›Ü™\ˆ™ËXØ\™LÈKLˆ^^ÈÛØÚX[XÛÛˆ]›Ü›O^Û[šËœ]›Ü›_HÏÛ[šËœ]›Ü›_O]Ûˆ\OH˜]Ûˆˆ\šXK[X™[^Ø™[[İ™H	Û[šËœ]›Ü›_XHÛÛXÚÏ^Ê
HOˆÙ]ÛØÚX[[šÜÊ][\ÈOˆ][\Ë™š[\Š][HOˆ][Kœ]›Ü›HOOH[šËœ]›Ü›JJ_OÛ\ÜÓ˜[YOHœÚ^™KLËHˆÏØ]ÛÜÜ[Š_OÙ]ˆˆÛ\ÜÓ˜[YOH^^È^[]]YY›Ü™YÜ›İ[™Ø\ˆÈ	öa6aH6*¶-¶`H6,vb6)ö*6-È6*6.v+Ë‰Èˆ	Ó›ÈÛØÚX[[šÜÈYYY]‰ßOÜŸBˆÙ]‚ˆÙ\œ›ÜˆÈ›ÛOH˜[\ˆÛ\ÜÓ˜[YOHœ›İ[™Y^›Ü™\ˆ›Ü™\‹Y[™Ù\‹ÌÌ™ËY[™Ù\‹ÍHLÈ^\ÛH^Y[™Ù\ˆÙ\œ›ÜŸOÜˆˆ[BˆÜİXØÙ\ÜÈÈ›ÛOHœİ]\ÈˆÛ\ÜÓ˜[YOHœ›İ[™Y^›Ü™\ˆ›Ü™\‹Y[Y\˜[MLÌH™ËY[Y\˜[MLÍHLÈ^\ÛH^Y[Y\˜[MŒÜİXØÙ\ÜßOÜˆˆ[Bˆ]Ûˆ\OHœİX›Z]ˆ\ØX›Y^ÜØ]š[™ßHÛ\ÜÓ˜[YOHËY[ÛNËX]]ÈÜØ]š[™ÈÈ
\ˆÈ	ö+6)ö,vbˆ6)öa6+v`v.8 )‰Èˆ	ÔØ]š[™ø )‰ÊHˆ
\ˆÈ	ö+v`v.6)öa6*¶.v+öb¶a6)ö*‰Èˆ	ÔØ]™HÚ[™Ù\ÉÊ_OĞ]Û‚ˆÙ›Ü›O‚ˆ
_BˆĞØ\™‚ˆÜ™]šY]ÓÜ[ˆÈ]ˆÛ\ÜÓ˜[YOHœ›Ùš[K\™]šY]ËX˜XÚÙ›Üš^Y[œÙ]L‹VÎLH›^][\ËY[™\İYKXÙ[\ˆ™Ë\Û]KNMLÍHL˜XÚÙ›ÜX›\‹\ÛHˆÛÛXÚÏ^Ê
HOˆÙ]™]šY]ÓÜ[Š˜[ÙJ_O‚ˆÙXİ[Ûˆ›ÛOH™X[ÙÈˆ\šXK[[Ù[HYHˆ\šXK[X™[^Ø\ˆÈ	ö)öa6ava6`H6)öa6.v)öaIÈˆ	ÔX›XÈ›Ùš[Ií®éÜj×ˆØ§Ø±Ø¯Ø©' : 'Incoming invitation') : outgoing ? (ar ? 'ØªÙ… Ø¥Ø±Ø³Ø§Ù„ Ø§Ù„Ø¯Ø¹ÙˆØ©' : 'Invitation sent') : (ar ? 'Ù…Ù†ØªÙ‡ÙŠ' : 'Ended')}</p>
                </div>
              </div>
              {incoming ? <Button size="sm" disabled={bondBusy} onClick={() => void runBondAction('accept', bond.id)}>{ar ? 'Ù‚Ø¨ÙˆÙ„ Ø§Ù„Ø¯Ø¹ÙˆØ©' : 'Accept invitation'}</Button> : bond.status === 'active' ? <Button size="sm" variant="outline" disabled={bondBusy} onClick={() => void runBondAction('leave', bond.id)}>{ar ? 'Ø¥Ù†Ù‡Ø§Ø¡ Ø§Ù„Ø±Ø§Ø¨Ø·' : 'End bond'}</Button> : null}
            </div>
          })}
        </div>
        <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={event => { event.preventDefault(); void runBondAction('invite') }}>
          <div className="grid gap-1.5">
            <Label htmlFor="study-bond-partner">{ar ? 'Ø§Ø®ØªØ§Ø± ØµØ¯ÙŠÙ‚Ù‹Ø§ Ù…Ù† Ù…Ø¬Ù…ÙˆØ¹Ø§ØªÙƒ' : 'Choose a study-group member'}</Label>
            <select id="study-bond-partner" value={selectedPartnerId} onChange={event => setSelectedPartnerId(event.target.value)} className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" disabled={bondLoading || bondBusy}>
              <option value="">{ar ? 'Ø§Ø®ØªØ§Ø± Ø¹Ø¶ÙˆÙ‹Ø§â€¦' : 'Select a memberâ€¦'}</option>
              {bondPeers.filter(person => !bondRows.some(bond => (bond.member_low === person.id || bond.member_high === person.id))).map(person => <option key={person.id} value={person.id}>{person.display¶»§q«^