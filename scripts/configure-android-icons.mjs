import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {join} from 'node:path'
const require=createRequire(join(process.cwd(),'.capacitor-toolchain','package.json'))
const sharp=require('sharp'),root=process.cwd()
const iconAssets=['49684','49697','49698','49699','49707','49708','49709','49710','49711','49712','49713','49717','49718','49720','49721','49722','49723','49724','49725','49726','49727','49728','49731','49957','49960','49961','49962','49963','49964','49965','49966','49967','49968']

const manifestPath=join(root,'android/app/src/main/AndroidManifest.xml')
const javaPath=join(root,'android/app/src/main/java/com/nafas/study/MainActivity.java')
let manifest=await readFile(manifestPath,'utf8')
const java=await readFile(javaPath,'utf8')
const launcher=/<intent-filter>[\s\S]*?<action android:name="android\.intent\.action\.MAIN" \/>[\s\S]*?<category android:name="android\.intent\.category\.LAUNCHER" \/>[\s\S]*?<\/intent-filter>/m
if(!launcher.test(manifest)) throw new Error('MainActivity launcher intent filter was not found')
manifest=manifest.replace(launcher,'')
const aliases=[]
for(let i=1;i<=33;i++){
 const id=String(i).padStart(2,'0')
 aliases.push('    <activity-alias android:name=".MainActivityIcon'+id+'" android:targetActivity=".MainActivity" android:enabled="'+(i===2?'true':'false')+'" android:exported="true" android:icon="@mipmap/nafas_icon_'+id+'" android:label="Nafas"><intent-filter><action android:name="android.intent.action.MAIN" /><category android:name="android.intent.category.LAUNCHER" /></intent-filter></activity-alias>')
 for(const pair of [['mdpi',48],['hdpi',72],['xhdpi',96],['xxhdpi',144],['xxxhdpi',192]]){
  const dir=join(root,'android/app/src/main/res/mipmap-'+pair[0]);await mkdir(dir,{recursive:true})
  await sharp(join(root,'public/app-icons/'+iconAssets[i-1]+'.png')).resize(pair[1],pair[1]).png().toFile(join(dir,'nafas_icon_'+id+'.png'))
 }
}
manifest=manifest.replace('</application>',aliases.join('\n')+'\n    </application>')
await writeFile(manifestPath,manifest)
if(!java.includes('NafasIconBridge')){
 const bridge=[
 'class NafasIconBridge {',
 '  private final android.content.Context context;',
 '  NafasIconBridge(android.content.Context context) { this.context=context; }',
 '  @android.webkit.JavascriptInterface public boolean setIcon(String rawId) {',
 '    if(rawId==null || !rawId.matches("\\\\d{1,2}")) return false;',
 '    int id; try { id=Integer.parseInt(rawId); } catch(Exception e) { return false; }',
 '    if(id<1 || id>33) return false;',
 '    android.content.pm.PackageManager pm=context.getPackageManager(); String pkg=context.getPackageName();',
 '    for(int i=1;i<=33;i++){',
 '      String suffix=String.format(java.util.Locale.ROOT,"%02d",i);',
 '      android.content.ComponentName c=new android.content.ComponentName(pkg,pkg+".MainActivityIcon"+suffix);',
 '      pm.setComponentEnabledSetting(c,i==id?android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED:android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED,android.content.pm.PackageManager.DONT_KILL_APP);',
 '    }',
 '    context.getSharedPreferences("nafas-app-icon",android.content.Context.MODE_PRIVATE).edit().putString("selected",String.format(java.util.Locale.ROOT,"%02d",id)).apply();',
 '    return true;',
 '  }',
 '  @android.webkit.JavascriptInterface public String getIcon() { return context.getSharedPreferences("nafas-app-icon",android.content.Context.MODE_PRIVATE).getString("selected","01"); }',
 '}'
 ].join('\n')
 const updated=java.replace(/}\s*$/,'  @Override public void onCreate(android.os.Bundle savedInstanceState) { super.onCreate(savedInstanceState); getBridge().getWebView().addJavascriptInterface(new NafasIconBridge(this), "NafasAndroid"); }\n}\n'+bridge)
 await writeFile(javaPath,updated)
}

const splashDrawableDir=join(root,'android/app/src/main/res/drawable')
await mkdir(splashDrawableDir,{recursive:true})
await sharp(join(root,'public/brand/nafas-mark.webp')).resize(288,288,{fit:'contain'}).png().toFile(join(splashDrawableDir,'nafas_splash_icon.png'))
const stylesPath=join(root,'android/app/src/main/res/values/styles.xml')
let styles=await readFile(stylesPath,'utf8')
const launchStyle=/<style name="AppTheme\.NoActionBarLaunch"([^>]*)>([\\s\\S]*?)<\\/style>/
if(launchStyle.test(styles)){
  styles=styles.replace(launchStyle,(_match,attrs,body)=>'<style name="AppTheme.NoActionBarLaunch"'+attrs+'>'+body.replace(/\\s*<item name="android:windowSplashScreenBackground">[\\s\\S]*?<\\/item>/g,'').replace(/\\s*<item name="android:windowSplashScreenAnimatedIcon">[\\s\\S]*?<\\/item>/g,'')+'\\n        <item name="android:windowSplashScreenBackground">#111629</item>\\n        <item name="android:windowSplashScreenAnimatedIcon">@drawable/nafas_splash_icon</item>\\n      </style>')
  await writeFile(stylesPath,styles)
} else {
  throw new Error('Android launch splash theme was not found; refusing to leave the old splash icon active')
}

console.log('Configured 33 native Android launcher aliases and the approved Nafas splash mark.')
