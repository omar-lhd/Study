import {mkdir,copyFile} from 'node:fs/promises'
import {join} from 'node:path'
const root=process.cwd(),source=join(root,'app_icons_512'),dest=join(root,'public/app-icons')
const ids=['49684','49697','49698','49699','49707','49708','49709','49710','49711','49712','49713','49717','49718','49720','49721','49722','49723','49724','49725','49726','49727','49728','49731','49957','49960','49961','49962','49963','49964','49965','49966','49967','49968']
await mkdir(dest,{recursive:true})
for(const id of ids){let sourceFile;for(const ext of ['png','webp','jpg','jpeg']){try{const {access}=await import('node:fs/promises');await access(join(source,id+'.'+ext));sourceFile=id+'.'+ext;break}catch{}}if(!sourceFile)throw new Error('Missing original icon asset: '+id);await copyFile(join(source,sourceFile),join(dest,id+'.png'))}
console.log('Copied 33 original app icons without altering artwork.')
