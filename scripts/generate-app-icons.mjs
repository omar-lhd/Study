import {mkdir,copyFile,access} from 'node:fs/promises'
import {join} from 'node:path'
const root=process.cwd(),source=join(root,'app_icons_512'),dest=join(root,'public/app-icons'),brand=join(root,'public/brand')
const ids=['49684','49697','49698','49699','49707','49708','49709','49710','49711','49712','49713','49717','49718','49720','49721','49722','49723','49724','49725','49726','49727','49728','49731','49957','49960','49961','49962','49963','49964','49965','49966','49967','49968']
async function find(id){for(const ext of ['png','webp','jpg','jpeg']){const file=join(source,id+'.'+ext);try{await access(file);return file}catch{}}throw new Error('Missing original icon asset: '+id)}
await mkdir(dest,{recursive:true});await mkdir(brand,{recursive:true})
for(const id of ids){const from=await find(id);await copyFile(from,join(dest,id+'.png'))}
// The sixth uploaded reference is the approved in-app mark. Preserve its artwork byte-for-byte.
await copyFile(await find('49708'),join(brand,'nafas-mark.png'))
console.log('Copied all 33 original icon assets and the approved #6 brand mark without editing their artwork.')
