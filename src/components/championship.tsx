import {useState} from 'react';
import {apiFetch} from '../lib/api';

type Event = {id:string; title:string; season:string};
type Score = {name:string; klasse:string; number:string; points:number};
export default function Championship({events}:{events?:Event[]}) {
 const [eventId,setEventId]=useState('');
 const [csv,setCsv]=useState('');
 const [rows,setRows]=useState<Score[]|null>(null);
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [error,setError]=useState('');
 const [approved,setApproved]=useState(false);
 async function request(publish=false){
   setBusy(true);setError('');setStatus('');
   if(!publish)setApproved(false);
   try {
     const response=await apiFetch('/api/championship',events?{
       method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({eventId,csv,publish})
     }:undefined);
     const data=await response.json();
     if(!response.ok)throw Error(data.error||'Wertung konnte nicht geladen werden.');
     setRows(events?data.scores:data.standings);
     if(events){
       setApproved(!publish);
       setStatus(publish?'Tageswertung veröffentlicht.':data.guests+' Gaststarter für die Meisterschaft übersprungen.');
     }
   } catch(e){setError((e as Error).message);}
   finally{setBusy(false);}
 }
 return <section className="card registration-form">
   <h2>DKC-Meisterschaft 2027</h2>
   {events?<><label className="field">Lauf<select disabled={busy} value={eventId} onChange={e=>{setEventId(e.target.value);setRows(null);setApproved(false);setStatus('')}}>
     <option value="">Lauf auswählen</option>{events.filter(e=>e.season==='2027'&&!/^test/i.test(e.title)).map(e=><option key={e.id} value={e.id}>{e.title}</option>)}
   </select></label>
   <label className="field">Speedhive-Tageswertung als CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e=>{
     const file=e.target.files?.[0];setCsv('');setRows(null);setApproved(false);setStatus('');setError('');
     if(file){setBusy(true);try{setCsv(await file.text())}catch{setError('Datei konnte nicht gelesen werden.')}finally{setBusy(false)}}
   }}/></label>
   <button disabled={busy||!eventId||!csv} onClick={()=>void request()}>Vorschau berechnen</button>
   {approved&&<button disabled={busy} onClick={()=>{if(confirm('Diese Tageswertung veröffentlichen? Die bisherige Wertung dieses Laufs wird ersetzt.'))void request(true)}}>Laufwertung veröffentlichen</button>}</>
   :<button disabled={busy} onClick={()=>void request()}>Meisterschaftsstand anzeigen</button>}
   {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
   {rows&&(!rows.length?<p>Keine Meisterschaftsergebnisse vorhanden.</p>:<div className="table-wrap">
   {[...new Set(rows.map(r=>r.klasse))].map(klasse=><section key={klasse}><h3>{klasse}</h3>
   <table><thead><tr><th>Platz</th><th>Nr.</th><th>Fahrer</th><th>Punkte</th></tr></thead><tbody>
   {rows.filter(r=>r.klasse===klasse).sort((a,b)=>b.points-a.points).map((r,i,group)=><tr key={i}><td>{group.findIndex(x=>x.points===r.points)+1}</td><td>{r.number}</td><td>{r.name}</td><td>{r.points}</td></tr>)}
   </tbody></table></section>)}</div>)}
 </section>;
}
