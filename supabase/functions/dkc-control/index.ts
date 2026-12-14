import {scoreChampionshipRound} from './championship.mjs';
import {parseSpeedhiveDaily} from './speedhive.mjs';
import {createClient} from 'npm:@supabase/supabase-js@2.57.4';
import QRCode from 'npm:qrcode@1.5.4';
import logoBase64 from './mail-logo.mjs';
import nodemailer from 'npm:nodemailer@7.0.10';
import {text,number,classNumber,person,inspection,quantity,date} from './domain.mjs';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};
const table=(n:string)=>db.from('dkc_'+n);
async function result(q:any){const {data,error}=await q;if(error){if(error.code==='23505')throw Error('Bereits vorhanden: Anmeldung, Startnummer oder Transponder doppelt.');console.error('DB',error.code,error.message);throw Error('Daten konnten nicht gespeichert oder geladen werden.');}return data;}
async function one(n:string,id:string){const r=await result(table(n).select('*').eq('id',id).maybeSingle());if(!r)throw Error('Datensatz nicht gefunden.');return r;}
async function user(req:Request){const token=req.headers.get('Authorization')?.replace(/^Bearer /i,'');if(!token)throw Object.assign(Error('Bitte anmelden.'),{status:401});const {data,error}=await db.auth.getUser(token);if(error||!data.user?.email_confirmed_at||!data.user.email)throw Object.assign(Error('Bitte mit einem bestätigten Konto anmelden.'),{status:401});const email=data.user.email.toLowerCase();const m=await result(table('members').select('role').eq('email',email).maybeSingle());if(!m)throw Object.assign(Error('Für dieses Konto ist kein DKC-Zugang hinterlegt.'),{status:403});return {email,role:m.role};}
function admin(u:any){if(u.role!=='admin')throw Object.assign(Error('Nur Administratoren dürfen diese Aktion ausführen.'),{status:403});}
async function update(n:string,id:string,values:any,version?:number){let q=table(n).update(values).eq('id',id);if(version!==undefined){if(!Number.isInteger(version))throw Error('Versionsnummer fehlt.');q=q.eq('version',version);}const r=await result(q.select('id'));if(!r.length)throw Error('Zwischenzeitlich geändert. Bitte aktualisieren und erneut öffnen.');}
async function audit(email:string,action:string){const {error}=await table('audit').insert({actor:email,action});if(error)console.error('Audit konnte nicht gespeichert werden',error.code);}
function htmlText(value:string) {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
}
async function mail(d:any,body:string,inviteUrl='',registration=false){if(Deno.env.get('IONOS_SMTP_USER')&&Deno.env.get('IONOS_SMTP_PASS')){try{const port=Number(Deno.env.get('IONOS_SMTP_PORT')||587);const t=nodemailer.createTransport({host:Deno.env.get('IONOS_SMTP_HOST')||'smtp.ionos.de',port,secure:port===465,requireTLS:port!==465,connectionTimeout:8000,socketTimeout:10000,auth:{user:Deno.env.get('IONOS_SMTP_USER'),pass:Deno.env.get('IONOS_SMTP_PASS')}});const attachments = [];
    if (inviteUrl) {
      try {
        attachments.push({
          filename: 'DKC-WhatsApp-QR.png',
          content: await QRCode.toBuffer(inviteUrl, { width: 360 }),
          contentType: 'image/png',
        });
      } catch {
        console.error('WhatsApp-QR-Code konnte nicht erzeugt werden');
      }
    }
    const message = `Hallo ${d.first} ${d.last},\n\n${body}\n\nDKC – Deutsche Kartchallenge`;
    let html;
    if (registration) {
      attachments.push({
        filename: 'DKC-Logo.jpg',
        content: logoBase64,
        encoding: 'base64',
        contentType: 'image/jpeg',
        cid: 'logo@dkc-app.info',
      });
      const escapedLink = htmlText(inviteUrl);
      const htmlMessage = htmlText(message).replaceAll('\n', '<br>');
      const linkedMessage = inviteUrl
        ? htmlMessage.replace(escapedLink, () => `<a href="${escapedLink}">${escapedLink}</a>`)
        : htmlMessage;
      html = `<div style="font-family:Arial,sans-serif;line-height:1.55"><img src="cid:logo@dkc-app.info" alt="DKC – Deutsche Kartchallenge" width="240" style="display:block;max-width:100%;height:auto;margin-bottom:24px">${linkedMessage}</div>`;
    }
    const info=await t.sendMail({attachments,html,bcc:registration?'info@dkc-app.info':undefined,from:Deno.env.get('IONOS_FROM_EMAIL')||Deno.env.get('IONOS_SMTP_USER'),to:d.email,subject:'DKC – Eingang bestätigt',text:message});
    const accepted=new Set(info.accepted.map((address:string)=>address.toLowerCase()));
    const recipientAccepted=accepted.has(d.email.toLowerCase());
    if(registration)console.info('DKC Anmeldebestätigung SMTP', {
      driverAccepted:recipientAccepted,
      officeAccepted:accepted.has('info@dkc-app.info'),
    });
    return recipientAccepted;
  }catch(error){
    const smtpError=error as {code?:string,responseCode?:number,command?:string};
    console.error('Bestätigungsmail fehlgeschlagen', {
      code:smtpError.code,
      responseCode:smtpError.responseCode,
      command:smtpError.command,
    });
  }}else{console.error('Bestätigungsmail: SMTP-Zugangsdaten fehlen');}
  return false;
}
async function sendRegistrationConfirmation(d:any,event?:any){
 let invitation='';
 let inviteUrl='';
 if(d.kind==='season'){
   const {data:setting,error}=await table('mail_settings').select('value').eq('key','whatsapp_invite').maybeSingle();
   if(error)console.error('DKC-Gruppeneinladung konnte nicht geladen werden.');
   if (setting?.value) {
     inviteUrl = setting.value;
     invitation = '\n\nDer DKC-WhatsApp-Gruppe beitreten (freiwillig):\n' + inviteUrl;
   }
 }
 return event?.title.startsWith('TEST')?false:await mail(d,`Deine ${d.kind==='season'?'Saisoneinschreibung '+d.season:'Gastanmeldung für '+event.title} ist eingegangen.\nStartnummer: ${d.number}\nKlasse: ${d.klasse}${invitation}`,inviteUrl,true);
}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 const json=(v:any,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,'Content-Type':'application/json'}});
 try{
 const url=new URL(req.url),path=url.pathname.split('/dkc-control')[1]||'/';
 if(!['GET','POST'].includes(req.method))return json({error:'Methode nicht erlaubt.'},405);
 if(req.method==='POST'&&path!=='/documents'&&Number(req.headers.get('content-length')||0)>20000)return json({error:'Anfrage zu groß.'},413);
 if(req.method==='GET'&&path==='/enrolled'){
 const season=url.searchParams.get('season')||'', page=Number(url.searchParams.get('page')||0);
 if(!/^\d{4}$/.test(season)||!Number.isInteger(page)||page<0||page>100)return json({error:'Ungültige Saison oder Seite.'},400);
 const rows=await result(table('drivers').select('last,first,klasse,team,number,public_start_number').eq('kind','season').eq('season',season).eq('public_listing',true).order('klasse').order('last').order('first').order('id').range(page*50,page*50+50));
 const drivers=rows.slice(0,50).map(({last,first,klasse,team,number,public_start_number})=>({
   last,first,klasse,team,...(public_start_number?{number}:{}),
 }));
 return json({drivers,more:rows.length>50});
 }
 if(req.method==='GET'&&path==='/championship'){
   const rounds=await result(table('championship_rounds').select('scores').eq('season','2027'));
   const drivers=await result(table('drivers').select('id,first,last,public_listing,championship_name_public').eq('season','2027').eq('kind','season'));
   const names=new Map(drivers.map(d=>[d.id,(d.championship_name_public??d.public_listing)?d.first+' '+d.last:'Name nicht veröffentlicht']));
   const totals=new Map<string,{name:string;klasse:string;points:number;number:string}>();
   for(const round of rounds)for(const score of round.scores){
     const key=score.driverId+':'+score.klasse;
     const row=totals.get(key)||{name:String(names.get(score.driverId)||'Name nicht veröffentlicht'),klasse:score.klasse,points:0,number:score.number};
     row.points+=score.points;
     totals.set(key,row);
   }
   return json({standings:[...totals.values()].sort((a,b)=>a.klasse.localeCompare(b.klasse)||b.points-a.points||a.number.localeCompare(b.number))});
 }
 if(req.method==='GET'&&path==='/public')return json({events:await result(table('events').select('*').order('date'))});
 if(req.method==='GET'&&path==='/manage'){
 const u=await user(req);const [events,drivers,entries,members,auditRows]=await Promise.all([result(table('events').select('*').order('date')),result(table('drivers').select(u.role==='admin'?'*':'id,first,last,team,klasse,number,transponder,season,kind,event_id').order('last')),result(table('entries').select('*')),u.role==='admin'?result(table('members').select('*')):[],u.role==='admin'?result(table('audit').select('*').order('at',{ascending:false}).limit(40)):[]]);return json({user:u.email,role:u.role,events,drivers,entries,members,audit:auditRows});}
 if(req.method==='GET'&&path==='/features'){
 const isAdmin=url.searchParams.get('admin')==='1';if(isAdmin)admin(await user(req));let docs=table('documents').select('*');if(!isAdmin)docs=docs.eq('published',true);return json({events:await result(table('events').select('*').order('date')),offers:await result(table('offers').select('*')),documents:await result(docs),orders:isAdmin?await result(table('orders').select('*').order('created_at',{ascending:false})):[]});}
 if(req.method==='GET'&&path==='/documents/download'){
 const d=await one('documents',url.searchParams.get('id')||'');if(!d.published)admin(await user(req));const r=await db.storage.from('dkc-control-documents').createSignedUrl(d.file_path,60);if(r.error)throw Error('Download konnte nicht erstellt werden.');return json({url:r.data.signedUrl});}
 if(req.method==='POST'&&path==='/documents'){
 const u=await user(req);admin(u);if(Number(req.headers.get('content-length')||0)>16*1024*1024)throw Error('Maximal 15 MB erlaubt.');const f=await req.formData(),file=f.get('file');if(!(file instanceof File)||file.size>15*1024*1024||file.size<5)throw Error('PDF bis maximal 15 MB auswählen.');if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')throw Error('Datei ist kein PDF.');const season=text(f.get('season'),4),eventId=text(f.get('eventId'));if(!/^\d{4}$/.test(season))throw Error('Saison prüfen.');if(eventId&&(await one('events',eventId)).season!==season)throw Error('Saison passt nicht zur Veranstaltung.');const title=text(f.get('title')),category=text(f.get('category'));if(!title||!category)throw Error('Titel und Kategorie fehlen.');const id=crypto.randomUUID(),file_path=id+'.pdf';const upload=await db.storage.from('dkc-control-documents').upload(file_path,file,{contentType:'application/pdf'});if(upload.error)throw Error('Upload fehlgeschlagen.');try{await result(table('documents').insert({id,title,category,season,event_id:eventId||null,published:f.get('published')==='on',file_path,size:file.size}));}catch(e){await db.storage.from('dkc-control-documents').remove([file_path]);throw e;}await audit(u.email,'document');return json({ok:true,id});}
 if(req.method!=='POST')return json({error:'Nicht gefunden.'},404);
 const raw=await req.text();if(raw.length>20000)return json({error:'Anfrage zu groß.'},413);const p=JSON.parse(raw);
 if(path==='/login'){
 const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('login:'+ip)))).map(x=>x.toString(16).padStart(2,'0')).join('');if(!await result(db.rpc('dkc_rate_check',{p_key:hash})))return json({error:'Zu viele Anmeldeversuche. Bitte später erneut versuchen.'},429);
 const login=text(p.login).toLowerCase();let email=login;
 if(!login.includes('@')){const alias=await result(table('members').select('email').eq('username',login).maybeSingle());email=alias?.email||'invalid-login@example.invalid';}
 const auth=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await auth.auth.signInWithPassword({email,password:typeof p.password==='string'?p.password:''});
 if(error||!data.session||!data.user?.email_confirmed_at)return json({error:'Anmeldung fehlgeschlagen.'},401);
 const member=await result(table('members').select('role').eq('email',email).maybeSingle());if(!member)return json({error:'Kein DKC-Zugang für dieses Konto.'},403);
 return json({session:{access_token:data.session.access_token,refresh_token:data.session.refresh_token}});
 }
 if(path==='/register'||path==='/tyre-order'){
 const d=person(p);const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip)))).map(x=>x.toString(16).padStart(2,'0')).join('');const allowed=await result(db.rpc('dkc_rate_check',{p_key:hash}));if(!allowed)return json({error:'Zu viele Anfragen. Bitte in 10 Minuten erneut versuchen.'},429);
 if(path==='/register'){
 if(!['season','guest'].includes(p.kind)||!/^\d{4}$/.test(p.season))throw Error('Saison und Anmeldeart prüfen.');let event=null;if(p.kind==='guest'){event=await one('events',p.eventId);if(!event.open||event.season!==p.season)throw Error('Anmeldung für dieses Rennen geschlossen.');}
 const id=crypto.randomUUID();await result(table('drivers').insert({...d,id,transponder:text(p.transponder),kind:p.kind,public_listing:p.kind==='season'&&p.publish===true,public_start_number:p.kind==='season'&&p.publish===true&&p.publishNumber===true,championship_name_public:p.kind==='season'&&p.publish===true,season:p.season,event_id:event?.id||null}));const mailSent=await sendRegistrationConfirmation({...d,kind:p.kind,season:p.season},event);return json({ok:true,id,mailSent});}
 if(!/^[0-9a-f-]{36}$/i.test(p.requestId))throw Error('Bestellkennung fehlt.');const old=await result(table('orders').select('id,email').eq('request_id',p.requestId).maybeSingle());if(old){if(old.email!==d.email)throw Error('Bestellkennung bereits verwendet.');return json({ok:true,id:old.id,duplicate:true,mailSent:false});}
 const offer=await one('offers',p.offerId),event=await one('events',offer.event_id);const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());if(!offer.open||(offer.deadline&&offer.deadline<today)||(event.tyre_orders_from&&today<event.tyre_orders_from)||(event.tyre_orders_until&&today>event.tyre_orders_until))throw Error('Bestellung geschlossen.');if(offer.price_cents!==p.expectedPriceCents)throw Error('Preis wurde geändert. Bitte neu laden.');const qty=quantity(p.quantity),id=crypto.randomUUID();await result(table('orders').insert({...d,id,request_id:p.requestId,offer_id:offer.id,event_id:offer.event_id,product:offer.name,price_cents:offer.price_cents,quantity:qty}));const mailSent=event.title.startsWith('TEST')?false:await mail(d,`Deine Reifenbestellung ist eingegangen.\nBestellnummer: ${id}\nRennen: ${event.title}\n${qty} × ${offer.name}\nGesamt: ${(qty*offer.price_cents/100).toFixed(2)} EUR\nAbholung und Zahlung gemäß Veranstalterhinweis.`);return json({ok:true,id,mailSent});}
 const u=await user(req);
 if(path==='/championship'){
   admin(u);
   const event=await one('events',p.eventId);
   if(event.season!=='2027'||/^test/i.test(event.title))throw Error('Bitte einen offiziellen Lauf 2027 wählen.');
   if(typeof p.csv!=='string')throw Error('Bitte eine Speedhive-CSV auswählen.');
   const rows=parseSpeedhiveDaily(p.csv);
   if(!rows.length)throw Error('Die Datei enthält keine Ergebnisse.');
   const entries=await result(table('entries').select('number,driver_id').eq('event_id',event.id));
   const drivers=await result(table('drivers').select('id,number,klasse,kind,event_id,first,last').eq('season',event.season));
   const normalize=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
   const seen=new Set<string>();
   const matched=rows.map(row=>{
     const matches=drivers.filter(d=>(d.klasse===row.klasse||d.klasse==='Rotax '+row.klasse)&&
       (entries.some(e=>e.driver_id===d.id&&e.number===row.number)||d.kind==='guest'&&d.event_id===event.id&&d.number===row.number)&&
       [d.first+d.last,d.last+d.first].some(name=>normalize(name)===normalize(row.name)));
     if(matches.length!==1)throw Error('Zuordnung prüfen: '+row.number+' · '+row.name+' · '+row.klasse);
     const d=matches[0];
     if(seen.has(d.id))throw Error('Doppelter Fahrer: '+row.name);
     seen.add(d.id);
     return {...row,klasse:d.klasse,driverId:d.id,kind:d.kind};
   });
   const scores=scoreChampionshipRound(matched);
   if(p.publish===true){
     await result(table('championship_rounds').upsert({event_id:event.id,season:event.season,scores}));
     await audit(u.email,'championship');
   }
   return json({scores,guests:matched.length-scores.length});
 }
 if(path==='/manage'){
 if(p.action==='inspect'){const values=inspection(p);await update('entries',p.id,{...values,inspector:u.email,checked_at:new Date().toISOString(),version:p.version+1},p.version);}
 else {admin(u);
 if(p.action==='event'){const values={title:text(p.title,150),location:text(p.location,150),date:date(p.date),season:p.date.slice(0,4),open:p.open===true};if(!values.title||!values.location)throw Error('Name und Ort fehlen.');if(p.id){const old=await one('events',p.id);if(old.season!==values.season)throw Error('Saison bestehender Rennen nicht ändern. Neues Rennen anlegen.');await update('events',p.id,values);}else await result(table('events').insert(values));}
 else if(p.action==='add'){const e=await one('events',p.eventId),d=await one('drivers',p.driverId);if(d.season!==e.season||(d.kind==='guest'&&d.event_id!==e.id))throw Error('Fahrer passt nicht zum Rennen.');await result(table('entries').insert({event_id:e.id,driver_id:d.id,number:classNumber(p.number,d.klasse),transponder:text(p.transponder)}));}
 else if(p.action==='editDriver'){
 const fields=person({...p,consent:true});
 const publication:Record<string,boolean>={};
 if(typeof p.publicListing==='boolean'){
   const driver=await one('drivers',p.id);
   if(driver.kind==='season'){
     publication.public_listing=p.publicListing;
     if(!p.publicListing||typeof p.publicStartNumber==='boolean')publication.public_start_number=p.publicListing&&p.publicStartNumber===true;
     publication.championship_name_public=p.publicListing&&(driver.championship_name_public??driver.public_listing)===true;
   }
 }
 await update('drivers',p.id,{...fields,...publication,transponder:text(p.transponder)});
 }
 else if(p.action==='resendRegistrationMail'){
 const driver=await one('drivers',p.id);
 if(!driver.email||!['season','guest'].includes(driver.kind))throw Error('Für diese Anmeldung ist keine Empfängeradresse hinterlegt.');
 const event=driver.kind==='guest'?await one('events',driver.event_id):undefined;
 if(event?.title.startsWith('TEST'))throw Error('Für Testveranstaltungen ist der Mailversand deaktiviert.');
 if(!await sendRegistrationConfirmation(driver,event))return json({error:'Der Mailserver hat die Bestätigung nicht angenommen.'},502);
 await audit(u.email,p.action);
 return json({ok:true,mailSent:true});
 }
 else if(p.action==='deleteDriver'){
 const {data,error}=await table('drivers').delete().eq('id',p.id).select('id');
 if(error?.code==='23503')throw Error('Bitte zuerst die Rennteilnahmen dieses Fahrers entfernen.');
 if(error)throw Error('Einschreibung konnte nicht gelöscht werden.');
 if(!data.length)throw Error('Einschreibung nicht gefunden.');
 }
 else if(p.action==='editEntry'){const entry=await one('entries',p.id);const driver=await one('drivers',entry.driver_id);const startNumber=number(p.number);await update('entries',p.id,{number:startNumber===entry.number?entry.number:classNumber(startNumber,driver.klasse),transponder:text(p.transponder),version:p.version+1},p.version);}
 else if(p.action==='remove')await result(table('entries').delete().eq('id',p.id));
 else if(p.action==='member'){
 const email=text(p.email).toLowerCase();if(!/^\S+@\S+\.\S+$/.test(email)||!['admin','technical'].includes(p.role))throw Error('E-Mail / Rolle prüfen.');if(email===u.email)throw Error('Eigene Rolle kann nicht verändert werden.');
 const password=typeof p.password==='string'?p.password:'';let createdId:string|undefined;
 if(password){if(password.length<12||password.length>128)throw Error('Kennwort muss 12 bis 128 Zeichen lang sein.');const {data,error}=await db.auth.admin.createUser({email,password,email_confirm:true});if(error)throw Error('Konto konnte nicht angelegt werden. Falls es bereits existiert, Kennwortfeld leer lassen.');createdId=data.user.id;}
 else {const exists=await result(db.rpc('dkc_confirmed_user_exists',{p_email:email}));if(!exists)throw Error('Für ein neues Konto bitte ein Kennwort eingeben.');}
 try{await result(table('members').upsert({email,role:p.role}));}catch(e){if(createdId)await db.auth.admin.deleteUser(createdId);throw e;}
 }
 else throw Error('Unbekannte Aktion.');}
 }else if(path==='/features'){admin(u);
 if(p.action==='offer'){await one('events',p.eventId);const price=p.priceCents;if(!Number.isInteger(price)||price<1||price>1000000)throw Error('Preis prüfen.');const values={event_id:p.eventId,name:text(p.name),price_cents:price,deadline:p.deadline?date(p.deadline):null,note:text(p.note,1000),open:p.open===true};if(!values.name)throw Error('Bezeichnung fehlt.');if(p.id){const old=await one('offers',p.id);if(old.event_id!==p.eventId)throw Error('Rennen darf nicht geändert werden.');await update('offers',p.id,values);}else await result(table('offers').insert(values));}
 else if(p.action==='tyreWindow'){
   const from=p.from?date(p.from):null, until=p.until?date(p.until):null;
   if(from&&until&&from>until)throw Error('Der Bestellschluss muss am oder nach dem Bestellbeginn liegen.');
   await update('events',p.eventId,{tyre_orders_from:from,tyre_orders_until:until});
 }
 else if(p.action==='order')await update('orders',p.id,{quantity:quantity(p.quantity),paid:p.paid===true,cancelled:p.cancelled===true,version:p.version+1},p.version);
 else if(p.action==='documentCategory'){
   const categories=['Ausschreibung','Technisches Reglement','Sportliches Reglement','Zeitplan','Fahrerinformation','Sonstiges'];
   if(!categories.includes(p.category))throw Error('Bitte eine gültige Dokumentkategorie auswählen.');
   await update('documents',p.id,{category:p.category});
 }
 else if(p.action==='publish')await update('documents',p.id,{published:p.published===true});
 else throw Error('Unbekannte Aktion.');
 }else return json({error:'Nicht gefunden.'},404);
 await audit(u.email,p.action);return json({ok:true});
 }catch(e){return json({error:e instanceof SyntaxError?'Ungültige Anfrage.':e.message||'Anfrage fehlgeschlagen.'},e.status||400);}
});
